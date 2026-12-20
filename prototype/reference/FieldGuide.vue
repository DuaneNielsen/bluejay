<script setup>
defineOptions({inheritAttrs:false});
const birds = [
  {
    id:"brown-pelican", guide:"Brown_Pelican", name:"Brown pelican", scientific:"Pelecanus occidentalis", sky:"#cde7e3",
    mark:"Follow the long bill down to its deep pouch.",
    detail:"On the Pacific coast, breeding adults show a red throat, a pale yellow crown and a chestnut stripe down the neck.",
  },
  {
    id:"common-murre", guide:"Common_Murre", name:"Common murre", scientific:"Uria aalge", sky:"#dae5ef",
    mark:"Look for a thin, pointed bill above a white belly.",
    detail:"The dark hood covers the whole head in summer. In winter, white spreads up the cheek and behind the eye.",
  },
  {
    id:"tufted-puffin", guide:"Tufted_Puffin", name:"Tufted puffin", scientific:"Fratercula cirrhata", sky:"#f6e4c8",
    mark:"Spot the deep orange bill and swept-back golden tufts.",
    detail:"A white mask stands out against dark feathers. In winter, the face turns gray and the plumes shrink.",
  },
];
</script>

<template>
  <section class="guide" data-bj="field-guide" aria-label="Field guide">
    <small>Oregon coast &nbsp; / &nbsp; Seabirds</small>
    <h1>Field guide</h1>
    <p>Compare the bills and head markings of three adults in breeding plumage.</p>
    <div class="plates">
      <article v-for="bird in birds" :key="bird.id" :data-bj="bird.id" :aria-label="bird.name" data-source="reference/FieldGuide.vue">
        <svg viewBox="0 0 300 180" :style="{background:bird.sky}" role="img" :aria-label="bird.name + ' in breeding plumage'">
          <circle cx="115" cy="94" r="70" fill="#fff" opacity=".45"/>
          <g v-if="bird.id === 'brown-pelican'">
            <path fill="#6e4337" d="M166 54Q193 12 229 54C249 77 217 118 257 180H146Q157 147 189 116L181 75Z"/>
            <path fill="#fff9e9" d="M159 56C173 28 210 27 229 54Q205 51 201 76Q209 108 185 143L166 180H116Q131 148 176 108Z"/>
            <path fill="#edcf77" d="M158 55Q178 16 220 37L236 50L223 45L234 58Q203 41 189 60Z"/>
            <path fill="#bd493a" d="M26 127Q119 125 177 111Q198 98 190 66L151 67Z"/>
            <path fill="#ea8060" d="M29 126Q113 124 166 101L175 75Z"/>
            <path fill="#536467" d="M21 126Q106 71 167 52L186 59L168 80L29 131L22 137Z"/>
            <path fill="#dfad77" d="M21 126Q111 69 163 57L154 72L22 129Z"/>
            <path fill="#f4cc8a" d="M21 128L162 77L27 132L22 137Z"/>
            <circle cx="180" cy="59" r="8" fill="#3a3938"/>
            <circle cx="180" cy="59" r="5" fill="#cae8df"/>
            <circle cx="179" cy="59" r="2.8" fill="#192829"/>
            <path fill="#697979" d="M175 180Q210 118 266 167L283 180Z"/>
            <path fill="#aabbae" d="M188 180Q221 145 253 165Q223 149 210 180Z"/>
          </g>
          <g v-else-if="bird.id === 'common-murre'">
            <path fill="#242831" d="M25 89L117 58Q145 24 190 40C229 54 215 94 256 128L298 180H86Q108 152 121 124Q129 107 108 88Z"/>
            <path fill="#46474a" d="M109 75Q129 27 187 42Q152 41 137 64Z"/>
            <path fill="#111f2b" d="M24 89L115 59L137 78L110 88Z"/>
            <path stroke="#697579" stroke-width="2" d="M29 88L116 76"/>
            <path fill="#fffdf4" d="M85 180Q109 151 119 127Q128 145 179 165L207 180Z"/>
            <path fill="#3c4854" d="M182 180Q220 108 284 166L300 180Z"/>
            <path fill="#59616a" d="M210 165Q241 134 275 162Q249 148 210 165Z"/>
            <circle cx="143" cy="65" r="7" fill="#645241"/>
            <circle cx="143" cy="65" r="5" fill="#131921"/>
            <circle cx="141" cy="63" r="1.7" fill="white"/>
          </g>
          <g v-else>
            <path fill="#222732" d="M99 54C119 9 221 19 222 102Q223 138 280 180H71Q75 146 103 120Z"/>
            <path fill="#fffdf4" d="M101 60C120 35 176 38 164 76Q149 94 177 101Q140 132 100 112Z"/>
            <path fill="#e45b32" d="M94 58Q39 64 37 133Q73 107 111 111L126 101Z"/>
            <path fill="#efa53a" d="M78 61Q96 55 102 58L123 103L103 108Q102 71 78 61Z"/>
            <path fill="#585451" d="M90 59L103 57Q112 86 130 100L115 107Z"/>
            <path fill="none" stroke="#a43127" stroke-width="2" d="M39 130Q74 98 121 100M57 76Q66 82 64 112M68 68Q83 78 80 105"/>
            <circle cx="123" cy="102" r="7" fill="#f7b72d"/>
            <circle cx="132" cy="70" r="8" fill="#cc5037"/>
            <circle cx="132" cy="70" r="5" fill="#1d2933"/>
            <circle cx="130" cy="68" r="1.6" fill="white"/>
            <path fill="#f6c448" d="M135 60Q175 18 219 78Q239 109 255 105Q236 117 201 85Q233 120 256 124Q234 133 187 86Q160 55 135 60Z"/>
            <path fill="#ffe49b" d="M135 60Q179 26 218 94Q177 50 135 60Z"/>
            <path fill="#3f4956" d="M157 180Q211 126 266 172L277 180Z"/>
          </g>
        </svg>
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
