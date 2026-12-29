import {bindSession, type Access, type SiteBackend} from "../studio/access.ts";
import {replyContext} from "../shared/reply.ts";
import {ChatHealth} from "./health.ts";
import {randomUUID} from "node:crypto";
import {interrupt, key, studioHistory, type Message} from "./history.ts";
import type {Server} from "node:http";
import {WebSocket, WebSocketServer} from "ws";
import * as z from "zod/v4";
import type {McpServer} from "@modelcontextprotocol/server";

const capture = z.object({
  capturedAt:z.string().datetime(),source:z.string().max(200).optional(),
  text:z.string().max(2000),truncated:z.boolean(),image:z.string().max(160000).optional(),
});
const attached = z.object({selection:capture});
const report = z.object({type:z.literal("health"),state:z.enum(["ready","unavailable"])});
const registration = z.object({health:z.boolean().optional(),name:z.string().trim().min(1).max(80), session:z.string().min(1), pane:z.string().min(1).optional()});
const outgoing = z.object({conversation:z.string().optional(),clientId:z.string().uuid().optional(),context:replyContext.optional(), text:z.string().trim().min(1).max(4000), page:z.string(), selected:z.string().optional()});
export type Question = z.infer<typeof outgoing>;
const reply = z.object({replyTo:z.string(), text:z.string().trim().min(1).max(64000)});
type Peer = z.infer<typeof registration> & {socket:WebSocket};

// A dev server owns one channel shared by its tabs. Never forward the previous
// agent's backlog to a replacement adapter or retry a delivery of unknown outcome.
export class ChatChannel {
  private peer?:Peer;
  private selections = new Map<string,z.infer<typeof capture>>();
  private studioPort?:number;
  private health = new ChatHealth(event=>{
    if (this.studioPort) console.info(JSON.stringify({...event,port:this.studioPort}));
    // A silent socket would otherwise keep the only slot indefinitely.
    // Its normal close handler interrupts pending sends and publishes offline.
    if (this.studioPort && event.event==="studio.chat.connection" && event.state==="stale")
      this.peer?.socket.terminate();
    // A transition is not a transcript write.
    if (event.event==="studio.chat.connection") this.broadcast();
  });
  connection() {
    return {schema:"studio.chat.v1",port:this.studioPort,...this.health.snapshot()};
  }
  reconnect() {
    if (!this.studioPort || this.connection().state==="ready") return false;
    this.health.request();
    if (this.peer?.health && this.peer.socket.readyState===WebSocket.OPEN)
      this.peer.socket.send(JSON.stringify({type:"reconnect"}));
    return true;
  }
  private viewers = new Set<WebSocket>();
  private history?:ReturnType<typeof studioHistory>;
  private conversation?:string;
  // Signed-in developer transcripts stay private to their original socket.
  private recipients = new WeakMap<Message,WebSocket>();
  private messages:Message[] = [];
  private pending = new Map<string,{message:Message,timer:ReturnType<typeof setTimeout>}>();
  private name:string;
  constructor(name:string) { this.name = name; }

