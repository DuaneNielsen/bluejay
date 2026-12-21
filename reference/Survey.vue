<script setup>
import { computed, ref, watch } from "vue";
import { request } from "@bluejay/site";
const props = defineProps(["page","account","signIn"]);
const emit = defineEmits(["expired"]);
const records = ref(null);
const error = ref("");
const species = ref("");
const site = ref("");
const distinct = (rows,key) => [...new Set(rows.map(row => row[key]))].sort();
const matches = computed(() => (records.value ?? []).filter(row =>
  (!species.value || species.value === row.species) && (!site.value || site.value === row.site)));
function summarize(rows) {
  return {
    birds:rows.reduce((sum,row) => sum + row.count,0),
    species:distinct(rows,"species").length,
    sites:distinct(rows,"site").length,
  };
}
const all = computed(() => records.value ? summarize(records.value) : {birds:67,species:3,sites:3});
const totals = computed(() => records.value ? summarize(matches.value) : all.value);
const counters = computed(() => [
  {id:"birds-counted",label:"Birds counted",value:totals.value.birds,total:all.value.birds,icon:"M2 7q7 0 10 8 3-8 10-8"},
  {id:"species",label:"Species",value:totals.value.species,total:all.value.species,icon:"M4 20 17 7M7 17C3 9 10 3 21 3c0 11-6 18-14 14Z"},
  {id:"survey-sites",label:"Survey sites",value:totals.value.sites,total:all.value.sites,icon:"M12 21S4 14 4 10a8 8 0 1 1 16 0c0 4-8 11-8 11ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0"},
]);
function reset() {
  species.value = "";
  site.value = "";
}
watch(() => props.account,async (account,_,cleanup) => {
  let active = true;
  cleanup(() => active = false);
  records.value = null;
  error.value = "";
  reset();
  if (!account) return;
  try {
    const result = await request("sightings");
    if (active) {
      records.value = result;
      const requested = new URLSearchParams(location.search).get("species");
      if (requested && result.some(row => row.species === requested)) species.value = requested;
    }
  } catch (e) {
    if (!active) return;
    if (e.status === 401) emit("expired");
    else error.value = e.message;
  }
},{immediate:true});
</script>
<template>
  <template v-if="page === 'home'">
    <section class="coast" data-bj="survey" aria-label="Oregon coast survey">
      <svg viewBox="0 0 900 360" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
        <circle cx="734" cy="114" r="61" fill="#ffc880"/>
        <path d="M0 235H900V360H0" fill="#7abbb6"/>
        <path d="M0 262H900M604 297h210M680 310h65M563 323h152" stroke="#cbe3d6" stroke-width="3"/>
        <path d="M617 253l39-48 22-7 17-44 28-7 14 21 18 15 12 39 46 31M802 268l39-47 32-5 27-17v69" fill="#386967"/>
        <path d="M900 275l-50 4-35 19-78 8-44 29-94 25h301M0 230l315 30 210 100H0" fill="#174447"/>
        <path d="M551 103q15 0 24 10 8-15 28-17m-12 42q12 0 17 7 4-9 18-13" fill="none" stroke="#153c3e" stroke-width="4" stroke-linecap="round"/>
      </svg>
      <div>
        <small>Field survey &nbsp; / &nbsp; 01</small>
        <h1>Oregon coast</h1>
        <p>Three headlands, one morning.<br>Explore a sample census of coastal birds.</p>
        <span class="actions">
          <a class="primary" href="#sightings" data-bj="records">View sightings →</a>
          <a href="/apps/field-guide/" data-bj="browse-guide">Browse field guide →</a>
        </span>
      </div>
    </section>
  </template>
  <section v-else data-bj="sightings" aria-label="Survey records">
    <a href="#home">← Oregon coast</a>
    <h1>Sightings</h1>
    <p v-if="!account">The totals are public. <a :href="signIn">Sign in to view records</a> from each site.</p>
  </section>
  <p v-if="error" role="alert">{{ error }}</p>
  <div v-else-if="records" class="filters" role="group" data-bj="filters" aria-label="Survey filters">
    <label data-bj="filter-species" aria-label="Species filter">
      <select v-model="species" aria-label="Filter by species">
        <option value="">All species</option>
        <option v-for="name in distinct(records,'species')" :key="name" :label="name" :value="name"></option>
      </select>
    </label>
    <label data-bj="filter-site" aria-label="Site filter">
      <select v-model="site" aria-label="Filter by site">
        <option value="">All sites</option>
        <option v-for="name in distinct(records,'site')" :key="name" :label="name" :value="name"></option>
      </select>
    </label>
    <button data-bj="reset-filters" :disabled="!species && !site" @click="reset">Reset</button>
  </div>
  <p v-else-if="account">Loading…</p>
  <p v-else-if="page === 'home'"><a :href="signIn" data-bj="filter-login">Sign in to filter by species and site</a></p>
  <p v-if="records && !matches.length" role="status">No sightings match these filters.</p>
  <template v-if="page === 'home'">
    <div class="stats" aria-live="polite" aria-atomic="true" data-bj="survey-totals" aria-label="Survey totals">
      <div v-for="{id,label,value,total,icon} in counters" :key="id" :data-bj="id"
           :aria-label="label" data-source="reference/Survey.vue">
        <small data-bj-label="Label">{{ label }}</small>
        <span class="reading" data-bj-label="Reading">
          <strong :data-bj-label="'Count · '+value">{{ value }}</strong>
          <svg viewBox="0 0 24 24" role="img" :aria-label="label+' icon'">
            <path :d="icon" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
        <span v-if="total && (species || site)" class="share">
          <span class="track" :aria-label="label+' share of survey'"><span :style="{width:100*value/total+'%'}"></span></span>
          <span data-bj-label="Share of survey">{{ Math.round(100*value/total) }}% of {{ total }}</span>
        </span>
      </div>
    </div>
    <p>Blue Jay reference app · Local demo · <a href="#mcp">Read the data with Codex →</a></p>
  </template>
  <section v-else-if="matches.length" class="panel" aria-label="Matching sightings">
    <div v-for="r in matches" :key="r.site" class="row">
      <div><strong>{{ r.species }}</strong><small>{{ r.site }}</small></div><b>{{ r.count }}</b>
    </div>
  </section>
