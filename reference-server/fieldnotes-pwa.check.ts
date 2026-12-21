// testq xvfb-run -a node --test reference-server/fieldnotes-pwa.check.ts
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {chromium} from "playwright";
import {preview} from "./start.ts";

test("both Fieldnotes apps install independently and reopen standalone", {timeout:90000}, async t => {
  const server = await preview(0);
  t.after(() => server.close());
  const root = server.resolvedUrls!.local[0];
  const apps = ["field-guide","sightings"].map(app => root+"apps/"+app+"/");
  for (const order of [apps, apps.toReversed()]) {
    const home = await mkdtemp(join(tmpdir(),"fieldnotes-pwa-"));
    const start = () => chromium.launchPersistentContext(join(home,"profile"),{
      headless:false, viewport:null,
      executablePath:process.env.BLUEJAY_CHROME ?? "/usr/bin/google-chrome",
      env:{...process.env, HOME:home, XDG_CONFIG_HOME:join(home,"config"), XDG_DATA_HOME:join(home,"data"), XDG_CACHE_HOME:join(home,"cache")},
    });
    let context = await start();
    try {
      const tab = context.pages()[0];
      const installer = await context.newCDPSession(tab);
      for (const manifestId of order) {
        await tab.goto(manifestId);
        const {data} = await installer.send("Page.getAppManifest");
        assert.equal(JSON.parse(data!).display,"standalone");
        await installer.send("PWA.install",{manifestId});
        // Chrome DevTools installs can default to opening in a tab. Request a window for each.
        await installer.send("PWA.changeAppUserSettings",{manifestId,displayMode:"standalone"});
      }
      await context.close();
      context = await start();
      const browser = await context.browser()!.newBrowserCDPSession();
      for (const manifestId of order) {
        const [page] = await Promise.all([
          context.waitForEvent("page",{timeout:10000}),
          browser.send("PWA.launch",{manifestId}),
        ]);
        await page.waitForURL(url => url.href.startsWith(manifestId),{timeout:10000});
        await page.waitForFunction(() => matchMedia("(display-mode: standalone)").matches, undefined, {timeout:5000});
        await page.getByRole("button",{name:"Apps",exact:true}).click();
        const list = page.getByRole("region",{name:"Your apps"});
        await list.getByText("In use").waitFor({timeout:5000});
        const other = order.find(item=>item!==manifestId)!;
        assert.equal(await list.locator("install").getAttribute("manifest"),other+"manifest.webmanifest");
        t.diagnostic(page.url()+" opened standalone and offered its sibling");
      }
      for (const manifestId of order) {
        await browser.send("PWA.getOsAppState",{manifestId});
        await browser.send("PWA.uninstall",{manifestId});
      }
    } finally {
      await context.close();
      await rm(home,{recursive:true,force:true});
    }
  }
});
