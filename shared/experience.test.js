import {test} from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {readFileSync} from "node:fs";

test("metrics require local opt-in and omit page and error content",async t=>{
  const browser=await chromium.launch({executablePath:process.env.BLUEJAY_CHROME || "/usr/bin/google-chrome"});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const script=readFileSync(new URL("experience.js",import.meta.url),"utf8");
  for (const path of ["","https://external.invalid/v1/traces","//outside/v1/traces","/otlp/v1/traces"]) {
    await page.setContent('<meta name="bluejay-metrics" content="'+path+'">');
    const calls=await page.evaluate(async source=>{
      const requests=[];
      window.fetch=async (url,opts)=>requests.push({url,opts});
      const module=await import(URL.createObjectURL(new Blob([source],{type:"text/javascript"})));
      const client=module.experience("fieldnotes-web");
      window.dispatchEvent(new ErrorEvent("error",{message:"private key",filename:"private URL"}));
      window.dispatchEvent(new Event("pagehide"));
      client.stop();
      return requests;
    },script);
    if(path!=="/otlp/v1/traces") { assert.deepEqual(calls,[]); continue; }
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,path);
    assert.equal(calls[0].opts.credentials,"omit");
    assert.equal(calls[0].opts.referrerPolicy,"no-referrer");
    assert.match(calls[0].opts.body,/bluejay.script_error/);
    assert.doesNotMatch(calls[0].opts.body,/private/);
  }
});
