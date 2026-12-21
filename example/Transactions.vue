<script setup>
import { computed, watch } from "vue";
import Waterfall from "./Waterfall.vue";
const props = defineProps(["minute", "city", "page"]);
const load = computed(() => props.minute.loads.find(row => row.id === props.page));
watch(() => props.page, () => window.scrollTo(0, 0), { immediate: true });
const seconds = ms => (ms / 1000).toFixed(2) + " s";
</script>

<template>
  <main class="drill">
    <div class="crumbs">
      <a href="#overview">← {{ city }} chart</a>
      <a v-if="load" href="#transactions">All 7 transactions</a>
    </div>
    <div>
      <h1>{{ load ? 'GET /' + load.path : 'Transactions' }}</h1>
      <p>{{ city }} · {{ load?.time ?? minute.time }} UTC · Simulated</p>
    </div>
    <section v-if="!load" data-bj="transactions" data-source="Transactions.vue" aria-label="Transactions at peak">
      <h2>7 page loads · {{ minute.value }} s median</h2>
      <p>Slowest first. Open a page load to inspect its requests.</p>
      <div class="grid legend"><span>Start</span><span>Page</span><span>HTTP</span><span>Load time</span></div>
      <a v-for="(row, i) in minute.loads" :key="row.id" class="grid transaction"
         :href="'#' + row.id" :data-bj="row.id" data-source="Transactions.vue"
         :aria-label="'GET /' + row.path + ' · ' + seconds(row.ms)">
        <time>{{ row.time }}</time>
        <span>GET /{{ row.path }} <small v-if="i === 3">Median</small></span>
        <span class="status">200</span>
        <strong>{{ seconds(row.ms) }} ›</strong>
      </a>
    </section>
    <Waterfall v-else :key="load.id" :load="load" />
  </main>
</template>

<style scoped>
.drill { padding-bottom: 220px }
.crumbs { display: flex; gap: 18px }
p { font-size: 14px; color: var(--muted); margin: 6px 0 12px }
.grid { display:grid; grid-template-columns: 92px 1fr 52px 96px; gap: 8px; align-items:center; padding: 14px 4px; border-top: 1px solid var(--line); font-size:14px }
.grid > :nth-child(4) { text-align:right }
.legend { font-size:12px; color:var(--muted); border:0; padding-block: 8px }
.status { color:#096a62 }
time { color: var(--muted); font-weight:400 }
.transaction:hover { background:#edf8f4 }
small { padding:2px 6px; font-size:11px; display:inline-block }
@media (max-width: 560px) {
  .grid { grid-template-columns: minmax(0, 1fr) 38px 68px; gap: 5px; font-size:13px }
  .grid > :first-child { grid-row:2; font-size:12px }
  .legend > :first-child { display:none }
  .grid > :nth-child(2) { overflow-wrap:anywhere }
}
</style>
