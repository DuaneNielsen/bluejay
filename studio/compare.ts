import type { SiteBackend } from "./access.ts";
import { appendFile, cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { z } from "zod/v4";
import { start } from "./dev.ts";

const variant = z.object({label:z.string().min(1), overlay:z.string().optional()});
const comparison = z.object({
  source:z.string().min(1), cards:z.boolean().optional(),
  path:z.string().startsWith("/"), selected:z.string().optional(),
  variants:z.tuple([variant, variant]),
});
type Comparison = z.infer<typeof comparison>;

export const waterfall: Comparison = {
  source: "example", cards:true, path: "/?station=lisbon#load-1", selected: "api",
  variants: [{label:"Current"}, {label:"Alternative"}],
};

export async function compare(config: Comparison, ports = [17422, 17423], backend?:SiteBackend) {
  const url = new URL(config.path, "http://127.0.0.1/");
  if (url.origin !== "http://127.0.0.1") throw Error("Expected a local viewer path");
  if (config.selected) url.searchParams.set("bj-pick", config.selected);
  await mkdir("dist", {recursive:true});
  const base = await mkdtemp("dist/compare-");
  const copy = (from:string, to:string) => cp(from, to, {
    recursive:true, filter: path => !path.endsWith("node_modules") && !path.endsWith("/.git"),
  });
  await copy(config.source, base + "/source");
  await writeFile(base + "/comparison.json", JSON.stringify({source:resolve(config.source), cards:config.cards}));
  if (config.cards) {
    await cp("studio/cards-metric.json", base + "/source/metric.json");
    await appendFile(base + "/source/style.css", await readFile("studio/cards.css"));
  }
  const previews: {server:Awaited<ReturnType<typeof start>>; root:string; url:string; version:string}[] = [];
  try {
    for (const [i, variant] of config.variants.entries()) {
      const version = i === 0 ? "A" : "B";
      const root = base + "/" + version;
      await copy(base + "/source", root);
      if (variant.overlay) await copy(variant.overlay, root);
      const file = root + "/viewer.json";
      const viewer = JSON.parse(await readFile(file, "utf8"));
      viewer.name += "-" + version.toLowerCase();
      await writeFile(file, JSON.stringify(viewer, null, 2) + "\n");
      const route = new URL(url);
      const server = await start(root, ports[i], version + " · " + variant.label, backend);
      route.port = new URL(server.resolvedUrls!.local[0]).port;
      previews.push({server, root, url:route.href, version});
    }
    return previews;
  } catch (error) {
    await Promise.all(previews.map(p => p.server.close()));
    throw error;
  }
}

if (import.meta.main) {
  const file = process.argv.slice(2).find(arg => !arg.startsWith("--"));
  const config = file ? comparison.parse(JSON.parse(await readFile(resolve(file),"utf8"))) : waterfall;
  for (const {root, url, version} of await compare(config)) {
    console.log(version, url, root);
    if (process.argv.includes("--chat")) {
      const bridge = spawn(process.execPath, ["chat/herdr/bridge.mjs", new URL(url).port], {stdio:"inherit"});
      bridge.on("exit", code => {
        if (code) console.error(version, "chat disconnected. Reconnect from the Herdr pane action.");
      });
    }
    if (!process.argv.includes("--no-open")) {
      const chrome = spawn(process.env.BLUEJAY_CHROME ?? "google-chrome", ["--app=" + url], {stdio:"ignore", detached:true});
      chrome.on("error", err => console.error("Open manually", url, err.message));
      chrome.unref();
    }
  }
}
