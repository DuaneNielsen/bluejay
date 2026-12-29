<script setup lang="ts">
import { captureSelection } from "./selection.ts";
import { pointLabel } from "./pointing.ts";
import { chatMemory } from "./chatMemory.ts";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { quoteReply, readQuote, type ReplyContext } from "./reply.ts";
import { readInvitation } from "./invitation.ts";
import TourCallout from "./TourCallout.vue";
import type { activity, Guide } from "./activity.ts";

const props = defineProps<{ session: ReturnType<typeof activity>; example?: Guide; mode?: "developer" | "assistant"; currentPage: () => string }>();
const tour = props.session.state;
const guiding = computed(() => tour.guide?.mode === "tour" ? tour.guide : null);
let returnToChat = false;

const studio = !props.mode || !!document.querySelector('meta[name="bluejay-studio"]');
const memory = chatMemory(studio);
const open = ref(memory.draft.open ?? false);
const draft = ref("");
let conversation:string|undefined;
let previousGuide:Guide|null = null;
const box = ref<HTMLElement>();
const sizes = ref<{chat?:{width:string;height:string}; tour?:{width:string;height:string}}>(memory.draft.sizes ?? {});
watch(sizes,sizes=>memory.update({sizes}),{deep:true});
watch(open,open=>memory.update({open}),{flush:"sync"});
const mode = computed(() => guiding.value ? "tour" : "chat");
let resize: {id:number; x:number; y:number; rect:DOMRect} | undefined;
function beginResize(event:PointerEvent) {
  if (event.button !== 0 || !box.value) return;
  resize = {id:event.pointerId, x:event.clientX, y:event.clientY, rect:box.value.getBoundingClientRect()};
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function resizeBy(rect:DOMRect, dx:number, dy:number) {
  // The available space ends at the current corner, even for a moved tour.
  const width = Math.min(rect.right - 16, Math.max(280, rect.width - dx));
  const height = Math.min(rect.bottom - 16, Math.max(guiding.value ? 132 : 240, rect.height - dy));
  sizes.value[mode.value] = {width:width+"px",height:height+"px"};
}
function dragResize(event:PointerEvent) {
  if (resize?.id === event.pointerId) resizeBy(resize.rect,event.clientX-resize.x,event.clientY-resize.y);
}
function resizeKey(event:KeyboardEvent) {
  if (!box.value) return;
  if (event.key === "Enter") sizes.value[mode.value] = undefined;
  if (!event.key.startsWith("Arrow")) return;
  event.preventDefault();
  resizeBy(box.value.getBoundingClientRect(),
    event.key === "ArrowRight" ? 20 : event.key === "ArrowLeft" ? -20 : 0,
    event.key === "ArrowDown" ? 20 : event.key === "ArrowUp" ? -20 : 0);
}
const error = ref("");
const log = ref<HTMLElement>();
const input = ref<HTMLTextAreaElement>();
const unread = ref(false);
const since = ref<string>();
let synced = false;
let receipts = false;
let sending = "";
let canInspect = false;
let receiptTimer:number;
function capture() {
  if (conversation && input.value) memory.capture(input.value);
}
function clearDraft() {
  draft.value = "";
  memory.update({text:"",start:0,end:0});
}
const recovery = ref("");
const state = ref({health:undefined as {state:string,port?:number}|undefined,supportsReplyContext:false,connected:false, agent:"", pane:"", messages:[] as any[]});
const manualCopy = ref(false);
const instructions = computed(()=>{
  const port = state.value.health?.port;
  if (!studio || state.value.connected || state.value.health?.state!=="offline" ||
      !port || !Number.isInteger(port) || port<1024 || port>65535 || port===7410) return "";
  return `Reconnect this agent to Blue Jay Studio on port ${port}. Check http://127.0.0.1:${port}/__bluejay/chat/health first. ` +
    "If the matching Studio still reports offline, attach this pane using the configured chat adapter. " +
    `For Herdr, run node chat/herdr/bridge.mjs ${port} in the background from the Blue Jay repository in this agent's pane. ` +
    "Verify ready and confirm the pane in Studio. Do not restart Studio or resend messages.";
});
async function copyInstructions() {
  const text = instructions.value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    if (instructions.value!==text) return;
    recovery.value = "Copied. Paste into the agent you want to connect.";
    manualCopy.value = false;
  } catch {
    if (instructions.value!==text) return;
    recovery.value = "Copy the text below and paste it into your agent.";
    manualCopy.value = true;
  }
}
watch(instructions,()=>{ manualCopy.value = false; recovery.value = ""; });
// Only show the exchange belonging to the current caption. The full
// conversation stays in the same channel, including previous tour steps.
const visibleMessages = computed(() => {
  const all = state.value.messages;
  if (!guiding.value) return all;
  return since.value ? all.slice(all.findIndex(m => m.id === since.value) + 1) : all;
});
watch([guiding, () => tour.index], () => {
  since.value = state.value.messages.at(-1)?.id;
  bottom();
});
let socket: WebSocket;
let retry: number;
function bottom() {
  nextTick(() => { if (log.value) log.value.scrollTop = log.value.scrollHeight; });
}
function reconnect() {
  if (socket.readyState===WebSocket.OPEN) {
    socket.send(JSON.stringify({type:"reconnect"}));
    recovery.value = instructions.value ? "Reconnect requested. If chat stays offline, paste the instructions into your agent." :
      "Reconnect requested. Waiting for the agent.";
  } else if (socket.readyState===WebSocket.CLOSED) {
    clearTimeout(retry);
    connect();
  }
}
function connect() {
  socket = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + (props.mode ? "/api/chat" : "/__bluejay/chat"));
  socket.onmessage = event => {
    const data = JSON.parse(event.data);
    if (data.error) {
      if (data.clientId && data.clientId===sending) {
        memory.reject(sending);
        showOutbox();
      }
      sending = "";
      error.value = data.error;
      return;
    }
    receipts = studio && !!data.conversation;
    canInspect = receipts && !!data.supportsInspection;
    if (sending && data.messages.some((m:any)=>m.clientId===sending)) sending = "";
    memory.merge(data);
    if (data.conversation && data.conversation!==conversation) {
      sending = "";
      if (conversation) previousGuide = guiding.value ?? tour.paused;
      conversation = data.conversation;
      draft.value = memory.draft.text ?? "";
      error.value = "";
      unread.value = false;
      nextTick(restoreFocus);
    }
    if (!synced && guiding.value) since.value = data.messages.at(-1)?.id;
    if (synced && !open.value && !guiding.value && data.messages.at(-1)?.from === "agent" &&
        data.messages.at(-1).id !== state.value.messages.at(-1)?.id) unread.value = true;
    synced = true;
    for (const message of data.messages) {
      if (message.from === "agent") {
        Object.assign(message, readInvitation(message.text));
        if (message.invitation) message.invitation.invitationId = message.id;
      } else if (!data.supportsReplyContext) {
        Object.assign(message, readQuote(message.text));
      }
    }
    if (data.connected) recovery.value = "";
    state.value = data;
    bottom();
  };
  socket.onclose = event => {
    if (event.code === 4001) return location.reload();
    sending = "";
    showOutbox();
    recovery.value = "";
    state.value.health = undefined;
    state.value.connected = false;
    retry = window.setTimeout(connect, 1500);
  };
}
function restoreFocus() {
  const {focus,start,end} = memory.draft;
  if (open.value && focus && input.value) {
    input.value.focus({preventScroll:true});
    input.value.setSelectionRange(start ?? draft.value.length,end ?? draft.value.length);
  }
}
onMounted(() => {
  window.addEventListener("pagehide",capture);
  connect();
});
onUnmounted(() => { window.removeEventListener("pagehide",capture); clearTimeout(receiptTimer); clearTimeout(retry); socket.onclose = null; socket.close(); });
// Fold the conversation without reconnecting the channel or discarding a draft.
watch(guiding, (guide, previous) => {
  if (guide) {
    if (!previous) returnToChat = open.value;
    open.value = false;
  } else if (previous && !tour.paused && returnToChat) {
    show();
  }
});
function show() {
  if (guiding.value) props.session.pause();
  open.value = true;
  unread.value = false;
  bottom();
  nextTick(() => input.value?.focus());
}
function send() {
  const text = draft.value.trim();
  if (sending || !text || !state.value.connected || socket.readyState !== WebSocket.OPEN) return;
  const location = window.bluejayNavigation?.read();
  // Snapshot before queueing. The tour may have advanced by delivery time.
  // A paused walkthrough belongs to the session that presented it.
  const active = guiding.value ?? tour.paused;
  const guide = active===previousGuide ? null : active;
  const step = guide?.steps[tour.index];
  const selected = location?.selected ?? (step && step.page === location?.page ? step.selected : undefined);
  const context:ReplyContext = {};
  if (guide && step && (guiding.value || step.page === location?.page)) {
    context.walkthrough = {
      invitationId:guide.invitationId, title:guide.title, step:tour.index+1, total:guide.steps.length,
      page:step.page, target:step.selected, caption:step.label,
    };
  }
  const last = visibleMessages.value.at(-1);
  if (last?.from === "agent" && (!tour.paused || last.id !== guide?.invitationId)) {
    context.message = {id:last.id,quote:last.text.slice(0,600)};
  }
  if (selected) {
    const target = document.querySelector('[data-bj="'+CSS.escape(selected)+'"]');
    const label = pointLabel(target);
    if (label) context.targetLabel = label.slice(0,300);
  }
  const payload = {page:location?.page ?? "", selected};
  if (state.value.supportsReplyContext) {
    if (receipts) return dispatch({...payload,text,context},true);
    socket.send(JSON.stringify({...payload,text,context,conversation}));
  } else {
    const body = Object.keys(context).length ? quoteReply(context,text) : text;
    if (body.length > 4000) {
      error.value = "This preview needs a shorter message to include the quote. Your draft is saved here.";
      return;
    }
    socket.send(JSON.stringify({...payload,text:body}));
  }
  error.value = "";
  clearDraft();
}
function showOutbox() {
  if (!receipts) return;
  const ids = new Set(memory.draft.outbox?.map(m=>m.clientId));
  const data = {conversation,messages:state.value.messages.filter(m=>!ids.has(m.clientId))};
  memory.merge(data);
  state.value.messages = data.messages;
  bottom();
}
async function dispatch({page,selected,text,context}:any, clear=false) {
  if (!receipts || sending || !state.value.connected || socket.readyState!==WebSocket.OPEN) return;
  sending = crypto.randomUUID();
  const request = {page,selected,text,context,clientId:sending,conversation};
  memory.record(request,clear);
  if (clear) draft.value = "";
  error.value = "";
  clearTimeout(receiptTimer);
  receiptTimer = window.setTimeout(()=>{
    if (sending===request.clientId) {
      sending = "";
      showOutbox();
    }
  },10000);
  try {
    const target = clear && canInspect && selected && document.querySelector(
      '[data-picked][data-bj="'+CSS.escape(selected)+'"]');
    const capture = target ? captureSelection(target) : undefined;
    const selection = capture && {...capture,image:await capture.image};
    if (sending!==request.clientId || conversation!==request.conversation) return;
    socket.send(JSON.stringify({...request,selection}));
  }
  catch {
    memory.reject(sending);
    sending = "";
    showOutbox();
  }
}
</script>

