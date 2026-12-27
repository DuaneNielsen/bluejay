import type { Variant } from "../framework/landing.ts";

const stages = ["visit","interaction","signup","setup","connection"] as const;
type Stage = typeof stages[number];

// One in-memory demo per reference server. No account details or raw event log.
export function demoFunnel() {
  const visitors = new Map<string,{variant:Variant;stage:Stage}>();
  return {
    advance(input:{visitor:string;variant:Variant;stage:Stage}, signedIn:boolean) {
      if (!input || typeof input.visitor !== "string" || !/^[a-f0-9-]{36}$/.test(input.visitor)
          || !["A","B"].includes(input.variant) || !stages.includes(input.stage)) return;
      const {visitor,variant,stage} = input;
      const previous = visitors.get(visitor);
      if (previous && previous.variant !== variant) return;
      const next = previous ? stages.indexOf(previous.stage)+1 : 0;
      if (stage === stages[next] && (next < 2 || signedIn)) visitors.set(visitor,{variant,stage});
      return visitors.get(visitor)?.stage;
    },
    report() {
      return (["A","B"] as const).map(variant => {
        const cohort = [...visitors.values()].filter(row=>row.variant === variant);
        return {variant,steps:stages.map((stage,i)=>{
          const count = cohort.filter(row=>stages.indexOf(row.stage)>=i).length;
          return {stage,count,percent:cohort.length ? 100*count/cohort.length : null};
        })};
      });
    },
  };
}
