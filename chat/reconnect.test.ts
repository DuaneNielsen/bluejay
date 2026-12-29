import "./testState.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {on,once} from "node:events";
import {spawn} from "node:child_process";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {WebSocket} from "ws";
import {start} from "../studio/dev.ts";

test("a named agent moves panes, reconnect verifies its replacement and never replays", {timeout:45000}, async t => {
  const dir = await mkdtemp("/tmp/bj-reconnect-");
  const cli = dir+"/agent";
  await writeFile(cli,`#!/usr/bin/python3
import json,sys
from pathlib import Path
args=sys.argv[1:]
if args[:2]==["agent","get"]:
    assert args[2] in ["old","writer"]
    pane="new" if args[2]=="writer" else "old"
    print(json.dumps({"result":{"agent":{"name":"writer","pane_id":pane,
        "agent_session":{"agent":"fixture","value":pane+"-session"}}}}))
    sys.exit()
assert args[:2]==["agent","prompt"]
assert args[4:]==["--guard-session",args[2]+"-session"]
with Path(__file__).with_name("calls").open("a") as f:
    print(args[2],args[3].splitlines()[-1],file=f)
if args[2]=="old":
    print(json.dumps({"error":{"code":"agent_not_found"}}),file=sys.stderr)
    sys.exit(1)
`,{mode:0o700});
  const server = await start("example",0);
  const url = new URL(server.resolvedUrls!.local[0]);
  const viewer = new WebSocket(url.href.replace("http:", "ws:")+"__bluejay/chat",{origin:url.origin});
  const stream = on(viewer,"message",{signal:t.signal});
  const next = async () => {
    const frame = await stream.next();
    assert.ok(!frame.done);
    return JSON.parse(String(frame.value[0]));
  };
  const bridge = spawn(process.execPath,["chat/herdr/bridge.mjs",url.port],{stdio:"inherit",
    env:{HERDR_ENV:"1",HERDR_BIN_PATH:cli,HERDR_PANE_ID:"old"}});
  const exit = once(bridge,"exit");
  try {
    let state = await next();
    if (!state.connected) state = await next();
    assert.equal(state.pane,"old");
    viewer.send(JSON.stringify({text:"original",page:"home"}));
    do { state = await next(); } while (state.connected);
    assert.equal(state.health.state,"unavailable");
    assert.equal(state.messages[0].detail,"agent_not_found");
    const endpoint = new URL("/__bluejay/chat/reconnect",url);
    assert.equal((await fetch(endpoint,{method:"POST"})).status,403);
    const response = await fetch(endpoint,{method:"POST",headers:{"X-Bluejay-Reconnect":"1"}});
    assert.equal(response.status,202);
    do { state = await next(); } while (!state.connected);
    assert.equal(state.pane,"new");
    assert.deepEqual(state.messages,[]);
    viewer.send(JSON.stringify({text:"fresh",page:"home"}));
    do { state = await next(); } while (state.messages[0]?.status!=="Sent");
    assert.equal(await readFile(dir+"/calls","utf8"),"old original\nnew fresh\n");
  } finally {
    bridge.kill();
    await exit;
    viewer.terminate();
    await server.close();
    await rm(dir,{recursive:true,force:true});
  }
});

test("a dropped bridge rechecks the original session and recovers without a prompt", {timeout:15000}, async t => {
  const dir = await mkdtemp("/tmp/bj-drop-");
  const cli = dir+"/agent";
  await writeFile(cli,`#!/usr/bin/python3
import json,sys
from pathlib import Path
with Path(__file__).with_name("calls").open("a") as f:
    print(*sys.argv[1:],file=f)
assert sys.argv[1:]==["agent","get","old"]
session="replacement" if Path(__file__).with_name("changed").exists() else "original"
print(json.dumps({"result":{"agent":{"name":"writer","pane_id":"old","agent_session":{"value":session}}}}))
`,{mode:0o700});
  const server = await start("example",0);
  const url = new URL(server.resolvedUrls!.local[0]);
  const events:any[] = [];
  t.mock.method(console,"info",(line:string)=>{
    if (line.startsWith('{"') && line.includes("studio.chat.connection")) events.push(JSON.parse(line));
  });
  const socket = once(server.httpServer!,"connection");
  const bridge = spawn(process.execPath,["chat/herdr/bridge.mjs",url.port],{stdio:"inherit",
    env:{HERDR_ENV:"1",HERDR_BIN_PATH:cli,HERDR_PANE_ID:"old"}});
  const exit = once(bridge,"exit");
  try {
    const [first] = await socket;
    await t.waitFor(()=>assert.equal(events.at(-1)?.state,"ready"));
    const second = once(server.httpServer!,"connection",{signal:t.signal});
    first.destroy();
    await t.waitFor(()=>assert.equal(events.length,3),{timeout:5000});
    assert.deepEqual(events.map(e=>e.state),["ready","offline","ready"]);
    assert.ok(events.every(e=>e.port===Number(url.port)));
    assert.doesNotMatch(JSON.stringify(events),/writer|original/);
    assert.equal(await readFile(dir+"/calls","utf8"),"agent get old\nagent get old\n");
    await writeFile(dir+"/changed","");
    (await second)[0].destroy();
    assert.deepEqual(await exit,[1,null]);
    assert.equal(events.at(-1).state,"offline");
    assert.equal(await readFile(dir+"/calls","utf8"),"agent get old\n".repeat(3));
  } finally {
    bridge.kill();
    await exit;
    await server.close();
    await rm(dir,{recursive:true,force:true});
  }
});

test("the bridge survives a refused connection while Studio is restarting", {timeout:15000}, async t=>{
  const dir = await mkdtemp("/tmp/bj-refused-");
  const cli = dir+"/agent";
  await writeFile(cli,`#!/usr/bin/python3
import json,sys
from pathlib import Path
assert sys.argv[1:]==["agent","get","old"]
with Path(__file__).with_name("checks").open("a") as f:
    print("checked", file=f)
print(json.dumps({"result":{"agent":{"pane_id":"old","agent_session":{"value":"original"}}}}))
`,{mode:0o700});
  let server = await start("example",0);
  const url = new URL(server.resolvedUrls!.local[0]);
  await server.close();
  const bridge = spawn(process.execPath,["chat/herdr/bridge.mjs",url.port],{stdio:"inherit",
    env:{HERDR_ENV:"1",HERDR_BIN_PATH:cli,HERDR_PANE_ID:"old"}});
  const exit = once(bridge,"exit");
  try {
    await t.waitFor(async()=>assert.equal(await readFile(dir+"/checks","utf8"),"checked\nchecked\n"),{timeout:5000});
    server = await start("example",Number(url.port));
    await t.waitFor(async()=>{
      const res = await fetch(new URL("/__bluejay/chat/health",url));
      assert.equal((await res.json()).state,"ready");
    },{timeout:6000});
  } finally {
    bridge.kill();
    await exit;
    await server.close();
    await rm(dir,{recursive:true,force:true});
  }
});
