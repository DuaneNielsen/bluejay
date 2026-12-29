import "./testState.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {WebSocket} from "ws";
import {chromium} from "playwright";
import {start} from "../studio/dev.ts";

test("a live relay with a lost target reports an outage and reconnects without replay", {timeout:60000}, async () => {
  const server = await start("example",0);
  const url = server.resolvedUrls!.local[0];
  const endpoint = url+"__bluejay/chat/health";
  const health = async () => (await fetch(endpoint)).json();
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  const bridge = new WebSocket(url.replace("http:", "ws:")+"__bluejay/bridge");
  try {
    await once(bridge,"open");
    const frames:any[] = [];
    bridge.on("message",raw=>frames.push(JSON.parse(raw.toString())));
    assert.equal((await health()).state,"offline");
    bridge.send(JSON.stringify({name:"Fixture",session:"private-test",health:true}));
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(url);
    await page.locator(".launch").click();
    const input = page.locator(".chat-box textarea");
    await input.fill("private draft");
    await page.getByRole("button",{name:"Minimize chat"}).click();
    bridge.send(JSON.stringify({type:"health",state:"unavailable"}));
    await page.locator(".launch").getByText("Offline").waitFor();
    const down = await health();
    assert.equal(down.schema,"studio.chat.v1");
    assert.equal(down.port,Number(new URL(url).port));
    assert.equal(down.state,"unavailable");
    assert.equal(down.connected,false);
    assert.doesNotMatch(JSON.stringify(down),/private|Fixture/);
    await page.locator(".launch").click();
    assert.ok(await input.isDisabled());
    const request = once(bridge,"message");
    await page.getByRole("button",{name:"Reconnect",exact:true}).click();
    await request;
    assert.deepEqual(frames,[{type:"reconnect"}]);
    bridge.send(JSON.stringify({type:"health",state:"ready"}));
    await page.locator(".chat-box textarea:enabled").waitFor();
    assert.equal(await input.inputValue(),"private draft");
    assert.equal((await health()).state,"ready");
    assert.equal(frames.length,1);
    await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
    bridge.terminate();
    const copy = page.getByRole("button",{name:"Copy reconnection instructions"});
    await copy.click();
    const instructions = await page.evaluate(()=>navigator.clipboard.readText());
    assert.ok(instructions.includes("node chat/herdr/bridge.mjs "+down.port));
    assert.ok(instructions.includes(endpoint));
    assert.doesNotMatch(instructions,/private|Fixture/);
    await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:undefined}));
    await copy.click();
    assert.equal(await page.getByLabel("Reconnection instructions",{exact:true}).inputValue(),instructions);
    assert.equal(await input.inputValue(),"private draft");
  } finally {
    bridge.terminate();
    await browser.close();
    await server.close();
  }
});

test("health expires without a fresh target report and emits transitions only", async t => {
  const {ChatHealth} = await import("./health.ts");
  t.mock.timers.enable({apis:["Date","setTimeout"]});
  const events:string[] = [];
  const health = new ChatHealth(event => events.push(event.state));
  health.update("ready");
  t.mock.timers.tick(20000);
  health.update("ready");
  t.mock.timers.tick(26000);
  assert.equal(health.snapshot().connected,true);
  t.mock.timers.tick(20000);
  assert.equal(health.snapshot().connected,false);
  health.update("ready");
  health.update("offline");
  t.mock.timers.tick(60000);
  assert.deepEqual(events,["ready","stale","ready","offline"]);
});

test("a silent adapter releases its slot after the heartbeat deadline", {timeout:10000}, async t=>{
  const server = await start("example",0);
  const url = server.resolvedUrls!.local[0];
  const endpoint = url.replace("http:", "ws:")+"__bluejay/bridge";
  const silent = new WebSocket(endpoint);
  let replacement:WebSocket|undefined;
  try {
    await once(silent,"open");
    t.mock.timers.enable({apis:["setTimeout"]});
    silent.send(JSON.stringify({name:"silent",session:"one",health:true}));
    const state = async () => (await (await fetch(url+"__bluejay/chat/health")).json()).state;
    await t.waitFor(async()=>assert.equal(await state(),"ready"));
    t.mock.timers.tick(45000);
    t.mock.timers.reset();
    await t.waitFor(()=>assert.equal(silent.readyState,WebSocket.CLOSED),{timeout:2000});
    assert.equal(await state(),"offline");
    replacement = new WebSocket(endpoint);
    await once(replacement,"open");
    replacement.send(JSON.stringify({name:"replacement",session:"two",health:true}));
    await t.waitFor(async()=>assert.equal(await state(),"ready"));
  } finally {
    silent.terminate();
    replacement?.terminate();
    await server.close();
  }
});
