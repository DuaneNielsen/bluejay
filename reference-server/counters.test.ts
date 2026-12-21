import {test} from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {preview} from "./start.ts";

test("Studio previews and picks survey details independently, including after reload", {timeout:30000}, async t => {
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
    const keys = new Set();
    for (const selector of ["strong","small","svg",".reading"]) {
      const part = card.locator(selector);
      await page.keyboard.down("Shift");
      await part.hover();
      assert.equal(await part.getAttribute("data-bj-preview"),"");
      await part.click();
      await page.keyboard.up("Shift");
      assert.equal(await part.getAttribute("data-picked"),"");
      const key = await selected.getAttribute("data-bj",{timeout:2000});
      assert.ok(key?.startsWith(id+"--part-"));
      keys.add(key);
      if (!index && selector === "strong") {
        await page.reload();
        await selected.waitFor({timeout:5000});
        assert.equal(await part.getAttribute("data-bj"),key);
        const info = await page.evaluate(()=>window.bluejayNavigation!.describe()) as {label:string;source:string};
        assert.equal(info.label,"Birds counted · Count · 67");
        assert.equal(info.source,"reference/Survey.vue");
      }
    }
    assert.equal(keys.size,4);
    await card.click({position:{x:6,y:6},modifiers:["Shift"]});
    assert.equal(await selected.getAttribute("data-bj"),id);
    assert.equal(await page.locator("[data-bj-auto]").count(),0);
  }
  await page.keyboard.press("Escape");
  assert.equal(await selected.count(),0);
  // Newly rendered, unannotated descendants in a clickable widget.
  await cards.first().evaluate(card=>card.insertAdjacentHTML("beforeend",
    '<button onclick="this.dataset.clicked=1"><span><em><b>New</b></em></span></button>'));
  const nested = cards.first().locator("button b");
  await nested.click({modifiers:["Shift"]});
  assert.equal(await nested.getAttribute("data-picked"),"");
  assert.equal(await cards.first().locator("button").getAttribute("data-clicked"),null);
  await nested.click();
  assert.equal(await cards.first().locator("button").getAttribute("data-clicked"),"1");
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
