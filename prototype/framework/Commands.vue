<script setup>
import { computed, onUnmounted, ref, watch } from "vue";
const emit = defineEmits(["copied"]);
const props = defineProps({commands:String,label:String});
const title = computed(() => props.label ? "Copy command to " + props.label.toLowerCase() : "Copy MCP command");
const status = ref("");
let timer;
watch(() => props.commands, () => status.value = "");
onUnmounted(() => clearTimeout(timer));
async function copy() {
  const text = props.commands;
  clearTimeout(timer);
  try {
    await navigator.clipboard.writeText(text);
    if (text !== props.commands) return;
    status.value = "Copied";
    emit("copied");
    timer = setTimeout(() => status.value = "", 2000);
  } catch { status.value = "Select and copy the command manually."; }
}
</script>
<template>
  <div class="step">
    <small v-if="label">{{ label }}</small>
    <div class="command">
      <pre><code>{{ commands }}</code></pre>
      <button type="button" :title="status || title" :aria-label="title" @click="copy">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
          <path v-if="status==='Copied'" d="m4 12 5 5L20 6"/>
          <g v-else>
            <rect x="8" y="8" width="13" height="13" rx="2"/>
            <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>
          </g>
        </svg>
      </button>
    </div>
    <span role="status" :class="{quiet:!status || status==='Copied'}">{{ status }}</span>
  </div>
</template>
<style scoped>
.step { margin-top:12px }
.command { display:flex; align-items:start; background:#143737; border-radius:10px; margin-top:5px }
.command pre { flex:1; min-width:0; margin:0; padding:11px 0 11px 13px; font-size:13px; line-height:1.55; background:transparent }
.command button { display:grid; place-items:center; flex:none; width:34px; height:34px; margin:4px; padding:0; color:#d6ede8; background:transparent; border-radius:7px }
.command button:hover, .command button:focus-visible { background:#305653; color:white }
.quiet { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
</style>
