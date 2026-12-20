import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

async function files(root:string, dir = ""):Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  for (const entry of await readdir(join(root, dir), {withFileTypes:true})) {
    if (["node_modules", ".git", "dist"].includes(entry.name)) continue;
    const key = join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const [path,data] of await files(root,key)) result.set(path,data);
    } else if (entry.isFile()) result.set(key, await readFile(join(root,key)));
    else throw Error("Unsupported preview file: " + key);
  }
  return result;
}

// Compare with the common snapshot, never with the losing side. Check all
// destinations before writing so a later edit cannot silently be overwritten.
export async function keep(root:string, dryRun=false) {
  const version = basename(root);
  if (!["A","B"].includes(version)) throw Error("Choose a comparison folder ending in A or B");
  const base = dirname(root);
  const {source,cards} = JSON.parse(await readFile(join(base,"comparison.json"),"utf8"));
  const before = await files(join(base,"source"));
  const after = await files(root);
  const original = JSON.parse(before.get("viewer.json")!.toString());
  const viewer = JSON.parse(after.get("viewer.json")!.toString());
  if (viewer.name !== original.name + "-" + version.toLowerCase()) throw Error("Unexpected viewer name");
  viewer.name = original.name;
  after.set("viewer.json", JSON.stringify(viewer) === JSON.stringify(original)
    ? before.get("viewer.json")! : Buffer.from(JSON.stringify(viewer,null,2)+"\n"));

  const edits = [];
  for (const key of before.keys()) {
    if (!after.has(key)) throw Error("Review removed file manually: " + key);
  }
  for (const [key,data] of after) {
    const old = before.get(key);
    if (old?.equals(data)) continue;
    if (cards && ["metric.json","style.css"].includes(key))
      throw Error("Review generated Cards file manually: " + key);
    const path = join(source,key);
    const current = await readFile(path).catch(err => {
      if (err.code !== "ENOENT") throw err;
      return undefined;
    });
    if (current?.equals(data)) continue;
    if (current ? !old?.equals(current) : old) throw Error("Source changed since comparison: " + path);
    edits.push({path,data});
  }
  if (!dryRun) for (const {path,data} of edits) {
    await mkdir(dirname(path), {recursive:true});
    await writeFile(path,data);
  }
  return edits.map(edit => edit.path);
}

if (import.meta.main) {
  const root = process.argv.slice(2).find(arg => !arg.startsWith("--"));
  if (!root) throw Error("Usage: npm run keep -- dist/compare-…/B [--dry-run]");
  const dryRun = process.argv.includes("--dry-run");
  const files = await keep(resolve(root), dryRun);
  console.log(dryRun ? "Would update" : "Updated", files.length ? files : "no files");
}
