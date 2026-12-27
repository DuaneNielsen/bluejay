// A browser keeps its cohort across visits. A preview never changes the stored
// assignment or emits events, even when following a hash route to signup.
export type Variant = "A" | "B";
export function landingExperiment(name:string, report:(event:{visitor:string;variant:Variant;stage:string})=>Promise<unknown>) {
  const key = "bluejay:landing:"+name;
  const override = new URLSearchParams(location.search).get("landing");
  const preview = override === "A" || override === "B" ? override : null;
  let visitor = crypto.randomUUID() as string;
  if (!preview) {
    try {
      const saved = localStorage.getItem(key);
      if (saved) visitor = saved;
      else localStorage.setItem(key,visitor);
    } catch { /* Keep an in-memory assignment if browser storage is unavailable. */ }
  }
  const variant:Variant = preview ?? (parseInt(visitor[0],16) < 8 ? "A" : "B");
  let pending:Promise<unknown> = Promise.resolve();
  function track(stage:string) {
    if (preview) return Promise.resolve();
    // Preserve event order even on fast clicks. Metrics must not block browsing.
    pending = pending.then(()=>report({visitor,variant,stage})).catch(()=>undefined);
    return pending;
  }
  return {variant,preview,track};
}
