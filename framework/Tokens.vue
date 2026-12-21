<script setup>
import { ref, onMounted, nextTick } from "vue";
import { request } from "./api.ts";
const emit = defineEmits(["expired"]);
const name = ref("");
const secret = ref("");
const tokens = ref([]);
const error = ref("");
const busy = ref(false);
const copied = ref(false);
const dialog = ref();
const copyError = ref("");
function dismiss() {
  dialog.value.close();
  secret.value = "";
  copyError.value = "";
}
async function update(action,id) {
  busy.value = true;
  error.value = "";
  try {
    if (action === "create") {
      secret.value = (await request("tokens","POST",{name:name.value})).token;
      copied.value = false;
      name.value = "";
      await nextTick();
      dialog.value?.showModal();
    }
    if (action === "revoke") await request("tokens/"+id,"DELETE");
    tokens.value = await request("tokens");
  } catch (e) {
    if (e.status === 401) emit("expired");
    error.value = e.message;
  } finally { busy.value = false; }
}
async function copy() {
  try { await navigator.clipboard.writeText(secret.value); copied.value = true; }
  catch { copyError.value = "Select and copy the key manually."; }
}
onMounted(() => update("list"));
</script>

<template>
  <p>Read-only access for MCP. Keys expire after 24 hours or when the demo server restarts.</p>
  <p role="alert" v-if="error">{{ error }}</p>
  <dialog v-if="secret" ref="dialog" aria-labelledby="key-title" aria-describedby="key-warning" @cancel.prevent @keydown.esc.stop>
    <button type="button" class="close" aria-label="Close key dialog" @click="dismiss">×</button>
    <h2 id="key-title">Save your API key</h2>
    <p id="key-warning">Copy this key now and store it somewhere safe. Once you close this window, you can’t view it again.</p>
    <input aria-label="New key" readonly :value="secret" @focus="$event.target.select()" spellcheck="false" autocomplete="off">
    <button class="primary" autofocus @click="copy">{{ copied ? "Copied" : "Copy key" }}</button>
    <p v-if="copyError" role="alert">{{ copyError }}</p>
  </dialog>
  <form @submit.prevent="update('create')">
    <label>Key name<input v-model.trim="name" placeholder="Laptop" maxlength="60" required></label>
    <button class="primary" :disabled="busy || !name">Create key</button>
  </form>
  <h2>Active keys</h2>
  <p v-if="!busy && !tokens.length">No active keys</p>
  <div v-for="token in tokens" :key="token.id" class="row">
    <div>{{ token.name }}<small>Expires {{ new Date(token.expires).toLocaleString() }}</small></div>
    <button :disabled="busy || !!secret" @click="update('revoke',token.id)">Revoke</button>
  </div>
  <a href="#mcp">MCP setup →</a>
</template>

<style scoped>
dialog { width:min(470px,100% - 32px); color:inherit; border:0; border-radius:18px; padding:28px; box-shadow:0 20px 70px #12213b38 }
dialog::backdrop { background:rgb(12 31 36 / 48%) }
dialog h2 { margin:0 36px 12px 0; font-size:22px }
dialog input { font:14px monospace }
dialog .close { position:absolute; top:14px; right:14px; width:40px; height:40px; padding:0; font-size:26px; background:transparent }
dialog .close:hover { background:#e2efec }
</style>
