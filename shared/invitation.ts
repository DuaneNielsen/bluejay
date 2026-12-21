import { z } from "zod/v4";

// A text attachment works through both post_chat and the Codex reply hook.
// The viewer renders the prose as plain text and waits for an explicit click.
const tour = z.object({
  title: z.string().trim().min(1).max(200),
  steps: z.array(z.object({
    page: z.string().min(1),
    selected: z.string().min(1).optional(),
    label: z.string().trim().min(1).max(300),
  }).strict()).min(1).max(50),
}).strict();

const marker = "\n```bluejay-tour\n";

export function invite(text:string, title:string, steps:string[]) {
  const guide = tour.parse({title,steps:steps.map(step => {
    const split = step.indexOf("=");
    if (split < 1) throw Error("Expected page/widget=caption");
    const [page, selected] = step.slice(0,split).split("/");
    return {page,selected,label:step.slice(split+1)};
  })});
  return text.trimEnd() + "\n" + marker + JSON.stringify(guide) + "\n```";
}

export function readInvitation(text:string) {
  const start = text.lastIndexOf(marker);
  if (start < 0 || !text.endsWith("\n```")) return;
  try {
    const data = tour.parse(JSON.parse(text.slice(start + marker.length,-4)));
    return {text:text.slice(0,start).trimEnd(), invitation:{mode:"tour" as const,...data}};
  } catch {
    return; // A malformed example is still readable as ordinary text.
  }
}
