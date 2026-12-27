import "./testState.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {WebSocket} from "ws";
import {start} from "../studio/dev.ts";

// Exercise the actual bridge, hook and preview with a stand-in CLI. No live
// socket, user state, paid agent, pane or user keyboard is involved.
test("Herdr action waits for idle, and only the matching Codex turn replies", {timeout:15000}, async t => {
  const dir = await mkdtemp("/tmp/bluejay-chat-");
  t.after(() => rm(dir,{recursive:true,force:true}));
  const cli = dir + "/fixture";
  await writeFile(cli, `#!/usr/bin/python3
import json, os, subprocess, sys
from pathlib import Path
args = sys.argv[1:]
if args == ["agent","get","w1:sample"]:
    print(json.dumps({"result":{"agent":{"pane_id":"w1:sample","agent_session":{"agent":"codex","value":"sample"}}}}))
    sys.exit()
assert args[:3] == ["agent","prompt","w1:sample"]
assert args[4:] == ["--guard-session","sample"]
assert args[3].endswith("Hello!"), args[3]
viewer=json.loads(args[3].splitlines()[1].removeprefix("Viewer: "))
assert viewer["context"]["walkthrough"]["caption"] == "Check this"
assert viewer["context"]["walkthrough"]["target"] == "oslo"
marker=Path(os.environ["PLUGIN_DATA"]) / "once"
if not marker.exists():
    marker.touch()
    print(json.dumps({"error":{"code":"guard_input_not_empty"}}),file=sys.stderr)
    sys.exit(1)
def hook(name, turn, **fields):
    data=dict(hook_event_name=name, session_id="sample", turn_id=turn, **fields)
    assert subprocess.check_output(["python3",os.environ["HOOK"]],input=json.dumps(data).encode()).strip() == b"{}"
hook("UserPromptSubmit","turn-1",prompt=args[3])
hook("Stop","other",last_assistant_message="unrelated")
hook("Stop","turn-1",last_assistant_message="A matching reply")
hook("Stop","turn-1",last_assistant_message="duplicate")
`, {mode:0o700});
  const server = await start("example", 0);
  t.after(() => server.close());
  const url = new URL(server.resolvedUrls!.local[0]);
  const viewer = new WebSocket(url.href.replace("http:", "ws:")+"__bluejay/chat", {origin:url.origin});
  t.after(() => {viewer.terminate()});
  const next = async () => JSON.parse(String((await once(viewer,"message"))[0]));
  assert.equal((await next()).connected,false);
  const bridge = spawn(process.execPath,["chat/herdr/bridge.mjs",url.port], {env:{
    PATH:"/usr/bin:/bin", HERDR_ENV:"1", HERDR_PANE_ID:"w1:sample", HERDR_BIN_PATH:cli,
    PLUGIN_DATA:dir, HOOK:resolve("chat/codex/hooks/reply.py"),
  },stdio:"inherit"});
  t.after(() => {bridge.kill()});
  assert.equal((await next()).pane,"w1:sample");
  viewer.send(JSON.stringify({page:"overview",selected:"oslo",text:"Hello!",
    context:{walkthrough:{title:"Tour",step:1,total:2,caption:"Check this",page:"overview",target:"oslo"}}}));
  assert.equal((await next()).messages[0].status,"Sending");
  assert.equal((await next()).messages[0].status,"Waiting for agent");
  const result = await next();
  assert.equal(result.messages.length,2);
  assert.equal(result.messages[1].text,"A matching reply");
});

