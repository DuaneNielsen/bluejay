import "./testState.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {once} from "node:events";
import {WebSocket} from "ws";
import {Client, StreamableHTTPClientTransport} from "@modelcontextprotocol/client";
import {start} from "../studio/dev.ts";
import {chromium} from "playwright";
import {quoteReply,readQuote} from "../shared/reply.ts";

test("hot-reloaded viewers preserve reply context on a text-only connection", () => {
  const context = {walkthrough:{title:"Photo",step:4,total:4,page:"load-1",target:"document",
    caption:"The HTML arrived at +428 ms."},targetLabel:"GET /checkout"};
  const text = "Test it.\n\nThen compare.";
  assert.deepEqual(readQuote(quoteReply(context,text)),{context,text});
  assert.equal(readQuote(text),undefined);
});

test("chat forwards follow-ups immediately and accepts MCP replies out of order", {timeout:60000}, async t => {
  const server = await start("example", 0);
  t.after(() => server.close());
  const url = server.resolvedUrls!.local[0];
  const client = new Client({name:"chat-test", version:"1"});
  await client.connect(new StreamableHTTPClientTransport(new URL("mcp",url)));
  t.after(() => client.close());
  const call = async (name:string, args={}) => {
    const result = await client.callTool({name, arguments:args});
    const text = (result.content as {text:string}[])[0].text;
    if (result.isError) throw new Error(text);
    return JSON.parse(text);
  };
  assert.equal((await call("current_channel")).connected, false);
  const bridge = new WebSocket(url.replace("http:", "ws:")+"__bluejay/bridge");
  await once(bridge,"open");
  t.after(() => {bridge.terminate()});
  const prompts: any[] = [];
  bridge.on("message", raw => prompts.push(JSON.parse(raw.toString())));
  bridge.send(JSON.stringify({pane:"w1:test", session:"fixture", name:"Test agent"}));
  const browser = await chromium.launch({executablePath: process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(url);
  await page.getByRole("button",{name:"Chat",exact:true}).click();
  const box = page.locator(".chat-box");
  assert.equal((await box.boundingBox())?.width, 570);
  async function resize(dx:number,dy:number) {
    const handle = page.getByRole("button",{name:"Resize chat"});
    await handle.waitFor();
    const before = (await box.boundingBox())!;
    const grip = (await handle.boundingBox())!;
    await page.mouse.move(grip.x+10,grip.y+10);
    await page.mouse.down();
    await page.mouse.move(grip.x+10+dx,grip.y+10+dy,{steps:5});
    await page.mouse.up();
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(()=>done()))));
    const after = (await box.boundingBox())!;
    assert.equal(after.width,before.width-dx);
    assert.equal(after.height,before.height-dy);
    assert.equal(after.x+after.width,before.x+before.width);
    assert.equal(after.y+after.height,before.y+before.height);
    await handle.dblclick();
    assert.equal((await box.boundingBox())!.width,before.width);
  }
  await resize(-90,-55);
  await page.setViewportSize({width:390, height:800});
  const mobile = await box.boundingBox();
  assert.equal(mobile?.width, 358);
  assert.equal(mobile?.x, 16);
  const input = page.getByRole("textbox",{name:"Message"});
  await input.fill("Draft");
  await page.getByRole("button",{name:"Minimize chat"}).click();
  await page.getByRole("button",{name:"Chat",exact:true}).click();
  assert.equal(await input.inputValue(), "Draft");
  const {browsers} = await call("describe_navigation");
  await call("present_guide",{browserId:browsers[0],guide:{
    mode:"tour",title:"Look here",steps:[{page:"overview",selected:"snapshot",label:"See this?"}],
  }});
  await page.locator(".callout").getByRole("textbox",{name:"Message"}).waitFor();
  assert.equal(await page.locator(".chat-box").count(),1);
  await page.getByText("See this?").waitFor();
  await resize(30,-20);
  assert.equal(await input.inputValue(),"Draft");
  await input.fill("First question");
  await input.press("Enter");
  await page.getByText("First question",{exact:true}).waitFor();
  await input.fill("Next question");
  await page.getByRole("button",{name:"Open conversation"}).click();
  await page.getByRole("button",{name:"Continue tour"}).click();
  assert.equal(await input.inputValue(),"Next question");
  await input.press("Enter");
  await page.getByText("Next question",{exact:true}).waitFor();
  assert.equal(prompts.length,2);
  assert.equal(prompts[0].channel,"relay");
  assert.equal(prompts[0].selected,"snapshot");
  assert.deepEqual(prompts[0].context.walkthrough,{
    title:"Look here", step:1, total:1, page:"overview", target:"snapshot", caption:"See this?",
  });
  const channel = await call("current_channel");
  assert.equal(channel.messages.length,2);
  assert.deepEqual(channel.pending,prompts.map(p => p.id));
  await assert.rejects(call("post_chat",{replyTo:"wrong",text:"oops"}));
  await call("post_chat",{replyTo:prompts[1].id,text:"Hello from MCP"});
  await page.getByText("Hello from MCP",{exact:true}).waitFor();
  assert.equal(prompts[1].text,"Next question");
  const after = await call("current_channel");
  assert.deepEqual(after.pending,[prompts[0].id]);
  assert.equal(after.messages.at(-1).replyTo,prompts[1].id);
  await assert.rejects(call("post_chat",{replyTo:prompts[1].id,text:"duplicate"}));
  await page.locator(".compact").getByText("Hello from MCP",{exact:true}).waitFor();
  await page.getByText("See this?").waitFor();
  assert.equal(await page.locator("[data-picked]").getAttribute("data-bj"),"snapshot");
  await input.fill("Another draft");
  await page.getByRole("button",{name:"Finish"}).click();
  assert.equal(await input.inputValue(),"Another draft");
  assert.equal(await box.getByText("First question",{exact:true}).count(),1);
  await box.locator("blockquote").getByText("See this?",{exact:true}).first().waitFor();
  const tour = {title:"Mystery",steps:[
    {page:"stations",selected:"oslo",label:"Start in Oslo"},
    {page:"stations",selected:"london",label:"Compare London"},
  ]};
  const invitation = "Join the investigation.\n\n```bluejay-tour\n"+JSON.stringify(tour)+"\n```";
  await call("post_chat",{replyTo:prompts[0].id,text:invitation});
  const message = page.locator(".message.agent").filter({hasText:"Join the investigation."});
  const startTour = message.getByRole("button",{name:"Start walkthrough"});
  await startTour.waitFor();
  assert.doesNotMatch(await message.innerText(),/bluejay-tour|Start in Oslo/);
  assert.equal(await page.locator(".chat-box > button.start").count(),0);
  assert.equal(await message.getByRole("button").count(),1);
  assert.equal(new URL(page.url()).hash, "#overview");
  await startTour.click();
  await page.getByText("Start in Oslo").waitFor();
  await page.locator('[data-bj="oslo"][data-picked]').waitFor();
  await input.fill("This station");
  await input.press("Enter");
  await page.getByText("This station",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Next"}).click();
  await page.getByText("Compare London").waitFor();
  await input.fill("And this one");
  await input.press("Enter");
  await page.getByText("And this one",{exact:true}).waitFor();
  await input.fill("Another draft");
  await page.getByRole("button",{name:"Finish"}).click();
  assert.equal(await input.inputValue(),"Another draft");
  await startTour.click();
  await page.getByText("Start in Oslo").waitFor();
  await call("post_chat",{replyTo:prompts[2].id,text:"About Oslo"});
  await page.getByText("About Oslo").waitFor();
  assert.deepEqual(prompts[3].context.walkthrough,{
    title:"Mystery",step:2,total:2,page:"stations",target:"london",caption:"Compare London",
    invitationId:(await call("current_channel")).messages[3].id,
  });
  assert.equal(prompts[3].selected,"london");
  await page.getByRole("button",{name:"Open conversation"}).click();
  await page.getByRole("button",{name:"Minimize chat"}).click();
  await page.getByText("London",{exact:true}).click({modifiers:["Shift"]});
  await page.getByRole("button",{name:/Chat.*paused/i}).click();
  await input.fill("Compare this to the other station");
  await input.press("Enter");
  await page.getByText("Compare this to the other station",{exact:true}).waitFor();
  const latest = (await call("current_channel")).messages.at(-1);
  assert.equal(latest.selected,"london");
  assert.equal(latest.context.walkthrough.target,"oslo");
  assert.equal(latest.context.message.quote,"About Oslo");
  bridge.close();
  await page.getByText(/Disconnected/).first().waitFor();
  assert.equal(await input.isDisabled(),true);

  // A provider outside Herdr registers without a pane and answers via HTTP.
  const adapter = new WebSocket(url.replace("http:", "ws:")+"__bluejay/bridge");
  t.after(()=>adapter.terminate());
  await once(adapter,"open");
  adapter.send(JSON.stringify({session:"other",name:"Research assistant"}));
  await page.getByText("Research assistant",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Minimize chat"}).click();
  await page.getByText("32 ms",{exact:true}).click({modifiers:["Shift"]});
  await page.getByRole("button",{name:/Chat.*paused/i}).click();
  const delivery = once(adapter,"message");
  await input.fill("Explain this chart");
  await input.press("Enter");
  const [wire] = await delivery;
  const prompt = JSON.parse(wire.toString());
  assert.equal(prompt.text,"Explain this chart");
  assert.equal(prompt.context.walkthrough,undefined);
  assert.match(prompt.selected,/^london--part-/);
  assert.equal(prompt.context.targetLabel,"London · Latency · 32 ms");
  const response = await fetch(url+"__bluejay/reply",{
    method:"POST",headers:{"content-type":"application/json","x-bluejay-hook":"1"},
    body:JSON.stringify({session:"other",replyTo:prompt.id,text:"The chart shows latency."}),
  });
  assert.equal(response.status,200);
  await page.getByText("The chart shows latency.",{exact:true}).waitFor();
});

test("Studio restores an open dictation draft through reload and a server restart", {timeout:45000}, async t=>{
  let server = await start("example",0);
  t.after(()=>server.close());
  const url = server.resolvedUrls!.local[0];
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5500);
  const questions:string[] = [];
  async function register(session:string) {
    const bridge = new WebSocket(url.replace("http:", "ws:")+"__bluejay/bridge");
    t.after(()=>bridge.terminate());
    await once(bridge,"open");
    bridge.on("message",raw=>questions.push(JSON.parse(raw.toString()).text));
    bridge.send(JSON.stringify({session,name:"Studio agent"}));
    return bridge;
  }
  const bridge = await register("original");
  await page.goto(url);
  const launch = page.getByRole("button",{name:"Chat",exact:true});
  await launch.click();
  const input = page.getByRole("textbox",{name:"Message"});
  await page.getByText("Studio agent",{exact:true}).waitFor();
  await input.fill("Before reload");
  await input.press("Enter");
  await page.getByText("Before reload",{exact:true}).waitFor();
  assert.equal(await input.inputValue(),"");
  await input.fill("Please change the chart");
  await input.press("ArrowLeft");
  await page.reload();
  await page.getByText("Studio agent",{exact:true}).waitFor();
  assert.equal(await input.inputValue(),"Please change the chart");
  assert.deepEqual(await input.evaluate((e:HTMLTextAreaElement)=>[e===document.activeElement,e.selectionStart]),[true,22]);
  await page.keyboard.insertText("s");
  assert.equal(await input.inputValue(),"Please change the charst");
  // Navigate away before closing the Vite server, to control reconnect timing.
  await page.goto("about:blank");
  bridge.terminate();
  await server.close();
  server = await start("example",Number(new URL(url).port));
  await register("original");
  await page.goto(url);
  await page.getByText("Studio agent",{exact:true}).waitFor();
  await page.getByText("Before reload",{exact:true}).waitFor();
  assert.equal(await input.inputValue(),"Please change the charst");
  assert.deepEqual(questions,["Before reload"]);
  await page.getByRole("button",{name:"Minimize chat"}).click();
  await page.reload();
  await launch.waitFor();
  await launch.click();
  assert.equal(await input.inputValue(),"Please change the charst");
});

