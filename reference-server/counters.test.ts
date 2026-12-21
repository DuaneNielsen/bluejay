import {test} from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {preview} from "./start.ts";

test("Studio points at a single survey counter from its value, label or padding", {timeout:30000}, async t => {
  const server = await preview(0,false,true);
  t.after(() => server.close());
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls!.local[0]);
  await page.getByRole("button",{name:"Developer chat"}).waitFor();
  const selected = page.locator("[data-picked]");
  const cards = page.locator(".stats > div");
  for (const [index, id] of ["birds-counted","species","survey-sites"].entries()) {
    const card = cards.nth(index);
    for (const selector of ["strong","small",null]) {
      await page.keyboard.press("Escape");
      if (selector) await card.locator(selector).click({modifiers:["Shift"]});
      else await card.click({position:{x:10,y:10},modifiers:["Shift"]});
      assert.equal(await selected.getAttribute("data-bj",{timeout:2000}),id);
    }
  }
});

test("signed-in survey filters update totals and follow View sightings", {timeout:30000}, async t => {
  const server = await preview(0,false,true);
  t.after(() => server.close());
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(6000);
  const calls:string[] = [];
  page.on("request",req=>{ if (req.url().endsWith("/api/sightings")) calls.push(req.url()); });
  await page.goto(server.resolvedUrls!.local[0]);
  await page.getByText("Sign in to filter by species and site").click();
  assert.equal(calls.length,0);
  await page.getByRole("button",{name:"Reader"}).click();
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  const totals = () => page.locator(".stats strong").allTextContents();
  const species = page.getByRole("combobox",{name:"Filter by species"});
  const site = page.getByRole("combobox",{name:"Filter by site"});
  await species.click({modifiers:["Shift"]});
  assert.equal(await page.locator("[data-picked]").getAttribute("data-bj"),"filter-species");
  await species.selectOption("Common murre");
  assert.deepEqual(await totals(),["42","1","1"]);
  await site.selectOption("Cape Lookout");
  assert.deepEqual(await totals(),["0","0","0"]);
  assert.ok(await page.getByText("No sightings match these filters.").isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await species.selectOption("");
  assert.deepEqual(await totals(),["18","1","1"]);
  await page.getByText("View sightings →").click();
  await page.getByText("Brown pelican",{exact:true}).waitFor();
  assert.equal(await page.locator(".row").count(),1);
  await page.getByText("← Oregon coast").click();
  await page.getByRole("button",{name:"Reset",exact:true}).click();
  assert.deepEqual(await totals(),["67","3","3"]);
});
