import { appendFile, cp, mkdir, readFile } from "node:fs/promises";
import { start } from "./dev.ts";

// Preserve edits to the comparison copy across server restarts.
const root = "dist/relay-cards";
await mkdir("dist", {recursive: true});
try {
  await mkdir(root);
  await cp("example", root, {recursive: true, filter: path => !path.endsWith("node_modules")});
  await cp("studio/cards-metric.json", root + "/metric.json");
  await appendFile(root + "/style.css", await readFile("studio/cards.css"));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
}
const server = await start(root, Number(process.env.PORT ?? 17421));
server.printUrls();
