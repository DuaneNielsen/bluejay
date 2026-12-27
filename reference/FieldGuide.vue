<script setup>
import BirdPlate from "./BirdPlate.vue";
defineOptions({inheritAttrs:false});
import { birds } from "./birds.js";
</script>

<template>
  <section class="guide" data-bj="field-guide" aria-label="Field guide">
    <small>Oregon coast &nbsp; / &nbsp; Seabirds</small>
    <h1>Field guide</h1>
    <p>Compare the bills and head markings of three adults in breeding plumage.</p>
    <div class="plates">
      <article v-for="bird in birds" :key="bird.id" :data-bj="bird.id" :aria-label="bird.name" data-source="reference/FieldGuide.vue">
        <BirdPlate :bird="bird"/>
        <div class="notes">
          <h2>{{ bird.name }}</h2>
          <i>{{ bird.scientific }}</i>
          <strong>{{ bird.mark }}</strong>
          <p>{{ bird.detail }}</p>
          <a class="sightings" :data-bj="bird.id+'-sightings'" :aria-label="'View sightings for '+bird.name"
             :href="'/apps/sightings/?species='+encodeURIComponent(bird.name)">View sightings →</a>
          <a class="source" :href="'https://www.allaboutbirds.org/guide/'+bird.guide+'/id'"
             :aria-label="'Cornell Lab photos of '+bird.name" target="_blank" rel="noopener">Cornell Lab photos ↗</a>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.guide small { text-transform:uppercase; letter-spacing:.14em; font-size:12px; font-weight:700 }
.guide h1 { font:normal clamp(38px,6vw,58px)/1.1 Georgia,serif; letter-spacing:-.04em; margin:8px 0 }
.guide p { line-height:1.5; margin:0 0 20px; color:var(--muted) }
.plates { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px }
article { display:flex; flex-direction:column; background:white; border:1px solid var(--line); border-radius:18px }
svg { width:100%; display:block; border-radius:17px 17px 0 0 }
.notes { display:flex; flex:1; flex-direction:column; align-items:start; padding:20px }
.guide h2 { margin:0 0 4px; font-size:22px; letter-spacing:-.03em }
.notes i { font:italic 16px Georgia,serif; color:var(--muted) }
.notes strong { line-height:1.4; margin:18px 0 8px }
.notes p { font-size:15px }
.sightings { margin-top:auto; padding:10px 0 }
.source { color:var(--muted); font-size:14px; font-weight:500; text-decoration:underline; text-underline-offset:3px; padding:6px 0 }
@media(max-width:760px) {
  .plates { grid-template-columns:1fr }
  article { display:grid; grid-template-columns:36% 1fr; align-items:start }
  svg { border-radius:14px; margin:14px 0 0 14px; width:calc(100% - 14px) }
  .notes { padding:16px }
}
@media(max-width:500px) {
  article { display:flex }
  svg { width:100%; margin:0; border-radius:17px 17px 0 0 }
}
</style>
