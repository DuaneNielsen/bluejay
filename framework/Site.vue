<script setup>
import AppsMenu from "./AppsMenu.vue";
import Avatar from "./Avatar.vue";
import AvatarPicker from "./AvatarPicker.vue";
import { computed, ref, watch, onMounted, onUnmounted } from "vue";
import { request } from "./api.ts";
import Identity from "./Identity.vue";
import Compare from "./Compare.vue";
import Marketplace from "./Marketplace.vue";
import McpSetup from "./McpSetup.vue";
import ProfileLayout from "./ProfileLayout.vue";
import Tokens from "./Tokens.vue";
import "./site.css";

const props = defineProps(["options","page","account","initialError","studio"]);
const route = computed(() => props.page.value);
const sections = [
  {id:"profile",label:"Personal details"},
  {id:"permissions",label:"Permissions"},
  {id:"tokens",label:"API keys"},
  ...(props.options.profileSections ?? []).filter(item=>!item.developerOnly || props.account?.chat==="developer"),
];
const current = computed(() => sections.find(item => item.id === route.value)
  ?? (["login","signup"].includes(route.value) ? sections[0] : undefined));
const content = computed(() => props.options.apps?.find(app => app.page === route.value)?.component ?? props.options.content);
const home = "#" + props.options.pages[0];
const siteHome = location.pathname !== "/" && props.options.apps?.some(app => app.path === "/") ? "/" : home;

