<script setup>
import { ref, onMounted } from "vue";
import { request } from "@bluejay/site";
defineProps(["account"]);
const cohorts = ref([]);
const error = ref("");
const labels = {visit:"Exposures",interaction:"Quiz answers",signup:"Demo signups",setup:"Plugin or MCP setup",connection:"Connected"};
async function refresh() {
  error.value = "";
  try { cohorts.value = await request("demo-funnel"); }
  catch (e) { error.value = e.message; }
}
onMounted(refresh);
</script>
<template>
  <section class="panel" data-bj="landing-results">
    <small>Birds of Oregon · Local simulation</small>
    <h1>Landing results</h1>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="account?.chat==='developer'">
      <p>Unique browsers since server start. Rates use each variant’s exposures. Previews are excluded.</p>
      <button @click="refresh" data-bj="refresh-results">Refresh counts</button>
      <table v-if="cohorts.length">
        <thead>
          <tr><th scope="col">Stage</th><th v-for="{variant} in cohorts" :key="variant" scope="col">
            <a :href="'/?landing='+variant" target="_blank" rel="noopener" :data-bj="'preview-'+variant">Preview {{ variant }} ↗</a>
          </th></tr>
        </thead>
        <tbody>
          <tr v-for="({stage},i) in cohorts[0].steps" :key="stage" :data-bj="'results-'+stage">
            <th scope="row">{{ labels[stage] }}</th>
            <td v-for="{variant,steps} in cohorts" :key="variant">
              <strong>{{ steps[i].count }}</strong> {{ steps[i].percent===null ? '—' : Math.round(steps[i].percent*10)/10+'%' }}
              <span aria-hidden="true"><i :style="{width:(steps[i].percent ?? 0)+'%'}"></i></span>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>
<style scoped>
table { margin-top:14px; width:100%; table-layout:fixed; border-collapse:collapse; text-align:left; font-size:clamp(12px,2vw,15px) }
td,th { padding:12px 4px; border-bottom:1px solid var(--line); font-variant-numeric:tabular-nums }
td { color:var(--muted) }
strong { color:var(--bj-ink); margin-right:4px }
span,i { display:block; background:var(--line); border-radius:4px; height:6px; margin-top:6px }
i { background:var(--accent) }
td:last-child i { background:#a65826 }
@media(max-width:520px) { strong { display:block } td,th { padding-inline:2px } }
</style>
