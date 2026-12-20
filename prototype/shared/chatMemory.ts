// Only local Studio uses tab storage. Signed-in site chat stays socket-scoped.
type Sizes = Partial<Record<"chat"|"tour",{width:string;height:string}>>;
type Draft = {
  open?:boolean; text?:string; focus?:boolean; start?:number; end?:number;
  sizes?:Sizes; awaiting?:string;
};
export function chatMemory(enabled:boolean) {
  const key = "bluejay:studio:composer";
  const historyKey = key+":history";
  function read(name:string) {
    try { return enabled ? JSON.parse(sessionStorage.getItem(name) ?? "null") : null; }
    catch { return null; }
  }
  function save(name:string,data:unknown) {
    if (!enabled) return;
    try { sessionStorage.setItem(name,JSON.stringify(data)); }
    catch { /* Storage may be unavailable. Keep the in-memory composer usable. */ }
  }
  const draft:Draft = read(key) ?? {};
  function update(change:Draft) {
    Object.assign(draft,change);
    save(key,draft);
  }
  function capture(field:HTMLTextAreaElement) {
    update({text:field.value, start:field.selectionStart,end:field.selectionEnd,
      focus:document.activeElement===field, awaiting:field.value===draft.text ? draft.awaiting : undefined});
  }
  // A server restart loses its in-memory history. Keep a display-only copy
  // for this agent session. Never re-submit a cached question.
  function merge(data:{conversation?:string;messages:any[]}) {
    if (!enabled || !data.conversation) return;
    const prior = read(historyKey);
    const messages = new Map<string,any>();
    if (prior?.conversation===data.conversation) {
      for (const item of prior.messages) {
        if (["Sending","Waiting for agent","Sent"].includes(item.status)) {
          item.status="Delivery unknown";
        }
        messages.set(item.id,item);
      }
    }
    for (const item of data.messages) messages.set(item.id,item);
    data.messages = [...messages.values()].slice(-100);
    save(historyKey,{conversation:data.conversation,messages:data.messages});
  }
  return {draft,update,capture,merge};
}