test("busy Codex gets a follow-up in the active turn before the first answer", {timeout:15000}, async t => {
  const {createServer} = await import("node:http");
  const {WebSocketServer} = await import("ws");
  const {mkdir} = await import("node:fs/promises");
  const dir = await mkdtemp("/tmp/bj-steer-");
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const control = dir+"/app-server-control";
  await mkdir(control);
  const http = createServer();
  const daemon = new WebSocketServer({server:http});
  http.listen(control+"/app-server-control.sock");
  await once(http,"listening");
  t.after(()=>{ daemon.close(); http.close(); });
  const steered:string[] = [];
  daemon.on("connection",ws=>ws.on("message",data=>{
    const {id,method,params} = JSON.parse(data.toString());
    if (method === "initialized") return;
    let result:unknown = {};
    if (method === "thread/turns/list") {
      assert.equal(params.threadId,"sample");
      result = {data:[{id:"active",status:"inProgress"}]};
    } else if (method === "turn/steer") {
      assert.equal(params.expectedTurnId,"active");
      assert.equal(params.threadId,"sample");
      steered.push(params.input[0].text.split("\n").at(-1));
      assert.match(params.input[0].text,/^Live Blue Jay follow-up/);
      if (steered.at(-1) === "Lost acknowledgement") return ws.terminate();
      result = {turnId:"active"};
    } else assert.equal(method,"initialize");
    ws.send(JSON.stringify({id,result}));
  }));
  const cli = dir+"/herdr";
  await writeFile(cli,`#!/usr/bin/python3
import sys,json
args=sys.argv[1:]
if args==["agent","get","w1:test"]:
    print(json.dumps({"result":{"agent":{"pane_id":"w1:test","agent_status":"working","agent_session":{"agent":"codex","value":"sample"}}}}))
    sys.exit()
assert args[:3]==["agent","prompt","w1:test"] and args[4:]==["--guard-session","sample"]
print(json.dumps({"error":{"code":"guard_not_idle"}}),file=sys.stderr)
sys.exit(1)
`,{mode:0o700});
  const server = await start("example",0);
  t.after(()=>server.close());
  const url = new URL(server.resolvedUrls!.local[0]);
  const viewer = new WebSocket(url.href.replace("http:","ws:")+"__bluejay/chat",{origin:url.origin});
  t.after(()=>viewer.terminate());
  const next = async () => JSON.parse(String((await once(viewer,"message"))[0]));
  await next();
  const bridge = spawn(process.execPath,["chat/codex/bridge.mjs",url.port],{env:{
    PATH:"/usr/bin:/bin",HERDR_ENV:"1",HERDR_PANE_ID:"w1:test",HERDR_BIN_PATH:cli,CODEX_HOME:dir,
  },stdio:"inherit"});
  t.after(()=>{bridge.kill()});
  assert.equal((await next()).connected,true);
  for(const text of ["Move it","Actually, stop"]) viewer.send(JSON.stringify({text,page:"home"}));
  for (;;) {
    const {messages} = await next();
    assert.ok(!messages.some((m:any)=>m.status==="Waiting for agent" || m.status==="Failed"));
    if(messages.length===2 && messages.every((m:any)=>m.status==="Sent")) break;
  }
  assert.deepEqual(steered,["Move it","Actually, stop"]);
  viewer.send(JSON.stringify({text:"Lost acknowledgement",page:"home"}));
  assert.equal((await next()).messages.at(-1).status,"Sending");
  const failed = (await next()).messages.at(-1);
  assert.equal(failed.status,"Failed");
  assert.match(failed.detail,/Delivery unknown/);
  assert.equal(steered.length,3);
});

