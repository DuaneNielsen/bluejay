import { spawn } from "node:child_process";
import { start } from "../studio/dev.ts";
import { compare } from "../studio/compare.ts";
import { referenceApi } from "./api.ts";

function connect(port:number) {
  const bridge = spawn(process.execPath,["chat/herdr/bridge.mjs",String(port)],{stdio:"inherit"});
  bridge.on("exit",code => {
    if (code) console.error("Chat disconnected on",port,"— use the Herdr pane action to reconnect.");
  });
}

export async function preview(port:number, chat = false, studio = false) {
  let pair:ReturnType<typeof compare> | undefined;
  const api = referenceApi(async () => {
    // Reopen the same editable copies until restart, even if both tabs ask at once.
    pair ??= compare({
      source:"reference",path:"/#home",
      variants:[{label:"Current"},{label:"Compact",overlay:"variants/compact"}],
    }, port ? [port+1,port+2] : [0,0], api).then(previews => {
      if (chat) for (const p of previews) connect(Number(new URL(p.url).port));
      return previews;
    }).catch(error => {
      pair = undefined;
      console.error(error);
      throw error;
    });
    return (await pair).map(({url,version,root}) => ({url,version,root}));
  },studio);
  const server = await start("reference",port,undefined,api);
  if (chat) connect(Number(new URL(server.resolvedUrls!.local[0]).port));
  server.httpServer?.once("close",() => {
    pair?.then(previews => Promise.all(previews.map(p => p.server.close()))).catch(console.error);
  });
  return server;
}
if (import.meta.main) {
  const studio = process.argv.includes("--studio");
  const server = await preview(Number(process.env.PORT ?? (studio ? 17427 : 17424)),process.argv.includes("--chat"),studio);
  server.printUrls();
}
