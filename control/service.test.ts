import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { WebSocket } from "ws";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { BrowserControl, attachBrowsers, mcpHandler } from "./service.ts";

async function fixture(timeout = 100) {
  const control = new BrowserControl(timeout);
  const app = new Hono();
  const mcp = mcpHandler(control, () => [{ name: "markdown" }]);
  app.all("/mcp", (c) => mcp.fetch(c.req.raw));
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const port = (server.address() as { port: number }).port;
  const url = `http://127.0.0.1:${port}`;
  const sockets = attachBrowsers(server as import("node:http").Server, control);
  async function browser(reply = true) {
    const socket = new WebSocket(`${url.replace("http", "ws")}/api/control/browser`, { origin: url });
    const [raw] = await once(socket, "message");
    const id = JSON.parse(raw.toString()).browserId;
    const requests: any[] = [];
    socket.on("message", (raw) => {
      const request = JSON.parse(raw.toString());
      requests.push(request);
      if (reply) socket.send(JSON.stringify({ requestId: request.requestId, result: { location: { plugin: "markdown", selected: "observed.md" } } }));
    });
    return { socket, id, requests };
  }
  async function close() {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    (server as import("node:http").Server).closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  return { control, url, browser, close };
}

test("routes only to explicit target and returns observed state", async () => {
  const f = await fixture();
  try {
    const a = await f.browser(); const b = await f.browser();
    await assert.rejects(f.control.request(undefined, "inspect"), /Specify browserId/);
    const result = await f.control.request(a.id, "navigate", { plugin: "markdown", selected: "requested.md" });
    assert.deepEqual(result, { browserId: a.id, location: { plugin: "markdown", selected: "observed.md" } });
    assert.equal(a.requests.length, 1); assert.equal(b.requests.length, 0);
  } finally { await f.close(); }
});

test("absent, unresponsive and disconnected browsers fail within bounds", async () => {
  const f = await fixture(80);
  try {
    await assert.rejects(f.control.request("missing", "inspect"), /absent/);
    const a = await f.browser(false);
    await assert.rejects(f.control.request(a.id, "navigate", { plugin: "markdown" }), /timed out/);
    const pending = f.control.request(a.id, "inspect");
    a.socket.close();
    await assert.rejects(pending, /disconnected/);
    await assert.rejects(f.control.request(a.id, "inspect"), /absent/);
  } finally { await f.close(); }
});

test("SDK client negotiates MCP, lists three tools, validates schema and receives browser acknowledgement", async () => {
  const f = await fixture(1000);
  const client = new Client({ name: "bluejay-test", version: "1" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${f.url}/mcp`)));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), ["describe_navigation", "inspect_location", "navigate"]);
    const a = await f.browser();
    const result = await client.callTool({ name: "navigate", arguments: { browserId: a.id, address: { plugin: "markdown", selected: "requested.md" } } });
    assert.equal(result.isError, undefined);
    assert.match(JSON.stringify(result), /observed.md/);
    const bad = await client.callTool({ name: "navigate", arguments: { address: { plugin: "markdown" } } });
    assert.equal(bad.isError, true);
    assert.equal(a.requests.length, 1);
  } finally { await client.close(); await f.close(); }
});

test("navigation waits for acknowledgement; another browser cannot acknowledge it", async () => {
  const f = await fixture(1000);
  try {
    const a = await f.browser(false); const b = await f.browser(false);
    let completed = false;
    const pending = f.control.request(a.id, "navigate", { plugin: "markdown", selected: "target.md" }).then((result) => { completed = true; return result; });
    await once(a.socket, "message");
    const request = a.requests[0];
    b.socket.send(JSON.stringify({ requestId: request.requestId, result: { location: { selected: "spoofed.md" } } }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(completed, false);
    a.socket.send(JSON.stringify({ requestId: request.requestId, result: { location: { plugin: "markdown", selected: "target.md" } } }));
    assert.deepEqual(await pending, { browserId: a.id, location: { plugin: "markdown", selected: "target.md" } });
  } finally { await f.close(); }
});