<template>
  <button v-if="!open && !guiding" class="launch" :aria-description="studio && !state.connected ? 'Chat offline' : undefined" @click="show" aria-live="polite">
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
      <path d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8l-6 4v-5a3 3 0 0 1-1-2V7a3 3 0 0 1 3-3Z"/>
      <path d="M8 11h.1m3.9 0h.1m3.9 0h.1" />
    </svg>
    {{ tour.paused ? 'Chat · Tour paused' : props.mode === 'assistant' ? 'Assistant' : props.mode === 'developer' ? 'Developer chat' : 'Chat' }}
    <span v-if="studio && !state.connected" class="offline" aria-hidden="true">Offline</span>
    <i v-if="unread" aria-label="New message"></i>
  </button>
  <component v-else :is="guiding ? TourCallout : 'div'" :key="guiding ? 'caption' : 'conversation'">
    <div ref="box" class="chat-box" :style="sizes[mode]" :class="{compact:guiding, sized:sizes[mode]}" @keydown.esc.stop="guiding ? session.close() : open = false">
      <button class="resize" aria-label="Resize chat" title="Drag to resize · double-click to reset"
              @pointerdown.prevent="beginResize" @pointermove="dragResize" @lostpointercapture="resize = undefined"
              @keydown="resizeKey" @dblclick="sizes[mode] = undefined">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M2 9 9 2M3 14 14 3"/>
        </svg>
      </button>
      <template v-if="guiding">
        <div class="top" :title="guiding.title">
          <button class="grip" aria-label="Move chat" title="Drag to move · double-click to reset">
            <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden="true">
              <circle v-for="n in 6" :key="n" :cx="n%2 ? 4 : 10" :cy="3+6*Math.floor((n-1)/2)" r="1.5"/>
            </svg>
          </button>
          <button class="expand" aria-label="Open conversation" title="Open conversation" @click="show">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8l-6 4v-5a3 3 0 0 1-1-2V7a3 3 0 0 1 3-3Z"/>
            </svg>
            Chat
          </button>
          <span v-if="guiding.steps.length > 1">{{ tour.index+1 }} / {{ guiding.steps.length }}</span>
          <button class="exit" aria-label="Close" @click="session.close()">×</button>
        </div>
        <div class="caption" aria-live="polite">{{ guiding.steps[tour.index].label }}</div>
        <p v-if="tour.error" role="alert">{{tour.error}}</p>
      </template>
      <div v-else class="title">
        <strong>{{ state.connected ? [state.agent, state.pane].filter(Boolean).join(' · ') : 'Disconnected' }}</strong>
        <button class="collapse" aria-label="Minimize chat" title="Minimize chat" @click="open = false">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 6 6 6 6-6M6 12l6 6 6-6" />
          </svg>
        </button>
      </div>
      <div v-if="!guiding && studio && !state.connected" class="recovery" role="status">
        <span>{{ recovery || (state.health?.state === 'unavailable' ? 'Agent unavailable.' :
          state.health?.state === 'stale' ? 'Agent stopped responding.' :
          instructions ? 'No agent connected. Paste the instructions into your agent if chat stays offline.' : 'Chat offline.') }}</span>
        <button type="button" @click="reconnect">Reconnect</button>
        <button v-if="instructions" type="button" @click="copyInstructions">Copy reconnection instructions</button>
        <input v-if="manualCopy && instructions" readonly aria-label="Reconnection instructions"
               :value="instructions" @focus="($event.target as HTMLInputElement).select()">
      </div>
      <div v-if="!guiding || visibleMessages.length" class="log" ref="log" role="log">
        <p v-if="!state.connected && !studio">Waiting for a chat provider to connect.</p>
        <p v-else-if="state.connected && !state.messages.length">Ask about this view. Shift-click a widget to include it.</p>
        <div v-if="example && !guiding && !tour.paused" class="message agent">
          <div>{{ example.title }}</div>
          <button class="start" @click="session.present(example)">Walk me through</button>
        </div>
        <div v-for="m in visibleMessages" :key="m.id" class="message" :class="m.from">
          <blockquote v-if="!guiding && m.context?.walkthrough">
            <strong>{{ m.context.walkthrough.title }} · {{ m.context.walkthrough.step }}/{{ m.context.walkthrough.total }}</strong>
            <div>{{ m.context.walkthrough.caption }}</div>
            <span>{{ m.context.walkthrough.page }}<template v-if="m.context.walkthrough.target"> · {{ m.context.walkthrough.target }}</template></span>
          </blockquote>
          <blockquote v-if="!guiding && m.context?.message">
            <div>{{ m.context.message.quote }}</div>
          </blockquote>
          <div>{{ m.text }}</div>
          <div v-if="m.invitation" class="invitation">
            <strong>{{ m.invitation.title }}</strong>
            <button :disabled="tour.busy" @click="session.present(m.invitation)">
              Start walkthrough
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M4 2l9 6-9 6z"/>
              </svg>
            </button>
          </div>
          <template v-if="m.delivery">
            <span>{{ m.delivery==="unsent" ? "Not sent" : "Delivery unknown · Check the agent before resending." }}</span>
            <button v-if="receipts" type="button" :disabled="!state.connected" @click="dispatch(m)">Resend</button>
          </template>
          <span v-else-if="m.status" :title="m.context?.targetLabel">{{ m.status }} {{ m.detail }} {{ m.selected ? ' · ' + (m.context?.targetLabel || m.selected) : '' }}</span>
        </div>
      </div>
      <div v-if="tour.paused" class="resume">
        <div><strong>{{ tour.paused.title }}</strong>
          <span>Paused · {{ tour.index + 1 }}/{{ tour.paused.steps.length }}</span>
        </div>
        <button @click="session.resume(currentPage())">Continue tour</button>
        <button @click="session.close()">End tour</button>
      </div>
      <p v-if="error" role="alert">{{error}}</p>
      <form @submit.prevent="send">
        <textarea v-model="draft" ref="input" @input="capture" @select="capture" @focus="capture" @keyup="capture" @click="capture" aria-label="Message" :rows="guiding ? 1 : 2" maxlength="4000"
          :placeholder="guiding ? (state.connected ? 'Ask me…' : 'Chat disconnected') : 'Message your agent…'" :disabled="!state.connected && (!studio || synced)"
          @keydown.enter.exact="e => { if (!e.isComposing) { e.preventDefault(); send(); } }"></textarea>
        <button v-if="!guiding || draft.trim()" type="submit" :disabled="!state.connected || !draft.trim()">Send</button>
        <template v-if="guiding">
          <button v-if="tour.index" class="back" type="button" aria-label="Back" :disabled="tour.busy" @click="session.move(tour.index-1)">←</button>
          <button v-if="tour.index+1 < guiding.steps.length" type="button" :disabled="tour.busy" @click="session.move(tour.index+1)">Next</button>
          <button v-else type="button" @click="session.close()">Finish</button>
        </template>
      </form>
    </div>
  </component>
