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
