import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "./start.ts";
import { demoFunnel } from "./funnel.ts";

test("demo cohorts count ordered steps once per visitor and restart empty", () => {
  const report = demoFunnel();
  const visitor = crypto.randomUUID();
  const first = {visitor,variant:"A"} as const;
  assert.equal(report.advance({...first,stage:"interaction"},false),undefined);
  report.advance({...first,stage:"visit"},false);
  report.advance({...first,stage:"visit"},false);
  report.advance({...first,variant:"B",stage:"interaction"},false);
  report.advance({...first,stage:"interaction"},false);
  report.advance({...first,stage:"signup"},false);
  report.advance({...first,stage:"connection"},true);
  report.advance({...first,visitor:crypto.randomUUID(),stage:"visit"},false);
  const [a,b] = report.report();
  assert.deepEqual(a.steps.map(row=>row.count),[2,1,0,0,0]);
  assert.deepEqual(a.steps.map(row=>row.percent),[100,50,0,0,0]);
  assert.ok(b.steps.every(row=>row.count===0 && row.percent===null));
  assert.deepEqual(demoFunnel().report()[0].steps,b.steps);
});

test("guest visits persist across reloads, previews are excluded and setup counts only successful sample reads",
  {timeout:90000},async t=>{
  const server = await preview(0);
  t.after(()=>server.close());
  const url = server.resolvedUrls!.local[0];
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(()=>browser.close());
  const developer = await browser.newPage({viewport:{width:375,height:812}});
  developer.setDefaultTimeout(12000);
  const report = async ()=>(await (await developer.request.get(url+"api/demo-funnel")).json())
    .map((cohort:{steps:{count:number}[]})=>cohort.steps.map(step=>step.count));
  await developer.goto(url+"#login");
  await developer.getByRole("button",{name:"Developer"}).click();
  await developer.getByRole("button",{name:"Sign in",exact:true}).click();
  await developer.locator("summary").click();
  await developer.getByText("Your profile",{exact:true}).click();
  await developer.getByRole("link",{name:"Landing results"}).click();
  await developer.locator("table").waitFor();
  for (const variant of ["A","B"]) {
    const opening = developer.context().waitForEvent("page");
    await developer.locator('[data-bj="preview-'+variant+'"]').click();
    const page = await opening;
    await page.locator('[data-variant="'+variant+'"]').waitFor();
    await page.locator('[data-bj="answer-common-murre"]').click();
    await page.locator('[data-bj="preview-setup"]').click();
    await page.locator('[data-bj="simulate-mcp"]').waitFor();
    await page.close();
  }
  assert.deepEqual(await report(),[[0,0,0,0,0],[0,0,0,0,0]]);

  const guest = await browser.newPage({viewport:{width:375,height:812}});
  guest.setDefaultTimeout(12000);
  await guest.goto(url+"apps/field-guide/");
  await guest.locator(".guide").waitFor();
  assert.deepEqual(await report(),[[0,0,0,0,0],[0,0,0,0,0]]);
  await guest.goto(url);
  const variant = await guest.locator("[data-variant]").getAttribute("data-variant");
  assert.ok(variant==="A" || variant==="B");
  const other = variant==="A" ? "B" : "A";
  await guest.goto(url+"?landing="+other);
  await guest.locator('[data-variant="'+other+'"]').waitFor();
  await guest.goto(url);
  await guest.reload();
  assert.equal(await guest.locator("[data-variant]").getAttribute("data-variant"),variant);
  await guest.locator('[data-bj="answer-tufted-puffin"]').click();
  await guest.locator('[data-bj="answer-common-murre"]').click();
  await guest.getByRole("link",{name:/Browse as guest/}).click();
  await guest.locator(".guide").waitFor();
  assert.equal((await guest.request.get(url+"api/session")).status(),401);
  assert.equal((await guest.request.get(url+"api/demo-funnel")).status(),401);
  const expected = [[0,0,0,0,0],[0,0,0,0,0]];
  expected[variant==="A"?0:1] = [1,1,0,0,0];
  assert.deepEqual(await report(),expected);

  for (const [index,mode] of ["plugin","mcp"].entries()) {
    const page = await browser.newPage({viewport:{width:375,height:812}});
    page.setDefaultTimeout(12000);
    // Exercise both live cohorts deterministically, without using preview overrides.
    await page.addInitScript(first=>{
      localStorage.setItem("bluejay:landing:oregon-v1",first+"0000000-0000-4000-8000-000000000000");
    },index ? "f" : "0");
    await page.goto(url);
    assert.equal(await page.locator("[data-variant]").getAttribute("data-variant"),index ? "B" : "A");
    await page.locator('[data-bj="answer-brown-pelican"]').click();
    await page.locator('[data-bj="join-survey"]').click();
    await page.getByRole("button",{name:"Continue with Google"}).click();
    const setup = page.waitForResponse(res=>res.url().endsWith("/demo-funnel") && res.request().postDataJSON().stage==="setup");
    await page.locator('[data-bj="simulate-'+mode+'"]').click();
    await setup;
    assert.equal((await page.request.get(url+"api/demo-funnel")).status(),403);
    await page.route("**/api/sightings",route=>route.fulfill({status:503,json:{error:"Offline"}}),{times:1});
    const check = page.locator('[data-bj="test-connection"]');
    await check.click();
    await page.getByRole("alert").waitFor();
    for (let i=0;i<4;i++) expected[index][i]++;
    assert.deepEqual(await report(),expected);
    const recorded = page.waitForResponse(res=>res.url().endsWith("/demo-funnel") && res.request().postDataJSON().stage==="connection");
    await check.click();
    await page.getByText(/Demo connected · 67 birds/).waitFor();
    await recorded;
    expected[index][4]++;
    await page.reload();
    await page.locator('[data-bj="simulate-mcp"]').waitFor();
    assert.deepEqual(await report(),expected);
  }
  await developer.getByRole("button",{name:"Refresh counts"}).click();
  await developer.locator('[data-bj="results-connection"]').getByText("50%",{exact:false}).waitFor();
  assert.ok(await developer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
});