const busy = ref(false);
const error = ref(props.initialError);
const menu = ref();
const destination = ref(home);
const register = computed(() => route.value === "signup");
const displayName = ref(props.account?.name ?? "");
const avatar = ref(props.account?.avatar ?? null);
const processing = ref(false);
const changedPhoto = computed(() => avatar.value !== (props.account?.avatar ?? null));
const saved = ref(false);
const signIn = props.options.identity?.providers?.length ? "#login" : props.options.identity?.signIn ?? "#login";
const signUp = props.options.identity?.providers?.length ? "#signup" : props.options.identity?.signUp ?? "#signup";
async function saveProfile() {
  if (processing.value || busy.value) return;
  busy.value = true;
  error.value = "";
  saved.value = false;
  try {
    const user = await request("profile","PATCH",{name:displayName.value,avatar:changedPhoto.value ? avatar.value : undefined});
    props.account.name = displayName.value = user.name;
    if (changedPhoto.value && !("avatar" in user)) throw Error("This server does not yet support profile pictures.");
    props.account.avatar = avatar.value = user.avatar ?? null;
    saved.value = true;
  } catch (e) {
    if (e.status === 401) return reload();
    error.value = e.message;
  } finally { busy.value = false; }
}
function reload() { location.reload(); }
function dismiss(event) {
  if (menu.value && !menu.value.contains(event.target)) menu.value.open = false;
}
watch(route, (page,previous) => {
  if (menu.value) menu.value.open = false;
  if (page === "login" && previous !== "signup") destination.value = "#"+previous;
  error.value = "";
  saved.value = false;
  avatar.value = props.account?.avatar ?? null;
  displayName.value = props.account?.name ?? "";
});
async function session(method) {
  busy.value = true;
  error.value = "";
  try {
    await request("session",method);
    history.replaceState(null,"",home);
    location.reload();
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
onMounted(() => document.addEventListener("click",dismiss));
onUnmounted(() => document.removeEventListener("click",dismiss));
</script>

<template>
  <div class="bj-site">
    <header data-bj="title-bar" data-source="framework/Site.vue" aria-label="Site title bar">
      <nav>
        <a class="brand" data-bj-whole :href="siteHome" data-bj="site-title" data-source="framework/Site.vue"
           :aria-label="studio ? options.title + ' Studio' : options.title"><span aria-hidden="true">◩</span>{{ options.title }}<small v-if="studio">Studio</small></a>
        <a href="#mcp" data-bj="mcp-setup">MCP setup</a>
        <AppsMenu v-if="options.apps" :apps="options.apps"/>
        <details v-if="account" ref="menu" @keydown.esc="menu.open=false">
          <summary data-bj="account" aria-label="Profile menu"><Avatar style="--size:42px" :name="account.name" :photo="account.avatar"/></summary>
          <div class="menu">
            <strong>{{ account.name }}</strong><small>{{ account.role }} · {{ account.email }}</small>
            <a href="#profile">Your profile</a>
            <a href="#tokens">API keys</a>
            <a v-if="account.chat === 'developer'" href="#compare">Compare designs</a>
            <a href="#mcp">MCP setup</a>
            <button :disabled="busy" @click="session('DELETE')">Sign out</button>
          </div>
        </details>
        <template v-else>
          <a :href="signIn" data-bj="signin">Sign in</a>
          <a :href="signUp" class="primary signup" data-bj="signup">Sign up</a>
        </template>
      </nav>
    </header>
    <main>
      <p v-if="error" role="alert">{{ error }}</p>
      <Marketplace v-if="route === 'marketplace'" :plugins="options.plugins" :title="options.title"/>
      <McpSetup v-else-if="route === 'mcp'" :options="options"/>
      <Identity v-else-if="(route === 'login' || register) && !account" :key="route"
        :options="options" :register="register" :destination="destination"/>
      <section v-else-if="route === 'compare'" class="panel" data-bj="compare">
        <h1>Compare designs</h1>
        <Compare v-if="account?.chat === 'developer'" />
        <p v-else>Only developers can launch previews.</p>
      </section>
      <ProfileLayout v-else-if="current" :sections="sections" :current="current.id" :account="account">
        <section v-if="current.id === 'tokens'" data-bj="access" aria-label="API key access" class="panel">
          <h1>API keys</h1>
          <a v-if="!account" :href="signIn">Sign in to manage keys</a>
          <p v-else-if="!account.canIssue">Your {{ account.role }} role can view records. Only developers can issue keys.</p>
          <Tokens v-else @expired="reload()" />
        </section>
        <section v-else-if="!account" class="panel" data-bj="profile">
          <h1>Your profile</h1>
          <a :href="signIn">Sign in to view your profile</a>
        </section>
        <section v-else-if="current.id === 'profile'" class="panel" data-bj="profile" aria-label="Personal details">
          <small>Your profile</small>
          <h1>Personal details</h1>
          <form @submit.prevent="saveProfile">
            <AvatarPicker :name="displayName || account.name" v-model="avatar" :disabled="busy || processing"
              @processing="processing=$event" @update:model-value="saved=false"/>
            <label>Display name<input v-model.trim="displayName" required maxlength="60" @input="saved=false"></label>
            <p data-bj="profile-email"><small>Email address</small>{{ account.email }}</p>
            <button class="primary" :disabled="busy || processing || !displayName || (!changedPhoto && displayName===account.name)">Save profile</button>
            <span v-if="saved" role="status">Profile saved</span>
          </form>
        </section>
        <section v-else-if="current.id === 'permissions'" class="panel" data-bj="permissions" aria-label="Permissions">
          <small>Your profile</small>
          <h1>Permissions</h1>
          <div class="row"><span>Role</span><strong>{{ account.role }}</strong></div>
          <div class="row"><span>Chat access</span><strong>{{ account.chat ?? "None" }}</strong></div>
          <div class="row"><span>API key management</span><strong>{{ account.canIssue ? "Allowed" : "Unavailable" }}</strong></div>
          <div class="row"><span>Design comparisons</span><strong>{{ account.chat === "developer" ? "Allowed" : "Unavailable" }}</strong></div>
        </section>
        <component v-else :is="current.component" :key="current.id" :account="account" @expired="reload()"/>
      </ProfileLayout>
      <component v-else :is="content" :sign-in="signIn" :page="route" :account="account" @expired="reload()"/>
    </main>
  </div>
</template>
