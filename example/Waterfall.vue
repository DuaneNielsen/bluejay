<script setup>
import { computed, ref } from "vue";
import { requests } from "./transactions.js";

const props = defineProps(["load"]);
const rows = computed(() => requests(props.load).map(([id,path,status,start,duration,query]) =>
  ({id,path,status,start,duration,query})));
const active = ref("api");
const current = computed(() => rows.value.find(row => row.id === active.value));
const params = computed(() => Array.from(new URLSearchParams(current.value.query)));
</script>

<template>
  <section data-bj="waterfall" data-source="Waterfall.vue" aria-label="Request waterfall">
    <h2>5 requests · {{ (load.ms / 1000).toFixed(2) }} s total</h2>
    <p>Select a request to inspect its timing and parameters.</p>
    <div class="line legend"><span>Request</span><span>Timeline</span><span>Duration</span></div>
    <button v-for="row in rows" :key="row.id" class="line" :data-bj="row.id" data-bj-point data-source="Waterfall.vue"
            :aria-label="'GET ' + row.path + ' · ' + row.duration + ' ms'"
            :aria-pressed="row.id === active" @click="active = row.id" @bluejay-visit="active = row.id">
      <span><em>GET</em> {{ row.path }}</span>
      <span class="track"><span :class="{slow:row.id === 'api'}"
        :style="{marginLeft:row.start/load.ms*100+'%', width:row.duration/load.ms*100+'%'}"></span></span>
      <strong>{{ row.duration }} ms</strong>
    </button>
    <aside aria-live="polite" aria-label="Request details" data-bj="inspector" data-source="Waterfall.vue">
      <div class="title"><strong>GET {{ current.path }}</strong><span>{{ current.status }}</span></div>
      <p>Started +{{ current.start }} ms · Finished +{{ current.start + current.duration }} ms</p>
      <h3>Query parameters</h3>
      <dl v-if="params.length">
        <div v-for="([name,value],i) in params" :key="i"><dt>{{ name }}</dt><dd>{{ value }}</dd></div>
      </dl>
      <p v-else>No query parameters</p>
    </aside>
  </section>
</template>

<style scoped>
p { font-size:14px; color:var(--muted); margin:6px 0 12px }
.line { display:grid; grid-template-columns: minmax(155px, 32%) 1fr 80px; align-items:center; gap:10px; padding:11px 8px }
.line > :last-child { text-align:right }
.legend { font-size:12px; color:var(--muted) }
button { width:100%; border:0; border-top:1px solid var(--line); background:transparent; color:inherit; font:inherit; font-size:14px; text-align:left; cursor:pointer }
button:hover, button[aria-pressed="true"] { background:#e1f5ee }
em { font:600 11px system-ui; color:var(--accent) }
.track { background:#e6ecf1; border-radius:5px }
.track span { display:block; height:8px; background:var(--accent); border-radius:5px; min-width:2px }
.track .slow { background:#c05a19 }
aside { margin-top:16px; padding:16px; background:#f6f9fb; border:1px solid var(--line); border-radius:12px }
.title { display:flex; align-items:center; justify-content:space-between }
.title span { background:#d8f2e9; color:#096a62; font-size:12px; padding:3px 9px; border-radius:12px }
h3 { font-size:13px; margin:0 }
dl { margin:6px 0 0; font:13px monospace }
dl div { display:grid; grid-template-columns: 40% 1fr; border-top:1px solid var(--line); padding:6px 0 }
dt { color:var(--muted) }
dd { margin:0; overflow-wrap:anywhere }
@media(max-width:520px) {
  .line { grid-template-columns:1fr auto; gap:6px }
  .legend span:nth-child(2) { display:none }
  .track { grid-row:2; grid-column:1/-1 }
}
</style>
