import "./testState.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {WebSocket} from "ws";
import {chromium} from "playwright";
import {Client,StreamableHTTPClientTransport} from "@modelcontextprotocol/client";
import {start} from "../studio/dev.ts";

test("inspect the highlighted error after reload without adding it to prompts or history", {timeout:60000}, async () => {
  const server = await start("example",0);
  const url = server.resolvedUrls!.local[0];
  const client = new Client({name:"selection",version:"1"});
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  const bridge = new WebSocket(url.replace("http:", "ws:")+"__bluejay/bridge");
  try {
    await once(bridge,"open");
    bridge.send(JSON.stringify({name:"Test",session:"original"}));
    await client.connect(new StreamableHTTPClientTransport(new URL("mcp",url)));
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(url);
    await page.locator(".launch").waitFor();
    async function insert(text:string) {
      await page.evaluate(text=>{
        const el = document.createElement("div");
        el.dataset.bj = "save-error";
        el.dataset.source = "Save.vue";
        el.style.cssText = "position:fixed;top:20px;left:20px;z-index:10;background:maroon;color:white;padding:8px";
        el.textContent = text;
        el.innerHTML += '<input value="private-field"><span hidden>hidden text</span>';
        document.body.appendChild(el);
      },text);
    }
    await insert("Not saved. Read only.");
    const target = page.locator('[data-bj="save-error"]');
    await target.click({position:{x:10,y:10},modifiers:["Shift"]});
    await page.locator(".launch").click();
    await page.getByLabel("Message",{exact:true}).fill("What happened?");
    const frame = once(bridge,"message");
    await page.getByRole("button",{name:"Send",exact:true}).click();
    const raw = String((await frame)[0]);
    assert.doesNotMatch(raw,/Read only|private-field|hidden text|base64/);
    const {id,selected} = JSON.parse(raw);
    assert.equal(selected,"save-error");
    await page.reload();
    await page.locator(".chat-box").waitFor();
    await insert("Changed since reload");
    await page.locator('[data-bj="save-error"][data-picked]').waitFor({timeout:3000});
    const live = await client.callTool({name:"inspect_highlight",arguments:{}});
    assert.equal(JSON.parse((live.content as any[])[0].text).text,"Changed since reload");
    await page.keyboard.press("Escape");
    await page.reload();
    await page.locator(".chat-box").waitFor();
    await insert("Different content");
    assert.equal(await target.getAttribute("data-picked"),null);
    assert.equal((await client.callTool({name:"inspect_highlight",arguments:{}})).isError,true);
    const inspect = (detail:string) => client.callTool({name:"inspect_selection",arguments:{messageId:id,detail}});
    const read = await inspect("text");
    assert.equal(read.isError,undefined);
    const value = JSON.parse((read.content as any[])[0].text);
    assert.equal(value.text,"Not saved. Read only.");
    assert.equal(value.source,"Save.vue");
    const image = (await inspect("image")).content as any[];
    assert.equal(image[0].type,"image");
    assert.ok(image[0].data.length>200);
    assert.doesNotMatch(JSON.stringify(await client.callTool({name:"current_channel",arguments:{}})),/Read only|private-field|hidden text|base64/);
    bridge.close();
    await once(bridge,"close");
    assert.equal((await inspect("text")).isError,true);
  } finally {
    bridge.terminate();
    await browser.close();
    await client.close();
    await server.close();
  }
});
