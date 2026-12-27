<script setup>
import { ref } from "vue";
import { request } from "@bluejay/site";
import { experiment } from "./onboarding.js";

const mode = ref("");
const busy = ref(false);
const error = ref("");
const total = ref(null);
function setup(value) {
  mode.value = value;
  experiment.track("setup");
}
async function connect() {
  busy.value = true;
  error.value = "";
  try {
    const rows = await request("sightings");
    if (!rows.length || !rows.every(row=>Number.isInteger(row.count))) throw Error();
    total.value = rows.reduce((sum,row)=>sum+row.count,0);
    experiment.track("connection");
  } catch {
    error.value = "Couldn’t read the sample survey. Check your session and try again.";
  } finally { busy.value = false; }
}
</script>
<template>
  <section class="panel" data-bj="demo-setup" data-source="reference/DemoSetup.vue">
    <small>Fieldnotes · Simulation</small>
    <h1>Connect your survey</h1>
    <p>Try a read-only connection with your demo profile. This simulation installs nothing and uses only the local survey.</p>
    <div v-if="!mode" class="choices">
      <button class="primary" data-bj="simulate-plugin" @click="setup('Plugin')">Simulate plugin setup</button>
      <button data-bj="simulate-mcp" @click="setup('MCP')">Simulate MCP setup</button>
    </div>
    <template v-else>
      <p>{{ mode }} setup simulated. Test the connection by reading the latest sample count.</p>
      <button v-if="total===null" data-bj="test-connection" class="primary" :disabled="busy" @click="connect">Test demo connection</button>
      <p v-else role="status"><strong>Demo connected · {{ total }} birds counted</strong></p>
      <p v-if="error" role="alert">{{ error }}</p>
    </template>
    <p><a href="#sightings" data-bj="continue-survey">View sightings →</a></p>
    <a href="#mcp" data-bj="setup-instructions">Read the full setup instructions</a>
  </section>
</template>
<style scoped>
.choices { display:flex; flex-wrap:wrap; gap:8px }
</style>
