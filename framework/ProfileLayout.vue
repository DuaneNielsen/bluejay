<script setup>
import Avatar from "./Avatar.vue";
defineProps(["account","sections","current"]);
</script>
<template>
  <div class="settings">
    <aside data-bj="profile-sidebar" aria-label="Account settings">
      <div class="person" v-if="account">
        <Avatar :name="account.name" :photo="account.avatar"/>
        <div><strong>{{ account.name }}</strong><small>{{ account.role }}</small></div>
      </div>
      <nav aria-label="Profile sections">
        <a v-for="item in sections" :key="item.id" :href="'#'+item.id" :data-bj="'settings-'+item.id"
           :aria-current="current===item.id ? 'page' : undefined">{{ item.label }}</a>
      </nav>
    </aside>
    <div class="content"><slot/></div>
  </div>
</template>
<style scoped>
.settings { display:grid; grid-template-columns:220px minmax(0,1fr); background:white; border:1px solid var(--line); border-radius:16px }
aside { align-self:start; position:sticky; top:16px; padding:10px; max-height:calc(100dvh - 32px); overflow:auto }
.content { padding-left:1px }
.person { display:flex; align-items:center; gap:12px; padding:8px 6px 18px; margin-bottom:12px; border-bottom:1px solid var(--line); overflow-wrap:anywhere }
.settings nav { display:grid; gap:4px; width:100%; min-height:0; padding:0 }
nav a { display:block; padding:10px 12px; border-radius:9px; background:#f8fbfa; box-shadow:inset 0 0 0 1px #e9f0ee; color:inherit; overflow-wrap:anywhere }
nav a:hover { background:#f1f7f6; text-decoration:none }
nav a[aria-current] { background:#e2efec; box-shadow:inset 0 0 0 1px #c6e1db; color:var(--accent) }
.content :deep(.panel) { max-width:none; padding:clamp(16px,3vw,28px); border:0; border-radius:0 16px 16px 0 }
.content :deep(.row) { padding-block:10px }
@media(max-width:700px) {
  .settings { grid-template-columns:clamp(108px,28vw,180px) minmax(0,1fr) }
  aside { padding:5px }
  .person { display:none }
  nav a { font-size:14px; padding:10px 6px }
  .content :deep(.panel) { padding:16px }
  .content :deep(.row) { flex-wrap:wrap }
}
@media(max-width:460px) {
  nav a { font-size:13px; padding:10px 4px }
  .content :deep(.panel) { padding:12px }
  .content :deep(h1) { font-size:21px }
}
</style>
