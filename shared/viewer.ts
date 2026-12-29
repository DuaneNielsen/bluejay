import { previewPointing, pointTarget, identifyPart, findPoint as find, pointLabel } from "./pointing.ts";
import { createApp } from "vue";
import Activity from "./Activity.vue";
import { activity, type Guide } from "./activity.ts";
import { navigation, checkPlugin, type Address } from "./navigation.ts";

// Hosts with their own URL/history router supply the active page and signal changes.
export type PageRouter = { read():string; onChange(listener:()=>void):void };
export function viewer(plugin: string, pages: string[], show: (page: string) => Promise<void>, example?: Guide, mode?: "developer" | "assistant", router?:PageRouter) {
  const comparison = document.querySelector<HTMLMetaElement>('meta[name="bluejay-comparison"]')?.content;
  if (comparison) {
    const banner = document.createElement("div");
    banner.className = "bj-comparison";
    banner.textContent = comparison;
    document.body.prepend(banner);
    document.title = comparison + " · " + document.title;
    const url = new URL(location.href);
    const pick = url.searchParams.get("bj-pick");
    if (pick) {
      sessionStorage.setItem(plugin + ":pick", JSON.stringify([url.hash.slice(1) || pages[0], pick]));
      url.searchParams.delete("bj-pick");
      history.replaceState(history.state, "", url);
    }
  }
  previewPointing();
  let page = pages[0];
  let selected: string | undefined;
  const items = () => [...document.querySelectorAll<HTMLElement>("[data-bj]")];
  const session = activity(plugin, step => navigate({plugin, page: step.page, selected: step.selected}), () => point());
  createApp(Activity, { session, example, mode, currentPage: () => page }).mount(document.body.appendChild(document.createElement("div")));
  function point(element?: HTMLElement) {
    for (const item of document.querySelectorAll("[data-bj][data-picked]")) {
      if (item === element) continue;
      item.removeAttribute("data-picked");
      if (item.hasAttribute("data-bj-auto")) {
        item.removeAttribute("data-bj-auto");
        item.removeAttribute("data-bj");
      }
    }
    element?.setAttribute("data-picked","");
    selected = element?.dataset.bj;
    if (selected) sessionStorage.setItem(plugin + ":pick", JSON.stringify([page, selected]));
    else sessionStorage.removeItem(plugin + ":pick");
    dispatchEvent(new Event("bluejay-location"));
  }
  async function open() {
    const hash = router?.read() ?? location.hash.slice(1);
    page = pages.includes(hash) ? hash : pages[0];
    await show(page);
    const [saved, key] = JSON.parse(sessionStorage.getItem(plugin + ":pick") ?? "[]");
    // Data-backed widgets often mount after show() resolves. Keep the address
    // until the observer can restore it, or a new pick/navigation clears it.
    const wanted = saved === page ? key : undefined;
    const target = find(wanted);
    if (wanted && !target) selected = wanted;
    else point(target);
  }
  // A component hot swap may replace the selected node without changing its key.
  new MutationObserver(() => {
    if (selected) find(selected)?.setAttribute("data-picked", "");
  }).observe(document.body, { childList: true, subtree: true });
  async function changed() {
    if (session.state.guide?.mode === "choose") session.close();
    else session.pause();
    await open();
    session.remember("open", {page, label: document.querySelector("main h1")?.textContent ?? page});
  }
  if (router) router.onChange(changed);
  else addEventListener("hashchange", changed);
  addEventListener("bluejay-filter", event => {
    const { label, selected } = (event as CustomEvent).detail;
    session.remember("filter", {page, label, selected});
  });
  function pointingTarget(event: MouseEvent) {
    if (event.button !== 0 || !event.shiftKey || !(event.target instanceof Element)) return;
    return pointTarget(event.target);
  }
  // Chrome extends a text range on mouse down, before the click handler runs.
  addEventListener("mousedown", event => {
    if (pointingTarget(event)) event.preventDefault();
  }, true);
  addEventListener("click", event => {
    const prompt = session.state.guide;
    if (prompt?.mode === "tour" && event.target instanceof Element && !event.target.closest(".activity")) {
      const link = event.target.closest("a");
      const key = link?.dataset.bj ?? link?.dataset.bjAnchor;
      const {index, followLink} = session.state;
      if (followLink && key && key === selected && !event.shiftKey && !event.ctrlKey &&
          !event.metaKey && !event.altKey && link?.getAttribute("href") === "#" + prompt.steps[index+1].page) {
        event.preventDefault();
        void session.move(index + 1);
        return;
      }
      session.pause();
    }
    if (prompt?.mode === "choose" && event.target instanceof Element) {
      const key = event.target.closest<HTMLElement>("[data-bj]")?.dataset.bj;
      const index = prompt.steps.findIndex(s => s.page === page && key && s.selected === key);
      if (index >= 0) {
        event.preventDefault();
        event.stopImmediatePropagation();
        void session.move(index);
        return;
      }
    }
    const item = pointingTarget(event);
    if (!item) {
      // Some controls also select the entity displayed in an inspector.
      if (event.target instanceof Element) {
        const control = event.target.closest<HTMLElement>("[data-bj][data-bj-point]");
        if (control) point(control);
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (prompt?.mode === "choose") session.close();
    point(identifyPart(item));
    session.remember("point", {page, selected, label: pointLabel(item) ?? selected!});
  }, true);
  addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (session.state.guide) session.close();
    else point();
  });
  return open().then(() => navigation({
    read: () => ({plugin, page, selected: find(selected)?.dataset.bj}),
    describe: () => ({
      history: session.state.history,
      guide: session.state.guide && { ...session.state.guide, index: session.state.index, error: session.state.error },
      pages, selections: items().map(el => el.dataset.bj),
      source: find(selected)?.closest<HTMLElement>("[data-source]")?.dataset.source, label: pointLabel(find(selected)),
    }),
    async guide(guide) {
      for (const step of guide.steps) {
        if (!pages.includes(step.page)) throw new Error("Unknown page " + step.page);
        if (step.page === page && step.selected && !find(step.selected)) throw new Error("Unknown widget " + step.selected);
      }
      await session.present(guide);
      if (session.state.error) throw new Error(session.state.error);
    },
    async navigate(address) {
      session.close();
      await navigate(address);
    },
  }, mode !== "assistant"));
  async function navigate(address: Address) {
    checkPlugin(address, plugin);
    const next = address.page ?? page;
    if (!pages.includes(next)) throw new Error("Unknown page " + next);
    const previous = page;
    await show(next);
    const target = find(address.selected);
    if (address.selected !== undefined && !target) {
      await show(previous);
      point(find(selected));
      throw new Error("Unknown widget " + address.selected);
    }
    page = next;
    if (!router && location.hash !== "#" + page) history.pushState(null, "", "#" + page);
    point(target);
    target?.dispatchEvent(new Event("bluejay-visit"));
    if (target) target.scrollIntoView({block: "center"});
    else window.scrollTo(0, 0);
    return target;
  }
}
