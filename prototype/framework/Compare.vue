<script setup>
import {ref} from "vue";
import {request} from "./api.ts";
const previews = ref([]);
const busy = ref(false);
const error = ref("");
async function launch() {
  busy.value = true;
  error.value = "";
  try { previews.value = await request("comparison","POST"); }
  catch (e) { error.value = e.message; }
  finally { busy.value = false; }
}
</script>
<template>
  <p>Open each design in its own window and tile them side by side. Both use the same data. Edits to one copy stay there until you choose what to keep.</p>
  <p v-if="error" role="alert">{{ error }}</p>
  <button v-if="!previews.length" class="primary" :disabled="busy" @click="launch">{{ busy ? "Starting…" : "Start or reopen previews" }}</button>
  <template v-else>
    <div v-for="p in previews" :key="p.version" class="row">
      <code>{{ p.root }}</code>
      <a class="primary" :href="p.url" target="_blank" rel="noopener">Open {{ p.version }} ↗</a>
    </div>
    <p>Tell the developer agent which version to refine or keep. The folders above identify the editable copies.</p>
  </template>
</template>
