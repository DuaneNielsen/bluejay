import type { SiteBackend } from "./access.ts";
import { ChatChannel } from "../chat/channel.ts";
import { readFile } from "node:fs/promises";
import { Server } from "node:http";
import { resolve } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { createServer, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { attachBrowsers, BrowserControl, mcpHandler } from "../control/service.ts";

export async function start(directory: string, port: number, comparison?: string, api?: SiteBackend, plugins:Plugin[] = []) {
  if (port === 7410) throw new Error("7410 is reserved for the portal");
  const root = resolve(directory);
  const { name, requiresBackend } = JSON.parse(await readFile(resolve(root, "viewer.json"), "utf8"));
  if (requiresBackend && !api) throw Error("Start this site with its backend. For Fieldnotes use npm run reference.");
  const control = new BrowserControl();
  const chat = new ChatChannel(name);
  const mcp = mcpHandler(control, () => [{ name }], true, chat);
  const handle = getRequestListener(request => {
    const host = request.headers.get("host") ?? "";
    const origin = request.headers.get("origin");
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || (origin && origin !== "http://" + host))
      return new Response("Invalid host or origin", { status: 403 });
    const path = new URL(request.url).pathname;
    if (path === "/__bluejay/chat/health" || path === "/__bluejay/chat/reconnect") {
      if (api && !api.studio) return new Response(null,{status:404});
      if (path.endsWith("/health") && request.method==="GET")
        return Response.json(chat.connection(),{headers:{"Cache-Control":"no-store"}});
      if (path.endsWith("/reconnect") && !origin && request.method==="POST" &&
          request.headers.get("x-bluejay-reconnect")==="1") {
        const requested = chat.reconnect();
        return Response.json({requested,...chat.connection()},{status:requested ? 202 : 200});
      }
      return new Response(null,{status:403});
    }
    if (path === "/__bluejay/reply") {
      if (origin || request.method !== "POST" || request.headers.get("x-bluejay-hook") !== "1")
        return new Response(null, {status:403});
      return chat.callback(request);
    }
    if (api && new URL(request.url).pathname.startsWith("/api/")) return api.fetch(request);
    if (api && (origin || request.headers.has("sec-fetch-site"))) return new Response(null,{status:403});
    return mcp.fetch(request);
  });
  const server = await createServer({
    root, configFile: false, envDir: false,
    cacheDir: resolve(root, "node_modules/.vite"),
    server: { host: "127.0.0.1", port, strictPort: true, cors: false },
    resolve: { alias: { "@bluejay/site": resolve(import.meta.dirname, "../framework/index.ts"), "@bluejay": resolve(import.meta.dirname, "../shared") } },
    plugins: [vue(), ...plugins, {
      name: "bluejay-control",
      transformIndexHtml() {
        const tags = [];
        if (comparison) tags.push({tag:"meta", attrs:{name:"bluejay-comparison",content:comparison}, injectTo:"head" as const});
        if (api?.studio) tags.push({tag:"meta", attrs:{name:"bluejay-studio",content:"local"}, injectTo:"head" as const});
        return tags;
      },
      configureServer(vite) {
        if (!(vite.httpServer instanceof Server)) throw new Error("Expected a local HTTP server");
        attachBrowsers(vite.httpServer, control, true, api?.access);
        chat.attach(vite.httpServer, api?.access, !api || api.studio ? root : undefined);
        vite.middlewares.use((req, res, next) => {
          if ((api && req.url?.startsWith("/api/")) || ["/mcp", "/__bluejay/reply", "/__bluejay/chat/health", "/__bluejay/chat/reconnect"].includes(req.url?.split("?")[0] ?? "")) return handle(req, res);
          next();
        });
      },
    }],
  });
  await server.listen();
  return server;
}

if (import.meta.main) {
  const server = await start(process.argv[2] ?? "example", Number(process.env.PORT ?? 17420));
  server.printUrls();
}
