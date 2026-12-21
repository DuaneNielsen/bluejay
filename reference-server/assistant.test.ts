import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {json} from "node:stream/consumers";
import {localAssistant} from "../framework/assistant.ts";
import {readInvitation} from "../shared/invitation.ts";

test("read-only model receives question context and can point only at registered targets", async t => {
  let target = "home/records";
  let body:any;
  const server = createServer(async (req,res) => {
    body = await json(req);
    const content = JSON.stringify({message:"Look here",steps:[{target,caption:"View sightings"}]});
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>{server.close();});
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const explain = localAssistant({model:"test",port:address.port,targets:{"home/records":"View records"},facts:"Sample"});
  const question = {text:"Show me",page:"home",selected:"records"};
  const result = readInvitation(await explain(question));
  assert.equal(result?.invitation.steps[0].selected,"records");
  assert.deepEqual(JSON.parse(body.messages[1].content),question);
  assert.equal(body.tools,undefined);
  target = "other/unknown";
  await assert.rejects(explain(question),/Unknown walkthrough target/);
});
