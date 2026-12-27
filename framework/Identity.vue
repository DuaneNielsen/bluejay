<script setup>
import { ref } from "vue";
import { request } from "./api.ts";
const props = defineProps(["options","register","destination"]);
const emailMode = ref(false);
const name = ref("");
const email = ref("");
const password = ref("");
const confirmation = ref("");
const busy = ref(false);
const error = ref("");
function sample(demo) {
  emailMode.value = true;
  email.value = demo.email;
  password.value = demo.password;
  error.value = "";
}
async function submit(provider) {
  if (busy.value) return;
  error.value = "";
  if (!provider && props.register && password.value !== confirmation.value) {
    error.value = "Passwords do not match.";
    return;
  }
  busy.value = true;
  try {
    if (provider) await request("demo-sso","POST",{provider});
    else await request(props.register ? "register" : "session","POST",
      {email:email.value,password:password.value,name:name.value});
    const next = props.register ? (await props.options.afterRegister?.()) ?? "#profile" : props.destination;
    history.replaceState(null,"",next);
    location.reload();
  } catch (e) {
    error.value = e.message;
  } finally { busy.value = false; }
}
</script>

<template>
  <section class="panel narrow" :data-bj="register ? 'registration' : 'login'" :aria-label="register ? 'Sign up' : 'Sign in'">
    <small v-if="options.demos">Local demo · Sample accounts only</small>
    <h1>{{ register ? 'Join' : 'Sign in to' }} {{ options.title }}</h1>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="options.identity">
      <a v-for="provider in options.identity.providers" :key="provider.name" class="provider" :href="provider.url"
        :data-bj="'sso-'+provider.name.toLowerCase()">Continue with {{ provider.name }}</a>
      <a class="primary" :href="register ? options.identity.signUp : options.identity.signIn">Continue to {{ register ? 'sign up' : 'sign in' }}</a>
    </template>
    <template v-else>
      <template v-if="!emailMode && options.demoProviders?.length">
        <p>Preview single sign-on with a sample Reader. No external account is connected.</p>
        <button v-for="provider in options.demoProviders" :key="provider" class="provider"
          :data-bj="'sso-'+provider.toLowerCase()" :aria-label="'Continue with '+provider"
          :disabled="busy" @click="submit(provider)">
          <span aria-hidden="true" :class="provider">{{ provider === 'GitHub' ? 'GH' : provider[0] }}</span>
          Continue with {{ provider }}
        </button>
        <div class="or">or</div>
        <button class="provider email" data-bj="use-email" @click="emailMode=true">Continue with email</button>
      </template>
      <form v-else data-bj="email-form" @submit.prevent="submit()">
        <p v-if="register && options.demos">Create a local Reader profile. Use a made-up email and a unique test password. Profiles reset on server restart.</p>
        <label v-if="register" data-bj="display-name">Display name<input v-model.trim="name" autocomplete="nickname" maxlength="60" required></label>
        <label data-bj="email">Email<input type="email" v-model.trim="email" autocomplete="username" required></label>
        <label data-bj="password">Password<input type="password" v-model="password" :autocomplete="register ? 'new-password' : 'current-password'" :minlength="register ? 10 : 1" maxlength="128" required></label>
        <template v-if="register">
          <small>Use at least 10 characters.</small>
          <label data-bj="confirm-password">Confirm password<input type="password" v-model="confirmation" autocomplete="new-password" maxlength="128" required></label>
        </template>
        <button class="primary" :disabled="busy">{{ register ? 'Create account' : 'Sign in' }}</button>
        <button v-if="options.demoProviders?.length" type="button" @click="emailMode=false;error='';password='';confirmation=''">Other options</button>
      </form>
      <p><a :href="register ? '#login' : '#signup'">{{ register ? 'Already registered? Sign in' : 'Create an account' }}</a></p>
      <div v-if="options.demos && !register" class="demo" data-bj="demo-roles">
        <small>Try a demo role</small>
        <button v-for="demo in options.demos" :key="demo.email" @click="sample(demo)">{{ demo.role }}</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.bj-site .provider { position:relative; display:block; padding:12px 36px; width:100%; text-align:center; margin:9px 0; background:white; color:inherit; border:1px solid #c5d6d4 }
.provider span { position:absolute; left:14px; font-weight:800; font-size:15px }
.Google { color:#2764c5 }
.Microsoft { color:#18774a }
.bj-site .email { background:var(--accent); color:white }
.or { display:flex; align-items:center; gap:12px; color:var(--muted) }
.or::before,.or::after { content:""; height:1px; background:var(--line); flex:1 }
.demo small, form small { margin-bottom:8px }
form button { margin:0 6px 6px 0 }
</style>
