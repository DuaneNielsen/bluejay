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

// Preview the actual click target, including when Shift is pressed at rest.
export function previewPointing() {
  let current:Element|null = null;
  function show(el:Element|null) {
    const target = el?.closest("[data-bj]") ?? null;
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
