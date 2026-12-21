// Server-only adapter. The model can describe registered targets, never call tools.
import { z } from "zod/v4";
import { invite } from "../shared/invitation.ts";
import type { Question } from "../chat/channel.ts";

const answer = z.object({
  message:z.string().trim().min(1).max(2000).refine(s => !s.includes("```bluejay-tour")),
  title:z.string().trim().min(1).max(100).optional(),
  steps:z.array(z.object({target:z.string(),caption:z.string().trim().min(1).max(300)})).max(6).default([]),
});

export function localAssistant(config:{
  port:number; model:string; facts:string; targets:Record<string,string>;
}) {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535 || config.port === 7410)
    throw Error("Invalid local model port");
  return async ({text,page,selected,context}:Question) => {
    const response = await fetch("http://127.0.0.1:"+config.port+"/v1/chat/completions",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(30000),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        model:config.model,stream:false,response_format:{type:"json_object"},
        messages:[
          {role:"system",content:[
            "You are a read-only guide. Explain the current view. You cannot make edits or request secrets.",
            'Return JSON {"message":"answer","title":"optional tour","steps":[{"target":"page/widget","caption":"one sentence"}]}.',
            "Omit steps for a plain answer. Use up to six targets from this list only.",
            JSON.stringify(config.targets),config.facts,
          ].join("\n")},
          {role:"user",content:JSON.stringify({text,page,selected,context})},
        ],
      }),
    });
    if (!response.ok) throw Error("Local model unavailable");
    const data = await response.json();
    const result = answer.parse(JSON.parse(data.choices[0].message.content));
    if (!result.steps.length) return result.message;
    const steps = result.steps.map(({target,caption}) => {
      if (!Object.hasOwn(config.targets,target)) throw Error("Unknown walkthrough target");
      return target+"="+caption;
    });
    return invite(result.message,result.title ?? "Walkthrough",steps);
  };
}
