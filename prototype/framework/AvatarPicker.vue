<script setup>
import { ref } from "vue";
import Avatar from "./Avatar.vue";

const photo = defineModel();
defineProps(["name","disabled"]);
const emit = defineEmits(["processing"]);
const picker = ref();
const error = ref("");

async function choose(event) {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  error.value = "";
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 10*1024*1024) {
    error.value = "Choose a JPG, PNG or WebP up to 10 MB.";
    return;
  }
  emit("processing",true);
  let image;
  try {
    image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#d5ede6";
    ctx.fillRect(0,0,192,192);
    const side = Math.min(image.width,image.height);
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,192,192);
    photo.value = canvas.toDataURL("image/jpeg",0.9);
  } catch {
    error.value = "Couldn’t read this picture. Try another file.";
  } finally {
    image?.close();
    emit("processing",false);
  }
}
</script>
<template>
  <div class="picker" data-bj="avatar" role="group" aria-label="Profile picture">
    <Avatar :name="name" :photo="photo"/>
    <div class="actions">
      <input hidden type="file" ref="picker" accept="image/jpeg,image/png,image/webp" @change="choose" aria-label="Profile picture">
      <button type="button" :disabled="disabled" @click="picker.click()">{{ photo ? "Change photo" : "Add photo" }}</button>
      <button type="button" v-if="photo" :disabled="disabled" @click="photo=null; error=''">Remove</button>
      <small v-if="error" role="alert">{{ error }}</small>
      <small v-else>JPG, PNG or WebP · Up to 10 MB</small>
    </div>
  </div>
</template>
<style scoped>
.picker { display:flex; align-items:center; gap:16px; flex-wrap:wrap; margin-bottom:22px }
.picker .avatar { --size:76px; font-size:25px }
.actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; flex:1 1 150px }
.actions small { width:100% }
.actions input[hidden] { display:none }
.actions button { padding:8px 12px; font-size:15px }
.actions button + button { background:transparent }
</style>
