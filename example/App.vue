<script setup>
import norway from "flag-icons/flags/4x3/no.svg";
import uk from "flag-icons/flags/4x3/gb.svg";
import portugal from "flag-icons/flags/4x3/pt.svg";
import switzerland from "flag-icons/flags/1x1/ch.svg";

import Transactions from "./Transactions.vue";
import { peakMinute } from "./transactions.js";
import metric from "./metric.json";

import { computed, ref, onUnmounted, nextTick } from "vue";
const props = defineProps(["page"]);
const panelTitle = computed(() => props.page.value === "overview" ? "Station snapshot" : "All stations");
const stations = [
  ["oslo", "Oslo", norway, "Norway", 24, 38],
  ["london", "London", uk, "United Kingdom", 32, 64],
  ["lisbon", "Lisbon", portugal, "Portugal", 46, 52],
  ["zurich", "Zurich", switzerland, "Switzerland", 28, 45],
];
const { unit } = metric;
const series = metric.stations;
function fromUrl() {
  const id = new URLSearchParams(location.search).get("station");
  return series && Object.hasOwn(series, id) ? id : null;
}
const active = ref(fromUrl());
const city = computed(() => stations.find(([id]) => id === active.value)?.[1]);
const label = computed(() => series ? metric.label + " · " + (city.value ?? "All stations") : metric.label);
const samples = computed(() => series?.[active.value] ?? metric.samples);
const current = computed(() => samples.value.at(-1));
const minute = computed(() => peakMinute(samples.value));
const peak = computed(() => minute.value.value);
// Use one scale so a faster station really does draw lower.
const scale = Math.max(...metric.samples, ...Object.values(series ?? {}).flat());
const line = computed(() => samples.value.map((value, i) =>
  (i * 940 / (samples.value.length - 1)) + "," + (200 - value / scale * 173)
).join(" "));
const chart = ref(null);
function restore() { active.value = fromUrl(); }
window.addEventListener("popstate", restore);
onUnmounted(() => window.removeEventListener("popstate", restore));

async function filter(id) {
  if (!series) return;
  const url = new URL(location.href);
  if (id) url.searchParams.set("station", id);
  else url.searchParams.delete("station");
  if (props.page.value !== "overview") url.hash = "overview";
  if (url.href !== location.href) history.pushState(null, "", url);
  active.value = id;
  if (props.page.value !== "overview") {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await nextTick();
  }
  window.dispatchEvent(new CustomEvent("bluejay-filter", {detail: {label: label.value, selected: id ?? undefined}}));
  chart.value?.scrollIntoView({block: "nearest"});
}
</script>

<template>
  <header>
    <strong><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 21 12 7h7L10 21zm10 4 9-14h7l-9 14z"/></svg>Relay</strong>
    <nav>
      <a v-for="name in ['overview','stations']" :key="name" :href="'#'+name"
         :aria-current="page.value === name ? 'page' : undefined">{{ name }}</a>
    </nav>
    <small>Sample data</small>
  </header>
  <Transactions v-if="series && !['overview', 'stations'].includes(page.value)"
                :city="city ?? 'All stations'" :minute="minute" :page="page.value" />
  <main v-else>
    <div class="heading">
      <h1>{{ page.value === 'overview' ? 'Network overview' : 'Stations' }}</h1>
      <span>12:00–13:00 UTC</span>
    </div>
    <template v-if="page.value === 'overview'">
      <section ref="chart" data-bj="latency" data-source="App.vue" :aria-label="label">
        <div class="heading">
          <div aria-live="polite"><h2>{{ label }}</h2><b>{{ current }} <em>{{ unit }}</em></b></div>
          <button v-if="active" class="reset" @click="filter(null)">All stations</button>
          <a v-else href="#stations">View stations ↗</a>
        </div>
        <div class="chart">
          <a v-if="series" class="peak" href="#transactions" data-bj="peak" data-source="App.vue"
             :aria-label="'Peak at ' + minute.time + ' · View transactions'">
            <span>Peak · {{ minute.time }} UTC · {{ peak }} s</span>
            <span>7 transactions →</span>
          </a>
          <div class="plot">
          <svg viewBox="0 0 940 200" preserveAspectRatio="none" role="img" :aria-label="`${label} peaked at ${peak} ${unit}`">
            <defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#4b68f4" stop-opacity=".32"/><stop offset="1" stop-color="#4b68f4" stop-opacity=".01"/></linearGradient></defs>
            <path d="M0 20h940M0 92h940M0 164h940" stroke="#dee4ee" stroke-dasharray="5 4"/>
            <polygon :points="'0,200 '+line+' 940,200'" fill="url(#fill)"/>
            <polyline :points="line" vector-effect="non-scaling-stroke" fill="none" stroke="#415dd6" stroke-width="3" stroke-linejoin="round"/>
          </svg>
          <a v-if="series" class="marker" data-bj-anchor="peak" href="#transactions" tabindex="-1" aria-label="Open peak"
             :style="{ left: minute.fraction * 100 + '%', top: (1 - peak / scale * .865) * 100 + '%' }"></a>
          </div>
          <div class="ticks"><span v-for="tick in ['12:00','12:15','12:30','12:45','13:00']" :key="tick">{{tick}}</span></div>
        </div>
      </section>
    </template>
    <a v-else href="#overview">← Back to overview</a>
    <section data-bj="snapshot" data-source="App.vue" :aria-label="panelTitle">
      <h2 data-bj-whole>{{ panelTitle }}<span v-if="series" class="hint">Select a station to see page load times</span></h2>
      <div class="row labels"><span>Location</span><span>Latency</span><span>Capacity used</span></div>
      <component :is="series ? 'button' : 'div'" class="row" v-for="[id, city, flag, country, ms, load] in stations" :key="id"
           :data-bj="id" data-source="App.vue" :aria-label="city"
           :aria-pressed="series ? active === id : undefined" @click="filter(id)">
        <span><img class="flag" :src="flag" :alt="country" :title="country"><span data-bj-whole>{{city}}</span></span>
        <span :data-bj-label="'Latency · '+ms+' ms'">{{ms}} ms</span>
        <span><meter min="0" max="100" :value="load" :aria-label="city + ' capacity'"></meter>{{ load }}%</span>
      </component>
    </section>
    <footer>Shift-click a panel heading, chart or station to point it out to your agent. Esc clears the selection.</footer>
  </main>
</template>