test("Studio recovers a private disk snapshot, never replays, and accepts one late answer", {timeout:60000}, async t=>{
  let server = await start("example",0);
  t.after(()=>server.close());
  const url = server.resolvedUrls!.local[0];
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(()=>browser.close());
  const requests:any[] = [];
  async function register(session:string) {
    const bridge = new WebSocket(url.replace("http:", "ws:")+"__bluejay/bridge");
    t.after(()=>bridge.terminate());
    await once(bridge,"open");
    bridge.on("message",raw=>requests.push(JSON.parse(raw.toString())));
    bridge.send(JSON.stringify({session,name:session}));
    return bridge;
  }
  async function reply(replyTo:string,text:string,session="Owner") {
    const response = await fetch(url+"__bluejay/reply",{
      method:"POST",headers:{"content-type":"application/json","x-bluejay-hook":"1"},
      body:JSON.stringify({session,replyTo,text}),
    });
    return response.status;
  }
  async function open() {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(url);
    await page.getByRole("button",{name:"Chat",exact:true}).click();
    await page.getByText("Owner",{exact:true}).waitFor();
    return page;
  }
  let bridge = await register("Owner");
  let page = await open();
  const send = async (text:string)=>{
    const input = page.getByRole("textbox",{name:"Message"});
    await input.fill(text);
    const wire = once(bridge,"message");
    await input.press("Enter");
    await wire;
  };
  await send("One");
  assert.equal(await reply(requests[0].id,"Confirmed"),200);
  await send("Two");
  bridge.send(JSON.stringify({id:requests[1].id,status:"Failed",delivery:"unsent",detail:"Refused"}));
  await page.getByText("Not sent").waitFor();
  await send("Three");
  bridge.terminate();
  await page.getByText(/Delivery unknown/).waitFor();
  bridge = await register("Owner");
  await page.getByText("Owner",{exact:true}).waitFor();
  await page.locator(".message.agent").getByText("Confirmed",{exact:true}).waitFor();
  await send("Four");
  await page.close();
  bridge.terminate();
  await server.close();
  server = await start("example",Number(new URL(url).port));
  bridge = await register("Owner");
  page = await open(); // Fresh browser context. No tab storage survives.
  await page.locator(".message.agent").getByText("Confirmed",{exact:true}).waitFor();
  assert.equal(await page.getByText(/Delivery unknown/).count(),2);
  assert.equal(await page.getByText("Not sent").count(),1);
  assert.equal(requests.length,4);
  const wire = once(bridge,"message");
  await page.locator(".message.you").filter({hasText:"Three"}).getByRole("button",{name:"Resend"}).click();
  await wire;
  assert.equal(requests[4].text,"Three");
  assert.notEqual(requests[4].id,requests[2].id);
  assert.notEqual(requests[4].clientId,requests[2].clientId);
  assert.equal(await reply(requests[2].id,"Late"),200);
  assert.equal(await reply(requests[2].id,"Duplicate"),409);
  assert.equal(await reply(requests[1].id,"Unsent"),409);
  assert.equal(await reply(requests[4].id,"Fresh"),200);
  await page.getByText("Fresh",{exact:true}).waitFor();
  assert.equal(await page.getByText("Late",{exact:true}).count(),1);
  assert.equal(requests.length,5);
  const input = page.getByRole("textbox",{name:"Message"});
  await input.fill("Private draft");
  bridge.terminate();
  await page.getByText("Disconnected",{exact:true}).waitFor();
  bridge = await register("Replacement");
  await page.getByText("Replacement",{exact:true}).waitFor();
  assert.equal(await input.inputValue(),"");
  assert.equal(await page.locator(".message.you").count(),0);
  assert.equal(await reply(requests[3].id,"Wrong owner","Replacement"),409);
  // Simulate a socket dropping after the browser accepted the send but
  // before the server could record it. A reconnect must not replay it.
  await page.evaluate(()=>{
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function(data) {
      if (this.url.endsWith("/__bluejay/chat")) {
        WebSocket.prototype.send = send;
        this.close();
      } else Reflect.apply(send,this,[data]);
    };
  });
  await input.fill("Lost receipt");
  await input.press("Enter");
  await page.getByText(/Delivery unknown/).waitFor();
  await page.getByText("Replacement",{exact:true}).waitFor();
  await page.reload();
  await page.getByText("Lost receipt",{exact:true}).waitFor();
  assert.equal(requests.length,5);
  const retry = once(bridge,"message");
  await page.getByRole("button",{name:"Resend"}).click();
  await retry;
  assert.equal(requests.length,6);
  assert.equal(requests[5].text,"Lost receipt");
});

