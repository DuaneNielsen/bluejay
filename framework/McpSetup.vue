<script setup>
import { computed, ref } from "vue";
import Marketplace from "./Marketplace.vue";
import Commands from "./Commands.vue";
defineEmits(["installCopied"]);
const props = defineProps(["options"]);
const { name, mcp, plugins = [] } = props.options;
const url = mcp?.resource ?? location.origin + "/api/mcp";
const clients = {
  "Claude Code": `claude mcp add --transport http ${name} ${url}`,
  Codex: `codex mcp add ${name} --url ${url}`,
  Antigravity: `agy mcp add --type http ${name} ${url}`,
  "Copilot (VS Code)": "code --add-mcp '" + JSON.stringify({name,type:"http",url}) + "'",
  OpenCode: `opencode mcp add ${name} --url ${url}`,
};
const labels = Object.keys(clients);
const client = ref(labels[0]);
function move(event,index) {
  const next = {ArrowRight:index+1, ArrowLeft:index-1, Home:0, End:labels.length-1}[event.key];
  if (next === undefined) return;
  event.preventDefault();
  const i = (next + labels.length) % labels.length;
  client.value = labels[i];
  event.currentTarget.parentElement.children[i].focus();
}
const available = computed(() => plugins.filter(p => p.client === client.value));
const withPlugin = ref(true);
const install = computed(() => available.value.length > 0 && withPlugin.value);
</script>
<template>
  <section class="panel" data-bj="setup" aria-label="MCP setup">
    <h1>MCP setup</h1>
    <div class="clients" role="tablist" aria-label="Client" data-bj="client">
      <button v-for="(label,i) in labels" :key="label" role="tab" :id="'client-'+i"
        :aria-selected="client===label" :tabindex="client===label ? 0 : -1"
        aria-controls="client-setup" @click="client=label" @keydown="move($event,i)">{{ label }}</button>
    </div>
    <div id="client-setup" role="tabpanel" :aria-labelledby="'client-'+labels.indexOf(client)">
      <div v-if="available.length" class="modes" role="group" aria-label="Installation method">
        <button data-bj="plugin-setup" :aria-pressed="install" @click="withPlugin=true">Plugin + MCP</button>
        <button data-bj="mcp-only" :aria-pressed="!install" @click="withPlugin=false">MCP only</button>
      </div>
      <Marketplace @install-copied="$emit('installCopied','plugin')" v-if="install" :plugins="available" :embedded="true"/>
      <h2 v-if="install">Connect MCP</h2>
      <Commands @copied="$emit('installCopied','mcp')" :commands="clients[client]"/>
      <p v-if="mcp?.auth==='oauth'">Approve access when {{ client }} prompts you.</p>
      <p v-else><small>Local preview · Browser authorization isn’t connected yet.</small></p>
    </div>
  </section>
</template>
<style scoped>
.clients { display:flex; flex-wrap:wrap; gap:4px; margin:0 0 18px; border-bottom:1px solid var(--line) }
.clients button { background:transparent; color:var(--muted); padding:10px 9px; border-radius:7px 7px 0 0; border-bottom:3px solid transparent }
.clients button:hover { background:#edf6f4 }
.clients button[aria-selected=true] { color:var(--accent); border-color:currentColor; background:#e2efec }
@media(max-width:600px) { .clients button { font-size:13px; padding:8px 6px } }
.modes { display:flex; background:#e2efec; padding:4px; border-radius:13px }
.modes button { flex:1; padding:10px 6px }
.modes button[aria-pressed=true] { background:var(--accent); color:white }
</style>
