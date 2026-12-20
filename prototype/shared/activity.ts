import { reactive } from "vue";

export type Step = {page: string; selected?: string; label: string};
export type Guide = {invitationId?: string; mode: "tour" | "choose"; title: string; steps: Step[]};
type Entry = Step & {kind: "open" | "point" | "choose" | "filter"; at: number; question?: string};

// Keep the person's path distinct from agent navigation and guided replay.
export function activity(plugin: string, visit: (step: Step) => Promise<HTMLElement | undefined>, clear: () => void) {
  const key = plugin + ":history";
  const state = reactive({
    history: JSON.parse(sessionStorage.getItem(key) ?? "[]") as Entry[],
    paused: null as Guide | null, followLink: false,
    guide: null as Guide | null, index: 0, error: "", busy: false,
  });
  function remember(kind: Entry["kind"], step: Step, question?: string) {
    state.history = [...state.history, {kind, ...step, question, at: Date.now()}].slice(-50);
    sessionStorage.setItem(key, JSON.stringify(state.history));
  }
  function close() {
    if (state.guide?.mode === "tour") clear();
    state.paused = null;
    state.guide = null;
    state.followLink = false;
    state.error = "";
  }
  function pause() {
    const guide = state.guide;
    if (guide?.mode !== "tour") return;
    close();
    state.paused = guide;
  }
  async function resume(page: string) {
    const guide = state.paused;
    if (!guide) return;
    const index = guide.steps.findIndex(step => step.page === page);
    state.guide = guide;
    state.paused = null;
    await move(guide.steps[state.index].page === page || index < 0 ? state.index : index);
  }
  async function move(index: number) {
    const guide = state.guide;
    if (!guide || state.busy) return;
    state.busy = true;
    try {
      const step = guide.steps[index];
      const target = await visit(step);
      if (guide !== state.guide) return;
      const next = guide.steps[index + 1];
      state.followLink = !!next && next.page !== step.page &&
        target?.getAttribute("href") === "#" + next.page;
      state.index = index;
      state.error = "";
      if (guide.mode === "choose") {
        remember("choose", step, guide.title);
        close();
      }
    } catch (err) {
      state.error = (err as Error).message;
    } finally {
      state.busy = false;
    }
  }
  async function present(guide: Guide) {
    close();
    state.guide = guide;
    state.index = 0;
    if (guide.mode === "tour") await move(0);
  }
  return {state, remember, close, move, present, pause, resume};
}
