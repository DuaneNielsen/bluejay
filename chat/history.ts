import {createHash, randomUUID} from "node:crypto";
import {mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import * as z from "zod/v4";
import {replyContext} from "../shared/reply.ts";

const message = z.object({
  id:z.string().uuid(), clientId:z.string().uuid().optional(), from:z.enum(["you","agent"]),
  text:z.string().max(64000), page:z.string().optional(), selected:z.string().optional(),
  context:replyContext.optional(), replyTo:z.string().uuid().optional(),
  status:z.enum(["Sending","Waiting for agent","Sent","Answered","Failed"]).optional(),
  delivery:z.enum(["unknown","unsent"]).optional(), detail:z.string().optional(),
});
export type Message = z.infer<typeof message>;

export function key(...parts:string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export function interrupt(item:Message) {
  if (item.from==="you" && ["Sending","Waiting for agent","Sent"].includes(item.status ?? "")) {
    item.status="Failed";
    item.delivery="unknown";
    item.detail="Check the agent before resending.";
  }
}

// One bounded snapshot per local preview. Never write into the served tree.
export function studioHistory(project:string, channel:string, port:number) {
  const dir = join(process.env.XDG_STATE_HOME || join(homedir(),".local","state"),"bluejay","chat");
  const scope = key(project,channel,String(port));
  const file = join(dir,scope+".json");
  return {
    scope,
    load(conversation:string):Message[] {
      try {
        const stored = z.object({conversation:z.literal(conversation), messages:z.array(message).max(100)})
          .parse(JSON.parse(readFileSync(file,"utf8")));
        stored.messages.forEach(interrupt);
        return stored.messages;
      } catch { return []; }
    },
    save(conversation:string,messages:Message[]) {
      const temp = file+"."+randomUUID();
      try {
        mkdirSync(dir,{recursive:true,mode:0o700});
        writeFileSync(temp,JSON.stringify({conversation,messages}),{mode:0o600,flag:"wx"});
        renameSync(temp,file);
      } catch {
        try { rmSync(temp,{force:true}); } catch { /* best effort */ }
        console.warn("Could not save Studio chat history.");
      }
    },
  };
}