</template>
<style scoped>
.coast { position:relative; isolation:isolate; overflow:hidden; border-radius:22px; background:#d4eae6 }
.coast svg { position:absolute; inset:0; width:100%; height:100%; z-index:-1 }
.coast div { padding:clamp(24px,6vw,64px); background:linear-gradient(90deg,#d4eae6 20%,transparent 70%) }
.actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px 20px }
.actions a:not(.primary) { color:#124f49; font-weight:650; padding-block:10px }
.coast h1 { font:normal clamp(38px,6.6vw,74px)/1 Georgia,serif; letter-spacing:-.05em; margin:20px 0 }
.coast small { text-transform:uppercase; letter-spacing:.18em; font-weight:700 }
.coast p { font-size:17px; margin-bottom:28px }
.filters { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) auto; align-items:center; gap:10px; margin:18px 0 }
.filters select { width:100%; background:white; color:inherit; font:inherit; font-weight:500; border:1px solid var(--line); border-radius:10px; padding:10px; cursor:pointer }
@media(max-width:520px) {
  .filters { gap:6px }
  .filters select, .filters button { padding-inline:5px; font-size:13px }
}
.stats { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin:20px 0 30px }
.stats div { background:white; border:1px solid var(--line); border-radius:16px; padding:clamp(10px,3vw,28px) }
.reading { display:flex; align-items:center; justify-content:space-between; margin-top:6px }
.stats strong { font-size:clamp(26px,5vw,36px); line-height:1.2; font-variant-numeric:tabular-nums }
.reading svg { color:var(--accent); background:#e2f3ee; padding:6px; width:clamp(26px,5vw,42px); border-radius:50% }
.share { display:block; margin-top:14px; font-size:13px; color:var(--muted) }
.track { display:block; height:6px; border-radius:5px; background:#e2efec; margin-bottom:6px }
.track span { display:block; height:100%; border-radius:inherit; background:var(--accent); pointer-events:none }
@media(max-width:740px) {
  .coast svg { top:auto; height:175px }
  .coast div { padding-bottom:165px; background:none }
  .stats { gap:5px }
  .stats small, .share { font-size:12px }
}
</style>
