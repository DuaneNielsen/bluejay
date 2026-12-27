<script setup>
import { ref, nextTick } from "vue";
import { Landing } from "@bluejay/site";
import { experiment } from "./onboarding.js";
import { birds } from "./birds.js";
import Coast from "./Coast.vue";
import BirdPlate from "./BirdPlate.vue";

defineProps(["account"]);
const answer = ref("");
const choices = ref();
async function choose(name,interact) {
  answer.value = name;
  interact();
  await nextTick();
  choices.value.scrollIntoView({block:"nearest"});
}
const coast = experiment.variant === "A";
const correct = coast ? "Common murre" : "Tufted puffin";
</script>
<template>
  <Landing :experiment="experiment" v-slot="{interact}" data-bj="survey" aria-label="Oregon coast survey" data-source="reference/PublicSurvey.vue">
    <div class="scene" :class="{portrait:!coast}">
      <Coast v-if="coast"/>
      <BirdPlate v-else :bird="birds[2]" aria-label="A black seabird with golden plumes and a bright orange bill"/>
      <div class="title">
        <h1><small>Oregon coast</small>Birds of Oregon</h1>
        <p>{{ coast ? 'Three headlands. One morning. Which species made up most of the 67 birds we counted?' : 'A flash of orange on the cliffs at Haystack Rock. Can you name this seabird?' }}</p>
      </div>
    </div>
    <div class="quiz">
      <div class="choices" role="group" aria-label="Choose a species">
        <button v-for="bird in birds" :key="bird.id" :data-bj="'answer-'+bird.id" :aria-pressed="bird.name===answer"
          @click="choose(bird.name,interact)">{{ bird.name }}</button>
      </div>
      <div aria-live="polite">
        <p v-if="answer"><strong>{{ answer===correct ? 'Exactly!' : 'Good guess!' }}</strong>
          {{ coast ? 'Common murres were the largest flock, with 42 of the 67 birds.' : 'The golden tufts and orange bill give away the tufted puffin.' }}</p>
      </div>
      <p v-if="answer">Filter sightings by species and site with a demo Reader profile.</p>
      <div class="links" ref="choices">
        <a v-if="answer && account" class="primary" href="#demo-setup" data-bj="preview-setup">Preview demo setup →</a>
        <a v-else-if="answer" class="primary" href="#signup" data-bj="join-survey">Create demo profile →</a>
        <a href="/apps/field-guide/" data-bj="browse-guide">{{ answer ? 'Browse as guest →' : 'Browse field guide →' }}</a>
        <a v-if="!answer" href="#sightings" data-bj="records">View sightings →</a>
      </div>
    </div>
  </Landing>
</template>
<style scoped>
.scene { display:grid; position:relative; isolation:isolate; overflow:hidden; border-radius:22px 22px 0 0; background:#d4eae6 }
.scene svg { position:absolute; inset:0; width:100%; height:100%; z-index:-1 }
.title { padding:clamp(24px,5vw,54px); background:linear-gradient(90deg,#d4eae6 30%,transparent 78%) }
.title small { font-family:system-ui; margin-bottom:16px; text-transform:uppercase; letter-spacing:.18em; font-size:13px; font-weight:750; color:#225956 }
.title h1 { font:normal clamp(36px,6vw,68px)/1 Georgia,serif; letter-spacing:-.045em; margin:0 0 16px }
.title p { max-width:min(360px,50%); margin:0; font-size:18px; line-height:1.45 }
.portrait { background:#f6e4c8; color:#342b2b }
.portrait .title { background:none }
.portrait small { color:#88412c }
.portrait svg { top:auto; left:auto; width:51%; height:auto }
.quiz { background:white; border:1px solid var(--line); border-radius:0 0 22px 22px; padding:22px clamp(20px,5vw,54px) }
.choices { display:flex; flex-wrap:wrap; gap:8px }
.choices button { flex:auto }
.choices button[aria-pressed=true] { background:var(--accent); color:white }
.links { scroll-margin-bottom:100px; display:flex; align-items:center; flex-wrap:wrap; gap:12px 22px; margin-top:18px }
.quiz p { line-height:1.5 }
@media(max-width:740px) {
  .title { padding-bottom:155px; background:none }
  .title p { max-width:none; font-size:16px }
  .scene svg { top:auto; height:145px; width:100% }
  .choices { display:grid; grid-template-columns:1fr }
}
</style>
