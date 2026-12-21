<script setup>
import {computed,ref,watch} from "vue";
const props=defineProps(["name","photo"]);
const failed=ref(false);
watch(()=>props.photo,()=>failed.value=false);
const initials=computed(()=>(props.name||"").trim().split(/\s+/).slice(0,2).map(n=>Array.from(n)[0]).join(""));
</script>
<template>
  <span class="avatar" aria-hidden="true">
    <img v-if="photo && !failed" :key="photo" :src="photo" alt="" referrerpolicy="no-referrer" @error="failed=true">
    <template v-else-if="initials">{{ initials }}</template>
    <svg v-else width="75%" height="75%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
      <circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>
    </svg>
  </span>
</template>
<style scoped>
.avatar { flex:none; display:grid; place-items:center; width:var(--size,40px); height:var(--size,40px); border-radius:50%; background:#d5ede6; color:var(--accent); font-weight:700; overflow:hidden }
img { width:100%; height:100%; object-fit:cover }
</style>
