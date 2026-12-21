// Opt in on rendered panels. Give rows a stable key so sorting keeps the
// selection on the same record. Explicit Blue Jay targets always win.
export function pointDetails(panel:HTMLElement, extra = "", rowKey?:(row:HTMLTableRowElement)=>string|undefined) {
  const parts = ["a","button","label","input","select","h2","h3","h4","p","td","th","svg",extra].filter(Boolean);
  const counts = new Map<string,number>();
  const clean = (text:string) => text.trim().replace(/\s+/g," ").slice(0,90);
  for (const el of panel.querySelectorAll<HTMLElement|SVGSVGElement>(parts.join(","))) {
    if (el.dataset.bj && !el.hasAttribute("data-bj-detail")) continue;
    if (el.closest("button,a") && !el.matches("button,a")) continue;
    const row = el.closest("tr");
    const cell = el.closest("td,th") as HTMLTableCellElement|null;
    const table = cell?.closest("table");
    const heading = cell && table?.tHead?.rows[0]?.cells[cell.cellIndex]?.textContent;
    const column = clean(heading || "");
    const record = row && (rowKey?.(row) || clean(row.cells[0]?.textContent || ""));
    const kind = el.localName === "svg" ? "chart" : el.localName;
    const scope = el.parentElement?.closest<HTMLElement>("[data-bj]:not([data-bj-detail])") ?? panel;
    const name = [scope.dataset.bj,record,column,kind].filter(Boolean).join("-")
      .replace(/[^a-zA-Z0-9_-]+/g,"-").slice(0,130);
    const index = (counts.get(name) ?? 0) + 1;
    counts.set(name,index);
    el.dataset.bj = index === 1 ? name : name+"-"+index;
    el.dataset.bjDetail = "";
    const source = scope.dataset.source ?? panel.dataset.source;
    if (source) el.dataset.source = source;
    const text = el.getAttribute("aria-label") || (kind==="chart" ? "Chart" : clean(el.textContent || ""));
    el.dataset.bjLabel = [...new Set([scope.dataset.bj,record,column,text].filter(Boolean))].join(" · ").slice(0,300);
  }
}

// Resolve on demand so live-rendered cards need no registration pass. Keep
// author-provided keys authoritative, including keys on individual SVG marks.
const registered = "[data-bj]:not([data-bj-auto])";
export function pointTarget(hit: Element | null): HTMLElement | null {
  const owner = hit?.closest<HTMLElement>(registered);
  if (!owner || !hit || hit === owner) return owner ?? null;
  const whole = hit.closest("[data-bj-whole]");
  if (whole && owner.contains(whole)) return owner;
  // Cards can be links or buttons. Keep native field labels and SVG internals together.
  if (owner.matches("label,select,summary,svg")) return owner;
  const part = hit.closest<HTMLElement>("svg,select,textarea,input,[contenteditable=true]");
  return part && owner.contains(part) ? part : hit as HTMLElement;
}

const marker = "--part-";
export function identifyPart(target: HTMLElement) {
  const owner = target.closest<HTMLElement>(registered);
  if (!owner || target === owner) return target;
  const path:string[] = [];
  for (let el:Element = target; el !== owner; el = el.parentElement!) {
    path.unshift(el.localName + "_" + Array.prototype.indexOf.call(el.parentElement!.children, el));
  }
  target.dataset.bjAuto = "";
  target.dataset.bj = owner.dataset.bj + marker + path.join(".");
  return target;
}

export function findPoint(key?:string): HTMLElement | undefined {
  if (!key) return;
  const direct = document.querySelector<HTMLElement>('[data-bj="'+CSS.escape(key)+'"]');
  if (direct) return direct;
  // Rebuild a temporary address after reload or component replacement.
  const split = key.lastIndexOf(marker);
  if (split < 1) return;
  let node = document.querySelector<HTMLElement>('[data-bj="'+CSS.escape(key.slice(0,split))+'"]');
  if (!node) return;
  for (const part of key.slice(split+marker.length).split(".")) {
    if (!/^.+_\d+$/.test(part)) return;
    const index = part.lastIndexOf("_");
    const child:Element|null = node.children.item(Number(part.slice(index+1)));
    if (!child || child.localName !== part.slice(0,index) || child.matches(registered)) return;
    node = child as HTMLElement;
  }
  return identifyPart(node);
}

// Only include declared labels and structural names. Never copy arbitrary
// text, form values or editable content into chat or the activity history.
export function pointLabel(el?:Element | null) {
  if (!el) return;
  const label = el.getAttribute("data-bj-label") || el.getAttribute("aria-label");
  if (!el.hasAttribute("data-bj-auto")) return label ?? undefined;
  const owner = el.closest<HTMLElement>(registered);
  const scope = owner?.dataset.bjLabel || owner?.getAttribute("aria-label") || owner?.dataset.bj;
  return [scope, label || el.localName].filter(Boolean).join(" · ").slice(0,300);
}

// Preview the actual click target, including when Shift is pressed at rest.
export function previewPointing() {
  let current:Element|null = null;
  function show(el:Element|null) {
    const target = pointTarget(el);
    if (target === current) return;
    current?.removeAttribute("data-bj-preview");
    current = target;
    current?.setAttribute("data-bj-preview","");
  }
  addEventListener("pointermove",e=>show(e.shiftKey && e.target instanceof Element ? e.target : null),true);
  addEventListener("keydown",e=>{
    if (e.key==="Shift" && !e.repeat) show([...document.querySelectorAll(":hover")].at(-1) ?? null);
  });
  addEventListener("keyup",e=>{ if (e.key==="Shift") show(null); });
  addEventListener("blur",()=>show(null));
  document.addEventListener("pointerleave",()=>show(null));
}
