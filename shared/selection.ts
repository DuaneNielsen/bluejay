// Keep the selection out of the prompt and the durable chat transcript.
// Render a bounded copy with no field values, scripts or external resources.
const excluded = "input,textarea,select,[contenteditable],[data-bj-private],script,style,iframe,object,embed";
export function captureSelection(target:Element,visual=true) {
  if (target.closest(excluded) || !target.getClientRects().length) return;
  const {width,height} = target.getBoundingClientRect();
  if (!width || !height) return;
  // Build inert nodes rather than cloning custom elements or loading resources.
  function shell(el:Element) {
    if (el instanceof SVGElement && /^(svg|g|path|rect|circle|ellipse|line|text|polyline|polygon)$/.test(el.localName)) {
      const node = document.createElementNS("http://www.w3.org/2000/svg",el.localName);
      for (const key of ["d","x","y","x1","x2","y1","y2","cx","cy","r","rx","ry","points","viewBox","transform"]) {
        if (el.hasAttribute(key)) node.setAttribute(key,el.getAttribute(key)!);
      }
      return node;
    }
    return document.createElement(el.localName==="br" ? "br" : "div");
  }
  const copy = shell(target);
  let remaining = 250;
  let truncated = false;
  function clone(from:Element,to:Element) {
    const css = getComputedStyle(from);
    if (from.matches(excluded) || css.visibility!=="visible" || css.display==="none" || css.opacity==="0") return false;
    const style = (to as HTMLElement).style;
    for (const key of ["display","box-sizing","width","height","padding","margin","border","border-radius",
      "color","background-color","font","line-height","letter-spacing","text-align","white-space",
      "flex-direction","align-items","justify-content","gap","grid-template-columns","fill","stroke","stroke-width"]) {
      const value = css.getPropertyValue(key);
      if (!value.includes("url(")) style.setProperty(key,value);
    }
    for (const child of from.childNodes) {
      if (--remaining < 0) { truncated=true; break; }
      if (child instanceof Text) {
        if (child.length>2000) truncated=true;
        to.append(child.data.slice(0,2000));
      } else if (child instanceof Element) {
        const part = shell(child);
        if (clone(child,part)) to.append(part);
      }
    }
    return true;
  }
  if (!clone(target,copy)) return;
  copy.style.margin="0";
  const container = document.createElement("div");
  container.style.cssText="position:fixed;left:-10000px;top:0;pointer-events:none";
  container.append(copy);
  document.body.append(container);
  let text:string;
  try { text = container.innerText.trim(); }
  finally { container.remove(); }
  return {
    capturedAt:new Date().toISOString(), source:target.closest<HTMLElement>("[data-source]")?.dataset.source?.slice(0,200),
    text:text.slice(0,2000), truncated:truncated || text.length>2000,
    image:visual ? render(copy,Math.min(1000,Math.ceil(width)),Math.min(600,Math.ceil(height))) : undefined,
  };
}

async function render(copy:Element,width:number,height:number) {
  try {
    const xml = new XMLSerializer().serializeToString(copy);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width=width;
    canvas.height=height;
    canvas.getContext("2d")!.drawImage(image,0,0);
    const png = canvas.toDataURL().split(",")[1];
    return png.length<=160000 ? png : undefined;
  } catch { return undefined; }
}