test("an interrupted browser send survives reload without replay and a late receipt reconciles it",async ()=>{
  const {chatMemory} = await import("../shared/chatMemory.ts");
  const data = new Map<string,string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis,"sessionStorage");
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{
    getItem:(key:string)=>data.get(key),setItem:(key:string,value:string)=>data.set(key,value),
  }});
  try {
    const draft = chatMemory(true);
    draft.merge({conversation:"owner",messages:[]});
    const request = {clientId:"local",page:"chart",text:"Interrupted"};
    draft.record(request,true);
    const restored = chatMemory(true);
    const snapshot = {conversation:"owner",messages:[] as any[]};
    restored.merge(snapshot);
    assert.equal(snapshot.messages[0].text,request.text);
    assert.equal(snapshot.messages[0].delivery,"unknown");
    const echo = {conversation:"owner",messages:[{...request,id:"server",status:"Answered"}]};
    restored.merge(echo);
    assert.equal(echo.messages.length,1);
    assert.equal(restored.draft.outbox?.length,0);
    restored.record(request,true);
    restored.reject(request.clientId);
    assert.equal(restored.draft.outbox?.[0].delivery,"unsent");
    assert.equal(chatMemory(false).draft.outbox,undefined);
    restored.merge({conversation:"other",messages:[]});
    assert.equal(restored.draft.outbox?.length,0);
  } finally {
    if (previous) Object.defineProperty(globalThis,"sessionStorage",previous);
    else Reflect.deleteProperty(globalThis,"sessionStorage");
  }
});