</template>

<style scoped>
button { background: var(--chat-panel,white); color: var(--accent); font: inherit; font-weight: 600; border: 1px solid var(--line); cursor:pointer; padding:8px 12px; border-radius:12px }
.launch { display:flex; align-items:center; gap:8px; border-radius:22px; padding:10px 16px }

.offline { background:#fde6dd; color:#842c10; padding:2px 7px; border-radius:1em; font-size:12px }
.recovery { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:8px 12px; border-bottom:1px solid var(--line); font-size:14px }
.recovery input { width:100%; padding:8px; box-sizing:border-box }
.launch i { background:#ed8235; width:8px; height:8px; border-radius:50% }
.invitation { display:grid; justify-items:start; gap:8px; margin-top:10px; padding-top:10px; border-top:1px solid var(--line) }
.invitation button { display:flex; align-items:center; gap:8px; background:var(--accent); color:var(--chat-on-accent,white); border:0 }
.start { margin-top:8px }
.resume { display:flex; align-items:center; flex-wrap:wrap; gap:6px; background:var(--chat-message,#f1f4f8); padding:10px; border-radius:12px }
.resume > div { flex:1 0 130px; overflow-wrap:anywhere }
.resume span { display:block }
.resume button:first-of-type { background:var(--accent); color:var(--chat-on-accent,white) }
.collapse { display:grid; place-items:center; padding:8px; border:0; color:var(--muted) }
.collapse:hover { background:var(--chat-hover,#edf1f6); color:var(--accent) }
.launch, .chat-box { box-shadow: 0 5px 26px #12213b26 }
.chat-box { position:absolute; right:0; bottom:0; background:var(--chat-panel,white); border:1px solid var(--line); border-radius:16px; width:min(570px, 100vw - 32px); max-height:calc(100dvh - 32px); display:flex; flex-direction:column; overflow:auto; padding:14px; gap:10px }
.title, form { display:flex; align-items:center; justify-content:space-between; gap:8px }
.log { min-height:80px; height:min(350px, 48dvh); overflow:auto; overscroll-behavior:contain }
.message { white-space:pre-wrap; overflow-wrap:anywhere; margin:8px 0; border-radius:12px; padding:10px 12px; background:var(--chat-message,#f1f4f8); width:fit-content; max-width:94% }
blockquote { margin:0 0 8px; border-left:3px solid var(--accent); padding:5px 9px; background:var(--chat-input,#ffffff96); font-size:13px; color:var(--chat-text,#354666); border-radius:0 8px 8px 0 }
blockquote strong { display:block; font-size:12px; margin-bottom:3px }
.you { margin-left:auto; background:var(--chat-own,#e4edff) }
span, p { color:var(--muted); font-size:12px }
textarea { color:var(--chat-text,CanvasText); background:var(--chat-input,Canvas); resize:vertical; padding:9px; font:inherit; flex:1; min-width:0; border-radius:10px; border:1px solid var(--line) }
form button { color:var(--chat-on-accent,white); background:var(--accent) }
button:disabled { opacity:.55; cursor:default }
.compact { position:relative; inset:auto; width:min(368px, 100vw - 32px); padding:10px 14px 14px; gap:9px; border:1px solid var(--accent); border-radius:18px; box-shadow:0 8px 32px #12213b29 }
.top, .top button { display:flex; align-items:center; gap:6px }
.top button { border:0; padding:4px; background:transparent }
.top .grip { cursor:grab; color:var(--muted); touch-action:none }
.top .grip:active { cursor:grabbing }
.top .exit { margin-left:auto; font-size:21px; line-height:1; color:var(--muted) }
.caption { font-size:15px; line-height:1.45; overflow-wrap:anywhere; max-height:26dvh; overflow:auto; flex-shrink:0 }
.compact .log { min-height:0; height:auto; max-height:20dvh; border-top:1px solid var(--line) }
.compact form { gap:5px; flex-shrink:0 }
.compact .top { flex-shrink:0 }
.compact form button { padding:8px 10px }
.compact textarea { resize:none; max-height:15dvh; field-sizing:content }
.compact .back { background:var(--chat-hover,#edf2f7); color:var(--accent) }
.chat-box { max-width:calc(100vw - 32px) }
.resize { position:absolute; top:0; left:0; z-index:1; display:grid; place-items:center; width:27px; height:27px; padding:0; border:0; background:transparent; color:var(--muted); cursor:nwse-resize; touch-action:none; user-select:none }
.resize:hover, .resize:focus-visible { color:var(--accent); background:var(--chat-hover,#edf1f6) }
.title, .top { padding-left:14px }
.sized .log { flex:1; height:auto; max-height:none; min-height:40px }
.sized .caption { flex:0 1 auto; min-height:22px; max-height:none }
.sized form { margin-top:auto }
</style>
