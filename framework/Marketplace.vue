<script setup>
import Commands from "./Commands.vue";
defineEmits(["installCopied"]);
defineProps(["plugins","title","embedded"]);
</script>
<template>
  <section :class="{panel:!embedded}" data-bj="marketplace" aria-label="Plugin marketplace">
    <h1 v-if="!embedded">Plugin marketplace</h1>
    <article v-for="plugin in plugins" :key="plugin.id" :data-bj="'plugin-'+plugin.id" :aria-label="plugin.title">
      <h2>{{ plugin.title }}</h2>
      <template v-if="plugin.marketplace">
        <Commands label="Get the marketplace" :commands="plugin.marketplace" :key="plugin.client+'-market'"/>
        <Commands @copied="$emit('installCopied')" label="Install the plugin" :commands="plugin.commands" :key="plugin.client+'-install'"/>
      </template>
      <template v-else>
        <small>{{ plugin.instructions }}</small>
        <Commands @copied="$emit('installCopied')" :commands="plugin.commands"/>
      </template>
      <details v-if="plugin.update" :key="plugin.client+'-update'">
        <summary>{{ plugin.updateLabel || "Check for updates" }}</summary>
        <Commands label="Update the plugin" :commands="plugin.update"/>
      </details>
    </article>
    <p v-if="!plugins?.length">No plugins published yet.</p>
    <a v-if="!embedded" href="#mcp">Connect MCP server</a>
  </section>
</template>
