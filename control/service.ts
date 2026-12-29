import { bindSession, type SiteBackend } from "../studio/access.ts";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

export const addressSchema = z.object({ plugin: z.string().min(1), page: z.string().optional(), selected: z.string().optional() }).strict();
const guideSchema = z.object({
  mode: z.enum(["tour", "choose"]),
  title: z.string().min(1).max(200),
  steps: z.array(z.object({
    page: z.string().min(1), selected: z.string().min(1).optional(), label: z.string().min(1).max(300),
  }).strict()).min(1).max(50),
}).strict();
export type Address = z.infer<typeof addressSchema>;
type Pending = { socket: WebSocket; resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };
export class BrowserControl {
  browsers = new Map<string, WebSocket>();
  private pending = new Map<string, Pending>();
  private timeoutMs: number;
  constructor(timeoutMs = 3000) { this.timeoutMs = timeoutMs; }
  connect(socket: WebSocket) {
    const id = randomUUID();
    this.browsers.set(id, socket);
    socket.send(JSON.stringify({ type: "hello", browserId: id }));
    socket.on("message", (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        const pending = this.pending.get(message.requestId);
        if (!pending || pending.socket !== socket) return;
        clearTimeout(pending.timer);
        this.pending.delete(message.requestId);
        if (message.error) pending.reject(new Error(String(message.error)));
        else pending.resolve({ browserId: id, ...message.result });
      } catch { /* Ignore invalid frames; requests still expire. */ }
    });
    socket.on("close", () => {
      this.browsers.delete(id);
      for (const [key, pending] of this.pending) {
        if (pending.socket !== socket) continue;
        clearTimeout(pending.timer);
        this.pending.delete(key);
        pending.reject(new Error("Browser disconnected"));
      }
    });
    socket.on("error", () => socket.close());
    return id;
  }
  request(browserId: string | undefined, method: string, address?: Address | z.infer<typeof guideSchema>): Promise<unknown> {
    if (!browserId) {
      if (this.browsers.size !== 1) return Promise.reject(new Error(`Specify browserId; connected browsers: ${JSON.stringify([...this.browsers.keys()])}`));
      browserId = [...this.browsers.keys()][0];
    }
    const socket = this.browsers.get(browserId);
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Browser is absent or closed"));
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error("Browser acknowledgement timed out"));
      }, this.timeoutMs);
      this.pending.set(requestId, { socket, resolve, reject, timer });
      socket.send(JSON.stringify({ requestId, method, address }), (error) => {
        if (!error) return;
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(error);
      });
    });
  }
}

export function mcpHandler(control: BrowserControl, plugins: () => unknown[], guides = false, chat?: import("../chat/channel.ts").ChatChannel) {
  return createMcpHandler(() => {
    const server = new McpServer({ name: "bluejay-navigation", version: "0.1.0" });
    const result = async (work: () => Promise<unknown>) => {
      try {
        const value = await work();
        return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
      } catch (error) {
        return { isError: true, content: [{ type: "text" as const, text: (error as Error).message }] };
      }
    };
    server.registerTool("describe_navigation", {
      description: "List registered plugins and connected browser IDs. With browserId, describe its active plugin's selectable viewing addresses.",
      inputSchema: z.object({ browserId: z.string().optional() }).strict(),
      annotations: { readOnlyHint: true },
    }, ({ browserId }) => result(async () => ({ plugins: plugins(), browsers: [...control.browsers.keys()], ...(browserId ? { navigation: await control.request(browserId, "describe") } : {}) })));
    if (chat?.connection().port) server.registerTool("inspect_highlight", {
      description:"Read visible text of the currently highlighted Studio widget. For the original at send time use inspect_selection.",
      inputSchema:z.object({browserId:z.string().optional()}).strict(), annotations:{readOnlyHint:true},
    }, ({browserId}) => result(()=>control.request(browserId,"highlight")));
    server.registerTool("inspect_location", {
      description: "Ask a live browser for its actual location and selection. Omit browserId only when exactly one browser is connected.",
      inputSchema: z.object({ browserId: z.string().optional() }).strict(), annotations: { readOnlyHint: true },
    }, ({ browserId }) => result(() => control.request(browserId, "inspect")));
    server.registerTool("navigate", {
      description: "Navigate a specified browser to a viewing address and wait for browser-observed completion. Never performs plugin actions or plan mutation.",
      inputSchema: z.object({ browserId: z.string().min(1), address: addressSchema }).strict(),
      annotations: { destructiveHint: false, openWorldHint: false },
    }, ({ browserId, address }) => result(() => control.request(browserId, "navigate", address)));
    if (guides) server.registerTool("present_guide", {
      description: "Show a step-by-step tour or ask the user to choose a viewing destination. Read describe_navigation afterwards for the choice and history.",
      inputSchema: z.object({browserId: z.string().min(1), guide: guideSchema}).strict(),
      annotations: {destructiveHint: false, openWorldHint: false},
    }, ({browserId, guide}) => result(() => control.request(browserId, "guide", guide)));
    chat?.tools(server);
    return server;
  });
}

export function attachBrowsers(server: Server, control: BrowserControl, shared = false, authorize?:SiteBackend["access"]) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on("upgrade", (request, socket, head) => {
    const host = request.headers.host ?? "";
    const origin = request.headers.origin;
    // Other listeners (including Vite HMR) own their upgrade paths.
    if (request.url !== "/api/control/browser") {
      if (!shared) socket.destroy();
      return;
    }
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || !origin || origin !== `http://${host}`) {
      socket.destroy();
      return;
    }
    const access = authorize?.(request);
    if (authorize && access?.mode !== "developer") return socket.destroy();
    sockets.handleUpgrade(request, socket, head, ws => {
      if (access) bindSession(ws,access);
      control.connect(ws);
    });
  });
  return sockets;
}