test("developer sockets never receive a previous account's questions or replies", {timeout:20000}, async t=>{
  const account = new AbortController();
  const server = await start("example",0,undefined,{
    fetch:()=>new Response(),
    access:request=>({mode:"developer",signal:request.headers.cookie==="account=first" ? account.signal : new AbortController().signal}),
  });
  t.after(()=>server.close());
  const url = server.resolvedUrls!.local[0];
  const ws = url.replace("http:","ws:");
  const bridge = new WebSocket(ws+"__bluejay/bridge");
  t.after(()=>bridge.terminate());
  await once(bridge,"open");
  bridge.send(JSON.stringify({session:"site",name:"Agent"}));
  const next = async (socket:WebSocket)=>JSON.parse(String((await once(socket,"message"))[0]));
  async function connect(name:string) {
    const socket = new WebSocket(ws+"api/chat",{origin:new URL(url).origin,headers:{cookie:"account="+name}});
    t.after(()=>socket.terminate());
    let state = await next(socket);
    if (!state.connected) state = await next(socket);
    assert.deepEqual(state.messages,[]);
    assert.deepEqual(state.pending,[]);
    return socket;
  }
  const first = await connect("first");
  const wire = next(bridge);
  first.send(JSON.stringify({page:"home",text:"Private"}));
  const request = await wire;
  const second = await connect("second");
  account.abort();
  const snapshot = next(second);
  const result = await fetch(url+"__bluejay/reply",{
    method:"POST",headers:{"content-type":"application/json","x-bluejay-hook":"1"},
    body:JSON.stringify({session:"site",replyTo:request.id,text:"Private reply"}),
  });
  assert.equal(result.status,200);
  assert.deepEqual((await snapshot).messages,[]);
  const {readdir} = await import("node:fs/promises");
  assert.deepEqual(await readdir(process.env.XDG_STATE_HOME!),[]);
});

test("Studio files are private and scoped to project, channel, port and session",async ()=>{
  const {studioHistory} = await import("./history.ts");
  const {stat,readdir} = await import("node:fs/promises");
  const history = studioHistory("/sample","relay",17421);
  const question = {from:"you" as const,id:crypto.randomUUID(),text:"Interrupted",status:"Sending" as const};
  history.save("original",[question]);
  const dir = process.env.XDG_STATE_HOME+"/bluejay/chat";
  const files = await readdir(dir);
  assert.equal(files.length,1);
  assert.equal((await stat(dir+"/"+files[0])).mode & 0o777,0o600);
  assert.equal((await stat(dir)).mode & 0o777,0o700);
  assert.equal(history.load("original")[0].delivery,"unknown");
  assert.deepEqual(history.load("replacement"),[]);
  assert.deepEqual(studioHistory("/copy","relay",17421).load("original"),[]);
  assert.deepEqual(studioHistory("/sample","other",17421).load("original"),[]);
  assert.deepEqual(studioHistory("/sample","relay",17422).load("original"),[]);
});