  snapshot(viewer?:WebSocket) {
    const visible = (item:Message) => !viewer || !!this.history || this.recipients.get(item)===viewer;
    const pending = [...this.pending.values()].filter(p=>visible(p.message)).map(p=>p.message.id);
    const conversation = this.conversation;
    const health = this.connection();
    return {supportsInspection:!!this.studioPort,supportsReplyContext:true, conversation, channel:this.name, connected:health.connected, health, agent:this.peer?.name, pane:this.peer?.pane,
      current:pending[0], pending, messages:this.messages.filter(visible)};
  }
  private save() {
    if (this.conversation) this.history?.save(this.conversation,this.messages);
  }
  private publish() {
    this.save();
    this.broadcast();
  }
  private broadcast() {
    for (const ws of this.viewers) if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(this.snapshot(ws)));
  }
  private take(id:string) {
    const item = this.pending.get(id);
    if (!item) return;
    clearTimeout(item.timer);
    this.pending.delete(id);
    return item.message;
  }
  private fail(id:string, detail:string, delivery:"unknown"|"unsent" = "unknown") {
    const message = this.take(id);
    if (!message) return;
    Object.assign(message, {status:"Failed", detail, delivery});
    this.publish();
  }
  private answer({replyTo,text}:z.infer<typeof reply>) {
    // A lost acknowledgement may still be followed by an answer. Accept
    // that answer once, against the original ID, never against a resend.
    const question = this.peer && (this.take(replyTo) ??
      this.messages.find(m=>m.id===replyTo && m.delivery==="unknown"));
    if (!question) throw new Error("No matching active message");
    question.status = "Answered";
    delete question.delivery;
    delete question.detail;
    const viewer = this.recipients.get(question);
    const message:Message = {id:randomUUID(), from:"agent", text, replyTo};
    if (viewer) this.recipients.set(message,viewer);
    this.messages.push(message);
    this.messages = this.messages.slice(-100);
    this.publish();
    return message;
  }
  async callback(request:Request) {
    const body = z.object({session:z.string(), ...reply.shape}).safeParse(await request.json().catch(() => null));
    if (!body.success || body.data.session !== this.peer?.session) return new Response(null,{status:403});
    try { return Response.json(this.answer(body.data)); }
    catch { return new Response(null,{status:409}); }
  }
  tools(server:McpServer) {
    const result = (value:unknown) => ({content:[{type:"text" as const, text:JSON.stringify(value)}]});
    server.registerTool("current_channel", {
      description:"Read the connected Blue Jay chat channel and its pending message IDs.",
      inputSchema:z.object({}), annotations:{readOnlyHint:true},
    }, async () => result(this.snapshot()));
    if (this.studioPort) server.registerTool("inspect_selection", {
      description:"Inspect a Studio selection as it appeared at send time. Start with text. Request image for a cropped rendering.",
      inputSchema:z.object({messageId:z.string().uuid(),detail:z.enum(["text","image"]).default("text")}),
      annotations:{readOnlyHint:true},
    }, async ({messageId,detail})=>{
      const saved = this.selections.get(messageId);
      const message = this.messages.find(item=>item.id===messageId);
      if (!this.peer || !saved || !message || (detail==="image" && !saved.image))
        return {isError:true,content:[{type:"text" as const,text:"Selection unavailable or expired."}]};
      const {image,...info} = saved;
      if (detail==="image" && image)
        return {content:[{type:"image" as const,data:image,mimeType:"image/png"}]};
      return result({...info,page:message.page,selected:message.selected,imageAvailable:!!image});
    });
    server.registerTool("post_chat", {
      description:"Reply once to a pending Blue Jay chat message using its ID.",
      inputSchema:reply,
    }, async args => {
      try { return result(this.answer(args)); }
      catch (err) { return {...result((err as Error).message), isError:true}; }
    });
  }
  private connectBridge(socket:WebSocket) {
    socket.once("message", data => {
      const info = registration.safeParse(parse(data.toString()));
      if (!info.success || this.peer) return socket.close(1008, "Invalid or occupied channel");
      this.peer = {...info.data,socket};
      const conversation = key(this.history?.scope ?? this.name,info.data.session);
      if (this.conversation !== conversation) {
        this.selections.clear();
        this.conversation = conversation;
        this.messages = this.history?.load(conversation) ?? [];
      }
      this.health.update(this.peer.health ? "ready" : "unverified");
      socket.on("message", raw => {
        const input = parse(raw.toString());
        const status = report.safeParse(input);
        if (status.success && this.peer?.health) {
          this.health.update(status.data.state);
          return;
        }
        const ack = z.object({id:z.string(), status:z.enum(["Waiting for agent","Sent","Failed"]),delivery:z.enum(["unknown","unsent"]).optional(),detail:z.string().max(500).optional()})
          .safeParse(input);
        if (!ack.success) return;
        const item = this.pending.get(ack.data.id);
        if (!item) return;
        if (ack.data.status === "Failed") return this.fail(ack.data.id, ack.data.detail ?? "Delivery failed",
          ack.data.delivery);
        item.message.status = ack.data.status;
        this.publish();
      });
      socket.once("close", () => {
        this.peer = undefined;
        for (const {message,timer} of this.pending.values()) {
          clearTimeout(timer);
          interrupt(message);
        }
        this.pending.clear();
        this.save();
        this.health.update("offline");
      });
    });
  }
  private connectViewer(socket:WebSocket, signal?:AbortSignal) {
    this.viewers.add(socket);
    socket.once("close", () => this.viewers.delete(socket));
    socket.send(JSON.stringify(this.snapshot(socket)));
    socket.on("message", raw => {
      if (signal?.aborted) return;
      const input = parse(raw.toString());
      if (z.object({type:z.literal("reconnect")}).strict().safeParse(input).success) {
        this.reconnect();
        return;
      }
      const data = outgoing.safeParse(input);
      const clientId = z.object({clientId:z.string().uuid()}).safeParse(input).data?.clientId;
      if (!data.success || (data.data.conversation && data.data.conversation!==this.conversation) ||
          !this.connection().connected || this.peer?.socket.readyState !== WebSocket.OPEN || this.pending.size >= 10) {
        socket.send(JSON.stringify({clientId,error:"Message not queued. Check the connection, length or queue."}));
        return;
      }
      const {conversation,...request} = data.data;
      const message:Message = {...request, id:randomUUID(), from:"you", status:"Sending"};
      const saved = this.studioPort && message.selected && attached.safeParse(input).data?.selection;
      if (saved) {
        this.selections.set(message.id,saved);
        if (this.selections.size>20) this.selections.delete(this.selections.keys().next().value!);
      }
      if (!this.history) this.recipients.set(message,socket);
      const timer = setTimeout(() => this.fail(message.id, "No reply received. Check the agent before resending."), 15 * 60_000);
      timer.unref();
      this.pending.set(message.id,{message,timer});
      this.messages.push(message);
      this.messages = this.messages.slice(-100);
      // Record before dispatch so a restart cannot erase an in-flight send.
      this.publish();
      this.peer.socket.send(JSON.stringify({...message,channel:this.name,inspectable:saved ? true : undefined}));
    });
  }
  // Per-socket transcript. This path never joins the coding agent queue.
  private assistant(socket:WebSocket, access:Extract<Access,{mode:"assistant"}>) {
    const messages:Message[] = [];
    const publish = () => socket.send(JSON.stringify({supportsReplyContext:true,connected:true,
      agent:"Assistant",pane:"Read only",messages}));
    publish();
    let busy = false;
    socket.on("message",async raw => {
      if (access.signal.aborted) return;
      const question = outgoing.safeParse(parse(raw.toString()));
      if (!question.success || busy) return socket.send(JSON.stringify({error:"Please wait or shorten your question."}));
      busy = true;
      messages.push({...question.data,id:randomUUID(),from:"you"});
      publish();
      let text;
      try { text = await access.explain(question.data); }
      catch { text = "I couldn’t load the explanation. Try again."; }
      busy = false;
      if (socket.readyState !== WebSocket.OPEN) return;
      messages.push({id:randomUUID(),from:"agent",text});
      if (messages.length > 100) messages.splice(0,2);
      publish();
    });
  }
  attach(server:Server, authorize?:SiteBackend["access"], studioRoot?:string) {
    if (studioRoot) server.once("listening",()=>{
      const address = server.address();
      if (address && typeof address!=="string") {
        this.studioPort = address.port;
        this.history = studioHistory(studioRoot,this.name,address.port);
      }
    });
    const sockets = new WebSocketServer({noServer:true, maxPayload:studioRoot ? 256*1024 : 32768});
    server.on("upgrade",(req,socket,head) => {
      const bridge = req.url === "/__bluejay/bridge";
      if (!bridge && req.url !== (authorize ? "/api/chat" : "/__bluejay/chat")) return;
      const access = !bridge && authorize ? authorize(req) : undefined;
      if (!bridge && authorize && !access) return socket.destroy();
      const {host="",origin} = req.headers;
      if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || (bridge ? origin !== undefined : origin !== "http://"+host)) {
        socket.destroy();
        return;
      }
      sockets.handleUpgrade(req,socket,head,ws => {
        ws.on("error",()=>ws.terminate());
        if (access) bindSession(ws,access);
        if (bridge) this.connectBridge(ws);
        else if (access?.mode === "assistant") this.assistant(ws,access);
        else this.connectViewer(ws,access?.signal);
      });
    });
  }
}

function parse(value:string):unknown {
  try { return JSON.parse(value); } catch { return null; }
}
