import { createApp, nextTick, reactive, ref, type Component } from "vue";
import { viewer } from "../shared/viewer.ts";
import type { Guide } from "../shared/activity.ts";
import "../shared/viewer.css";
import Site from "./Site.vue";

export type Account = {name:string; avatar?:string|null; email:string; role:string; canIssue:boolean; chat:"assistant"|"developer"|null};
type SiteOptions = {
  name:string; title:string; pages:string[]; tour?:Guide;
  content:Component; demos?:{email:string; role:string; password:string}[];
  tool:string;
  apps?:Array<{page:string;path:string;title:string;icon?:string;component?:Component}>;
  profileSections?:Array<{id:string;label:string;component:Component;developerOnly?:boolean}>;
  plugins?:Array<{id:string; title:string; version:string; client:string; description?:string;
    marketplace?:string; instructions?:string; commands:string; example?:string}>;
  mcp?:{auth:"oauth";resource:string};
  identity?:{signUp:string;signIn:string;providers?:{name:string;url:string}[]};
  demoProviders?:string[];
  afterRegister?:()=>Promise<string|undefined>;
};

import { request } from "./api.ts";
export { request } from "./api.ts";

// App-owned pages render inside the same shell as account pages and walkthroughs.
export async function mountSite(options:SiteOptions) {
  const entry = options.apps?.find(app => app.path === location.pathname);
  if (entry) {
    if (!options.pages.includes(entry.page)) throw Error("Unknown app page");
    options = {...options,pages:[entry.page,...options.pages.filter(page => page !== entry.page)]};
  }
  const pages = [...options.pages, "login", "signup", "marketplace", "profile", "permissions", "tokens", "mcp", "compare",
    ...(options.profileSections ?? []).map(section => section.id)];
  if (!options.pages.length || new Set(pages).size !== pages.length) throw Error("Expected unique page names");
  const route = () => pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : pages[0];
  const page = ref(route());
  let account:Account|null = null;
  let error = "";
  try { account = await request("session"); }
  catch (e) {
    if (!(e instanceof Error && "status" in e && e.status === 401)) error = "Could not check your session.";
  }
  // Every window uses the same session cookie. Recheck it on account changes.
  addEventListener("storage", event => {
    if (event.key === "bluejay:session") location.reload();
  });
  addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  const studio = !!document.querySelector('meta[name="bluejay-studio"]');
  const chat = studio ? "developer" : account?.chat;
  createApp(Site,{options,page,studio,account:account && reactive(account),initialError:error}).mount("#app");
  if (!chat) {
    addEventListener("hashchange",() => { page.value = route(); });
    return;
  }
  return viewer(options.name,pages,async name => {
    page.value = name;
    await nextTick();
  },options.tour,chat);
}

export { landingExperiment } from "./landing.ts";
export { default as Landing } from "./Landing.vue";
