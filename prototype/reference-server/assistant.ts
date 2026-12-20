import { localAssistant } from "../framework/assistant.ts";
import { invite } from "../shared/invitation.ts";
import type { Question } from "../chat/channel.ts";

// A deterministic guide for the demo. It has no file, pane or mutation tools.
function guide({text,page,selected}:Question) {
  if (/\b(edit|modify|redesign|move|change|delete|deploy|build|implement)\b/i.test(text))
    return "I can explain the survey and guide you around it. To request an edit, use Developer chat in a development preview.";
  if (/token|mcp|codex|permission|role/i.test(text) || ["mcp","tokens","profile"].includes(page))
    return invite("Members can browse sightings. Only developers can issue a token for a read-only MCP client.",
      "Check your access",[
        "profile/profile=Your profile shows your current role.",
        "tokens/access=Your account determines whether you can create a token.",
        "mcp/setup=These instructions connect Codex to the survey. They never contain your token.",
      ]);
  const focus = selected === "records" || page === "sightings";
  return invite(focus ? "Each row is a species count at a single site. Common murres were the largest group, with 42 birds."
    : "This sample survey counted 67 birds at three sites. Open the records to see what was counted at each headland.",
    "Explore the survey",[
      "home/survey=This is the public overview of the Oregon coast survey.",
      "home/records=Open the sightings to see the three counts behind the total.",
      "sightings/sightings=18 pelicans, 42 murres and 7 puffins add up to 67 birds.",
    ]);
}

export const explain = process.env.BLUEJAY_MODEL_PORT ? localAssistant({
  port:Number(process.env.BLUEJAY_MODEL_PORT),
  model:process.env.BLUEJAY_MODEL ?? "local",
  facts:"The member can read survey records. Only developers can issue read-only MCP tokens or request edits.",
  targets:{
    "home/survey":"Oregon coast, 67 birds at three survey sites",
    "home/records":"Open sightings",
    "sightings/sightings":"Cape Lookout 18 brown pelicans, Yaquina Head 42 common murres, Haystack Rock 7 tufted puffins",
    "profile/profile":"Name and permissions",
    "tokens/access":"Developer token access",
    "mcp/setup":"Connect Codex to list_sightings",
  },
}) : guide;