for (const kind of ["claude","antigravity","other"]) {
  test(`Herdr delivers to ${kind} after idle and accepts a CLI reply without hooks`, {timeout:15000}, async t => {
    const dir = await mkdtemp("/tmp/bj-agent-");
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const server = await start("example",0);
    t.after(()=>server.close());
    const url = new URL(server.resolvedUrls!.local[0]);
    await writeFile(dir+"/zenity", '#!/bin/sh\necho "$PORT"\n', {mode:0o700});
    await writeFile(dir+"/herdr", `#!/usr/bin/python3
import json,os,sys
from pathlib import Path
args=sys.argv[1:]
if args==["agent","get","w1:test"]:
    print(json.dumps({"result":{"agent":{"pane_id":"w1:test","agent_status":"working",
        "agent_session":{"agent":os.environ["KIND"],"value":"fixture-session"}}}}))
    sys.exit()
assert args[:3]==["agent","prompt","w1:test"]
assert args[4:]==["--guard-session","fixture-session"]
marker=Path(__file__).with_name("seen")
if not marker.exists():
    marker.touch()
    print(json.dumps({"error":{"code":"guard_not_idle"}}),file=sys.stderr)
    sys.exit(1)
if args[3].endswith("Changed session"):
    print(json.dumps({"error":{"code":"guard_session_mismatch"}}),file=sys.stderr)
    sys.exit(1)
assert args[3].endswith("Hello!")
assert '"selected":"oslo"' in args[3]
assert "PORT="+os.environ["PORT"]+" node " in args[3]
assert "Codex" not in args[3]
`,{mode:0o700});
    const viewer = new WebSocket(url.href.replace("http:","ws:")+"__bluejay/chat",{origin:url.origin});
    t.after(()=>viewer.terminate());
    const next = async () => JSON.parse(String((await once(viewer,"message"))[0]));
    await next();
    const env = {PATH:dir+":/usr/bin:/bin",HERDR_ENV:"1",HERDR_BIN_PATH:dir+"/herdr",
      HERDR_PANE_ID:"w1:test",KIND:kind,PORT:url.port};
    const bridge = spawn(process.execPath,["chat/herdr/bridge.mjs",kind==="claude"?"--choose-port":url.port],{env,stdio:"inherit"});
    t.after(()=>bridge.kill());
    assert.equal((await next()).agent,kind);
    viewer.send(JSON.stringify({text:"Hello!",page:"stations",selected:"oslo"}));
    const request = (await next()).messages[0];
    assert.equal(request.status,"Sending");
    assert.equal((await next()).messages[0].status,"Waiting for agent");
    assert.equal((await next()).messages[0].status,"Sent");
    const reply = spawn(process.execPath,["chat/client.ts",request.id],{env});
    const answer = next();
    const exit = once(reply,"exit");
    reply.stdin.end("Hello from the pane");
    assert.equal((await exit)[0],0);
    const result = (await answer).messages.at(-1);
    assert.equal(result.replyTo,request.id);
    assert.equal(result.text,"Hello from the pane");
    viewer.send(JSON.stringify({text:"Changed session",page:"stations"}));
    assert.equal((await next()).messages.at(-1).status,"Sending");
    const failed = (await next()).messages.at(-1);
    assert.equal(failed.status,"Failed");
    assert.equal(failed.detail,"guard_session_mismatch");
  });
}

test("Herdr refuses a reserved port, an unrecorded session and a different pane", async t => {
  const dir = await mkdtemp("/tmp/bj-guards-");
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli = dir+"/herdr";
  await writeFile(cli,`#!/usr/bin/python3
import json,os,sys
assert sys.argv[1:]==["agent","get","w1:test"]
print(json.dumps({"result":{"agent":json.loads(os.environ["FIXTURE"])}}))
`,{mode:0o700});
  const {execFile} = await import("node:child_process");
  const {promisify} = await import("node:util");
  async function launch(port:string, agent:object) {
    return promisify(execFile)(process.execPath,["chat/herdr/bridge.mjs",port],{timeout:3000,
      env:{HERDR_ENV:"1",HERDR_BIN_PATH:cli,HERDR_PANE_ID:"w1:test",FIXTURE:JSON.stringify(agent)}});
  }
  await assert.rejects(launch("7410",{}), /Invalid preview port/);
  await assert.rejects(launch("17421",{pane_id:"w1:test"}), /recorded session/);
  await assert.rejects(launch("17421",{pane_id:"w1:other",agent_session:{value:"sample"}}), /recorded session/);
});
