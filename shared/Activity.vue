<script setup lang="ts">
import Chat from "./Chat.vue";
import type { activity, Guide } from "./activity.ts";
const props = defineProps<{ session: ReturnType<typeof activity>; example?: Guide; mode?: "developer" | "assistant"; currentPage: () => string }>();
const { state, close, move } = props.session;
</script>

<template>
  <aside class="activity" aria-label="Viewer tools">
    <div v-if="state.guide?.mode === 'choose'" class="box" aria-live="polite">
      <div class="bar">
        <strong>{{ state.guide.title }}</strong>
        <button @click="close">Close</button>
      </div>
      <button v-for="(step, i) in state.guide.steps" :key="i" class="entry" :disabled="state.busy" @click="move(i)">
        {{ step.label }} <span>{{ step.page }}</span>
      </button>
      <p v-if="state.error" role="alert">{{ state.error }}</p>
    </div>
    <div v-show="state.guide?.mode !== 'choose'">
      <Chat :mode="mode" :session="session" :example="example" :current-page="currentPage" />
    </div>
  </aside>
</template>

<style scoped>
.activity { position: fixed; bottom: 16px; right: 16px; z-index: 100; font: 14px/1.45 system-ui; color: var(--chat-text,#18253d) }
.box { background: var(--chat-panel,white); border: 1px solid var(--line); box-shadow: 0 5px 26px #12213b26; border-radius: 16px }
.box { padding: 16px; width: min(332px, 100vw - 32px); max-height: calc(100dvh - 90px); overflow: auto; overflow-wrap: anywhere }
.bar { display: flex; align-items: center; justify-content: space-between; gap: 12px }
strong { font-size: 16px }
p, span { color: var(--muted); font-size: 12px; display: block }
button { background: var(--chat-message,#f0f4fa); border: 0; padding: 8px 12px; color: var(--accent); border-radius: 9px; cursor: pointer; font: inherit; font-weight: 600 }
button:hover { filter: brightness(.95) }
button:disabled { opacity: .5; cursor: default }
.entry { width: 100%; text-align: left; margin-top: 5px }
[role=alert] { color: #982a24 }
</style>
