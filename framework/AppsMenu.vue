<script setup>
import { onMounted, onUnmounted, ref, shallowRef } from "vue";
defineProps(["apps"]);
const trigger = ref();
const menu = ref();
const open = ref(false);
const prompt = shallowRef(null);
const fallback = ref("");
const current = location.pathname;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const native = "HTMLInstallElement" in window;
const api = typeof navigator.install === "function";
const manifest = app => new URL("manifest.webmanifest",new URL(app.path,location.origin)).href;
function offer(event) {
  if (native || api) return;
  event.preventDefault();
  prompt.value = event;
}
function dismiss(event) {
  if (!menu.value?.contains(event.target)) open.value = false;
}
function close() {
  open.value = false;
  trigger.value.focus();
}
async function install(app) {
  try {
    if (api) await navigator.install({manifest:manifest(app)});
    else {
      const event = prompt.value;
      prompt.value = null;
      await event.prompt();
    }
  } catch (error) {
    if (error.name !== "AbortError") fallback.value = app.page;
  }
}
onMounted(() => {
  document.addEventListener("click",dismiss);
  document.addEventListener("focusin",dismiss);
  addEventListener("beforeinstallprompt",offer);
});
onUnmounted(() => {
  document.removeEventListener("click",dismiss);
  document.removeEventListener("focusin",dismiss);
  removeEventListener("beforeinstallprompt",offer);
});
</script>
<template>
  <div class="launcher" ref="menu" @keydown.esc="close">
    <button class="trigger" ref="trigger" aria-label="Apps" :aria-expanded="open" aria-controls="app-list"
      data-bj="apps-menu" @click="open=!open">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
        <rect v-for="n in 9" :key="n" :x="1+(n-1)%3*6" :y="1+Math.floor((n-1)/3)*6" width="4" height="4" rx="1"/>
      </svg><span>Apps</span>
    </button>
    <section v-if="open" id="app-list" aria-label="Your apps" data-bj="app-list">
      <strong>Apps</strong>
      <div v-for="app in apps.filter(item=>item.icon)" :key="app.path" class="entry">
        <img :src="app.icon" alt="" width="38" height="38">
        <a :href="app.path" :data-bj="'launch-'+app.page" @click="open=false">
          {{ app.title }}<small>Open ↗</small>
        </a>
        <small v-if="standalone && current===app.path">In use</small>
        <a v-else-if="fallback===app.page || (!native && !api && !(prompt && current===app.path))"
          :href="app.path" target="_blank" rel="noopener" :aria-label="'Open '+app.title+' in browser to install'">Browser ↗</a>
        <component v-else-if="native" :is="'install'" :manifest="manifest(app)" :data-bj="'install-'+app.page"
          @installresult="event => { if (!['success','aborted'].includes(event.result)) fallback=app.page }"/>
        <button v-else :aria-label="'Install '+app.title" :data-bj="'install-'+app.page" @click="install(app)">Install</button>
      </div>
      <small v-if="fallback || (!native && !api)">Open an app in your browser to install it from the browser menu.</small>
    </section>
  </div>
</template>
<style scoped>
.launcher .trigger { display:flex; align-items:center; gap:7px; padding:9px; color:var(--accent); background:transparent }
.launcher .trigger:hover, .launcher .trigger[aria-expanded=true] { background:#e2efec }
.launcher section { position:absolute; z-index:10; right:0; top:calc(100% - 6px); width:min(365px,100%); padding:18px; background:white; border:1px solid var(--line); border-radius:16px; box-shadow:0 12px 35px #17383a21; font-size:15px }
.entry { display:grid; grid-template-columns:38px 1fr auto; gap:12px; align-items:center; padding:14px 0; border-top:1px solid var(--line) }
.entry:first-of-type { margin-top:12px }
.entry:last-of-type { padding-bottom:2px }
.entry img { border-radius:10px }
.entry a { font-weight:650 }
.entry small { margin-top:3px; font-size:13px; font-weight:450 }
.entry button { padding:7px 12px }
@media(max-width:640px) { .trigger span { display:none } .launcher .trigger { padding:6px } }
</style>
