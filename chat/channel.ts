import {bindSession, type Access, type SiteBackend} from "../studio/access.ts";
import {replyContext, type ReplyContext} from "../shared/reply.ts";
import {createHash,randomUUID} from "node:crypto";
import type {Server} from "node:http";
import {WebSocket, WebSocketServer} from "ws";
import * as z from "zod/v4";
import type {McpServer} from "@modelcontextprotocol/server";

const registration = z.object({name:z.string().trim().min(1).max(80), session:z.string().min(1), pane:z.string().min(1).optional()});
const outgoing = z.object({clientId:z.string().uuid().optional(),context:replyContext.optional(), text:z.string().trim().min(1).max(4000), page:z.string(), selected:z.string().optional()});
export type Question = z.infer<typeof outgoing>;
const reply = z.object({replyTo:z.string(), text:z.string().trim().min(1).max(64000)});
type Message = {
  context?:ReplyContext; id:string; text:string; from:"you"|"agent"; page?:string; selected?:string;
  replyTo?:string; status?:"Sending"|"Waiting for agent"|"Sent"|"Answered"|"Failed"; detail?:string;
};
type Peer = z.infer<typeof registration> & {socket:WebSocket};

// A dev server owns one channel shared by its tabs. Never forward the previous
// agent's backlog to a replacement adapter or retry a delivery of unknown outcome.
export class ChatChannel {
  private peer?:Peer;
  private viewers = new Set<WebSocket>();
  private messages:Message[] = [];
  private pending = new Map<string,{message:Message,timer:ReturnType<typeof setTimeout>}>();
  private name:string;
  constructor(name:string) { this.name = name; }

  snapshot() {
    const conversation = this.peer && createHash("sha256").update(JSON.stringify([this.name,this.peer.session])).digest("hex");
    return {supportsReplyContext:true, conversation, channel:this.name, connected:!!this.peer, agent:this.peer?.name, pane:this.peer?.pane,
      current:this.pending.keys().next().value, pending:[...this.pending.keys()], messages:this.messages};
  }
  private publish() {
    const data = JSON.stringify(this.snapshot());
    for (const ws of this.viewers) if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
  private take(id:string) {
    const item = this.pending.get(id);
    if (!item) return;
    clearTimeout(item.timer);
    this.pending.delete(id);
    return item.message;
  }
  private fail(id:string, detail:string) {
    const message = this.take(id);
    if (!message) return;
    Object.assign(message, {status:"Failed", detail});
    this.publish();
  }
  private answer({replyTo,text}:z.infer<typeof reply>) {
    const question = this.take(replyTo);
    if (!question) throw new Error("No matching active message");
    question.status = "Answered";
    const message:Message = {id:randomUUID(), from:"agent", text, replyTo};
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
      this.messages = [];
      this.publish();
      socket.on("message", raw => {
        const ack = z.object({id:z.string(), status:z.enum(["Waiting for agent","Sent","Failed"]),detail:z.string().optional()})
          .safeParse(parse(raw.toString()));
        if (!ack.success) return;
        const item = this.pending.get(ack.data.id);
        if (!item) return;
        if (ack.data.status === "Failed") return this.fail(ack.data.id, ack.data.detail ?? "Delivery failed");
        item.message.status = ack.data.status;
        this.publish();
      });
      socket.once("close", () => {
        this.peer = undefined;
        for (const {message,timer} of this.pending.values()) {
          clearTimeout(timer);
          message.detail = "Connection lost. Check delivery before resending.";
          message.status = "Failed";
        }
        this.pending.clear();
        this.publish();
      });
    });
  }
  private connectViewer(socket:WebSocket, signal?:AbortSignal) {
    this.viewers.add(socket);
    socket.once("close", () => this.viewers.delete(socket));
    socket.send(JSON.stringify(this.snapshot()));
    socket.on("message", raw => {
      if (signal?.aborted) return;
      const data = outgoing.safeParse(parse(raw.toString()));
      if (!data.success || this.peer?.socket.readyState !== WebSocket.OPEN || this.pending.size >= 10) {
        socket.send(JSON.stringify({error:"Message not queued. Check the connection, length or queue."}));
        return;
      }
      const message:Message = {...data.data, id:randomUUID(), from:"you", status:"Sending"};
      const timer = setTimeout(() => this.fail(message.id, "No reply received. Check the agent before resending."), 15 * 60_000);
      timer.unref();
      this.pending.set(message.id,{message,timer});
      this.peer.socket.send(JSON.stringify({...message,channel:this.name}));
      this.messages.push(message);
      this.messages = this.messages.slice(-100);
      this.publish();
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
  attach(server:Server, authorize?:SiteBackend["access"]) {
    const sockets = new WebSocketServer({noServer:true, maxPayload:32768});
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
