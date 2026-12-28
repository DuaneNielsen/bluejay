<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";

const card = ref<HTMLElement>();
const arrow = ref("");
const ring = ref<{x:number;y:number;r:number}>();
const placement = ref({left:"",top:""});
let frame = 0;
let previous = "";
let manual: {x:number;y:number;corner?:boolean} | undefined;
let drag: {id:number;dx:number;dy:number} | undefined;
let lastTarget: Element | null = null;
function pinCorner(event: PointerEvent | KeyboardEvent) {
  if (!(event.target instanceof Element) || !event.target.closest(".resize")) return;
  const {right,bottom} = card.value!.getBoundingClientRect();
  manual = {x:right,y:bottom,corner:true};
}
function start(event: PointerEvent) {
  if (event.button === 0) pinCorner(event);
  if (!(event.target instanceof Element) || !event.target.closest(".grip") || event.button !== 0) return;
  const rect = card.value!.getBoundingClientRect();
  drag = {id:event.pointerId, dx:event.clientX-rect.x, dy:event.clientY-rect.y};
  card.value!.setPointerCapture(event.pointerId);
}
function move(event: PointerEvent) {
  if (drag?.id === event.pointerId) manual = {x:event.clientX-drag.dx,y:event.clientY-drag.dy};
}
function reset(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest(".grip")) manual = undefined;
}
function keyboard(event: KeyboardEvent) {
  if (event.key.startsWith("Arrow")) pinCorner(event);
  if (!(event.target instanceof Element) || !event.target.closest(".grip")) return;
  const rect = card.value!.getBoundingClientRect();
  if (event.key === "Enter") manual = undefined;
  if (!event.key.startsWith("Arrow")) return;
  event.preventDefault();
  manual = {x:rect.x + (event.key === "ArrowRight" ? 20 : event.key === "ArrowLeft" ? -20 : 0),
            y:rect.y + (event.key === "ArrowDown" ? 20 : event.key === "ArrowUp" ? -20 : 0)};
}
let suppressed: HTMLElement | undefined;
function suppressBox(next?: HTMLElement) {
  if (next === suppressed) return;
  suppressed?.removeAttribute("data-bj-pin");
  suppressed = next;
  suppressed?.setAttribute("data-bj-pin", "");
}

function follow() {
  // The target can move without a resize, or be replaced by a live edit.
  frame = requestAnimationFrame(follow);
  const picked = document.querySelector<HTMLElement>("[data-bj][data-picked]");
  const anchor = picked && document.querySelector<HTMLElement>(
    '[data-bj-anchor="' + CSS.escape(picked.dataset.bj!) + '"]');
  const target = (anchor ?? picked)?.getBoundingClientRect();
  suppressBox(anchor && picked ? picked : undefined);
  const box = card.value!;
  const {width:w, height:h} = box.getBoundingClientRect();
  if (picked !== lastTarget) {
    manual = undefined;
    lastTarget = picked;
  }
  const size = [innerWidth,innerHeight,w,h,target?.x,target?.y,target?.width,target?.height,!!anchor,manual?.x,manual?.y,manual?.corner].join();
  if (size === previous) return;
  previous = size;
  arrow.value = "";
  ring.value = undefined;
  const margin = 16, gap = 48;
  const maxX = innerWidth - margin - w, maxY = innerHeight - margin - h;
  const clamp = (n:number, max:number) => Math.max(margin, Math.min(n,max));
  const cx = target ? target.left + target.width/2 : 0;
  const cy = target ? target.top + target.height/2 : 0;
  let x = maxX, y = maxY;
  if (manual) {
    x = manual.corner ? manual.x-w : manual.x;
    y = manual.corner ? manual.y-h : manual.y;
  } else if (target) {
    // Prefer the side of a chart point, and leave space below rows for details.
    // Keep the center of adjacent full-width rows available for selection.
    x = target.width > 2*w + gap ? target.right - w : cx - w/2;
    if (target.right + gap <= maxX || target.left - gap - w >= margin) {
      x = target.right + gap <= maxX ? target.right + gap : target.left - gap - w;
      y = anchor ? cy + 12 : cy - h/2;
    } else if (target.top - gap - h >= margin && (!anchor || target.bottom + gap > maxY)) {
      y = target.top - gap - h;
    } else {
      y = target.bottom + gap;
    }
  }
  x = clamp(x,maxX);
  y = clamp(y,maxY);
  placement.value = {left:x+"px",top:y+"px"};
  if (!target || target.bottom < 0 || target.top > innerHeight || !target.width) return;
  if (anchor) ring.value = {x:cx,y:cy,r:target.width/2};
  // Connect facing edges even when the user moves the bubble across the page.
  const near = (value:number, origin:number, length:number) =>
    origin + Math.max(22,Math.min(value-origin,length-22));
  let sx = near(cx,x,w), sy = near(cy,y,h), tx = cx, ty = cy;
  if (x > target.right + 8) {
    sx = x; tx = target.right + 7;
  } else if (x+w < target.left - 8) {
    sx = x+w; tx = target.left - 7;
  } else if (y > target.bottom + 8) {
    sy = y; ty = target.bottom + 7;
  } else if (y+h < target.top - 8) {
    sy = y+h; ty = target.top - 7;
  } else return;
  const bend = Math.min(24, Math.hypot(tx-sx,ty-sy)/4);
  arrow.value = `M${sx} ${sy} Q${(sx+tx)/2+bend} ${(sy+ty)/2-bend} ${tx} ${ty}`;
}
onMounted(follow);
onUnmounted(() => {
  cancelAnimationFrame(frame);
  suppressBox();
});
</script>

<template>
  <svg v-if="arrow || ring" class="ink" aria-hidden="true">
    <defs>
      <marker id="bj-tip" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
        <path d="M0 0 L5 3 L0 6" fill="none" stroke="currentColor" stroke-width="1.2"/>
      </marker>
    </defs>
    <circle v-if="ring" :cx="ring.x" :cy="ring.y" :r="ring.r" fill="none" stroke="currentColor" stroke-width="3"/>
    <path v-if="arrow" :d="arrow" stroke="currentColor" fill="none" stroke-width="3" marker-end="url(#bj-tip)"/>
  </svg>
  <div class="callout" ref="card" :style="placement"
       @pointerdown="start" @pointermove="move" @lostpointercapture="drag = undefined"
       @dblclick="reset" @keydown="keyboard"><slot /></div>
</template>

<style scoped>
.ink { position:fixed; inset:0; width:100%; height:100%; color:#bb470c; pointer-events:none; filter:drop-shadow(0 1px 1px white) }
.callout { position:fixed; bottom:16px; right:16px; width:fit-content; height:fit-content }
</style>
