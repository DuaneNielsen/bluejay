<script setup>
import { requests } from "./transactions.js";
defineProps(["load"]);
const seconds = ms => (ms / 1000).toFixed(2) + " s";
</script>

<template>
    <section data-bj="waterfall" data-source="Waterfall.vue" aria-label="Request waterfall">
      <h2>5 requests · {{ seconds(load.ms) }} total</h2>
      <p>Bars show when each request started and how long it ran.</p>
      <div class="grid legend"><span>Offset</span><span>Request</span><span>HTTP</span><span>Duration</span></div>
      <div v-for="[id, path, status, start, duration, query] in requests(load)" :key="id"
           class="grid timing" :class="{slow:id === 'api'}" :data-bj="id" data-source="Waterfall.vue"
           :aria-label="'GET ' + path + ' · ' + duration + ' ms'">
        <time>+{{ start }} ms</time><span>GET {{ path }}</span><span class="status">{{ status }}</span>
        <strong>{{ duration }} ms</strong>
        <div v-if="query" class="params">
          <span>Query parameters</span>
          <code v-for="pair in query.split('&')" :key="pair">{{ pair }}</code>
        </div>
        <div class="track"><div :style="{marginLeft:start/load.ms*100+'%', width:duration/load.ms*100+'%'}"></div></div>
      </div>
      <p>Longest request · GET /api/{{ load.path }}</p>
    </section>
</template>

<style scoped>
p { font-size: 14px; color: var(--muted); margin: 6px 0 12px }
.grid { display:grid; grid-template-columns: 92px 1fr 52px 96px; gap: 8px; align-items:center; padding: 14px 4px; border-top: 1px solid var(--line); font-size:14px }
.grid > :nth-child(4) { text-align:right }
.legend { font-size:12px; color:var(--muted); border:0; padding-block: 8px }
.status { color:#096a62 }
time { color: var(--muted); font-weight:400 }
.params { grid-column: 1/-1; display:flex; align-items:center; flex-wrap:wrap; gap:6px; font-size:12px; color:var(--muted) }
.params code { padding:3px 7px; border-radius:5px; background:#edf4f7; color:#21465a; overflow-wrap:anywhere }
.track { grid-column: 1/-1; background:#edf1f6; border-radius:4px }
.track div { height:7px; background:var(--accent); border-radius:4px; min-width:2px }
.slow .track div { background:#c05a19 }
.slow strong { color:#a84006 }
@media (max-width: 560px) {
  .grid { grid-template-columns: minmax(0, 1fr) 38px 68px; gap: 5px; font-size:13px }
  .grid > :first-child { grid-row:2; font-size:12px }
  .legend > :first-child { display:none }
  .grid > :nth-child(2) { overflow-wrap:anywhere }
  .timing > :nth-child(2) { grid-column: 1; grid-row:1 }
  .timing { padding-block: 9px }
}
</style>
