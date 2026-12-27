// Only local Studio uses tab storage. Signed-in site chat stays socket-scoped.
type Sizes = Partial<Record<"chat"|"tour",{width:string;height:string}>>;
type Draft = {
  open?:boolean; text?:string; focus?:boolean; start?:number; end?:number;
  sizes?:Sizes; conversation?:string; outbox?:any[];
};
export function chatMemory(enabled:boolean) {
  const key = "bluejay:studio:composer";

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
      focus:document.activeElement===field});
  }
  // Only retain sends without a server receipt. A late echo replaces the
  // local placeholder even when a reconnect changed the server message ID.
  function merge(data:{conversation?:string;messages:any[]}) {
    if (!enabled || !data.conversation) return;
    if (draft.conversation !== data.conversation) {
      update({conversation:data.conversation,text:"",start:0,end:0,focus:false,outbox:[]});
    }
    const receipts = new Set(data.messages.map(m=>m.clientId));
    const outbox = (draft.outbox ?? []).filter(m=>!receipts.has(m.clientId));
    if (outbox.length !== draft.outbox?.length) update({outbox});
    data.messages = [...data.messages,...outbox].slice(-100);
  }
  function record(request:{clientId:string}, clear:boolean) {
    const item = {...request,id:request.clientId,from:"you",delivery:"unknown"};
    update({outbox:[...draft.outbox ?? [],item].slice(-100),...(clear ? {text:"",start:0,end:0} : {})});
  }
  function reject(id:string) {
    update({outbox:draft.outbox?.map(m=>m.clientId===id ? {...m,delivery:"unsent"} : m)});
  }
  return {draft,update,capture,merge,record,reject};
}
