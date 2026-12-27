<script setup>
import { onMounted } from "vue";
const props = defineProps(["experiment"]);
onMounted(()=>props.experiment.track("visit"));
function interact() { return props.experiment.track("interaction"); }
</script>

<template>
  <section :data-variant="experiment.variant">
    <p v-if="experiment.preview">Preview {{ experiment.variant }} · Excluded from results · <a href="/">Exit preview</a></p>
    <slot :variant="experiment.variant" :interact="interact"/>
  </section>
</template>
