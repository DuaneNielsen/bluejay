import {test} from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {preview} from "./start.ts";

test("browse Fieldnotes without installing, follow species through login and share logout", {timeout:45000}, async t => {
  const server = await preview(0);
  t.after(() => server.close());
  const url = server.resolvedUrls!.local[0];
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(() => browser.close());
  const context = await browser.newContext({viewport:{width:375,height:812}});
  context.setDefaultTimeout(10000);
  const site = await context.newPage();
  await site.goto(url);
  const apps = site.getByRole("button",{name:"Apps",exact:true});
  const guide = site.getByRole("link",{name:"Browse field guide →"});
  await guide.waitFor();
  assert.ok(await site.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await guide.click();
  await site.getByRole("heading",{name:"Field guide",exact:true}).waitFor();
  assert.equal(site.url(),url+"apps/field-guide/");
  await site.goBack();
  await apps.click();
  assert.equal(await site.locator('[data-bj="apps"]').count(),0);
  assert.equal(await site.locator("link[rel=manifest]").count(),0);
  await site.locator('[data-bj="launch-guide"]').click();
  await site.getByRole("heading",{name:"Field guide",exact:true}).waitFor();
  assert.equal(await site.locator(".guide article").count(),3);
  assert.ok(await site.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const sightings = await context.newPage();
  await sightings.goto(new URL((await site.getByLabel("View sightings for Common murre").getAttribute("href"))!,url).href);
  for (const [page,path,name] of [[site,"field-guide","Field Guide"],[sightings,"sightings","Bird Sightings"]] as const) {
    const scope = "/apps/"+path+"/";
    const trigger = page.getByRole("button",{name:"Apps",exact:true});
    await trigger.click();
    const list = page.getByRole("region",{name:"Your apps"});
    await list.waitFor();
    assert.equal(await list.locator("a").count(),2);
    const targets = await list.locator("install").evaluateAll(elements => elements.map(el=>el.getAttribute("manifest")));
    assert.deepEqual(targets,["field-guide","sightings"].map(entry=>url+"apps/"+entry+"/manifest.webmanifest"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await trigger.press("Escape");
    await list.waitFor({state:"hidden"});
    const manifest = await page.locator("link[rel=manifest]").getAttribute("href");
    const data = await (await context.request.get(new URL(manifest!,url).href)).json();
    assert.deepEqual([data.id,data.scope,data.start_url,data.name,data.display],[scope,scope,scope,name,"standalone"]);
  }
  await sightings.getByText("Sign in to view records").click();
  await sightings.getByRole("button",{name:"Reader"}).click();
  await sightings.getByRole("button",{name:"Sign in",exact:true}).click();
  await sightings.getByText("Common murre",{exact:true}).waitFor();
  assert.equal(await sightings.locator(".row").count(),1);
  await site.locator("summary").click();
  await site.getByRole("button",{name:"Sign out"}).click();
  await sightings.getByText("Sign in to view records").waitFor();
  assert.equal(await sightings.locator(".row").count(),0);
  await site.locator('[data-bj="site-title"]').click();
  await site.getByRole("heading",{name:"Oregon coast"}).waitFor();
  assert.equal(site.url(),url);
  await apps.click();
  await site.locator('[data-bj="launch-sightings"]').click();
  await site.getByText("Sign in to view records").waitFor();
  assert.equal(site.url(),url+"apps/sightings/");
});


test("Apps opens the other view when installation APIs are unavailable", {timeout:30000}, async t => {
  const server = await preview(0);
  t.after(() => server.close());
  const url = server.resolvedUrls!.local[0];
  const browser = await chromium.launch({executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Reflect.deleteProperty(window,"HTMLInstallElement");
    Reflect.deleteProperty(Navigator.prototype,"install");
  });
  await page.goto(url);
  await page.getByRole("button",{name:"Apps",exact:true}).click();
  const list = page.getByRole("region",{name:"Your apps"});
  const fallback = list.getByLabel("Open Bird Sightings in browser to install");
  assert.equal(await fallback.getAttribute("target"),"_blank");
  assert.equal(await fallback.getAttribute("href"),"/apps/sightings/");
  await list.locator('[data-bj="launch-guide"]').click();
  await page.getByRole("heading",{name:"Field guide",exact:true}).waitFor();
  assert.equal(page.url(),url+"apps/field-guide/");
});
