<script setup lang="ts">
import { computed } from 'vue'
import type { HeadingDir, MapEntrance, MapScene } from '../data/mapDirections'

const props = defineProps<{
  scene: MapScene
  entranceKey?: string
  selectedKey: string | null
  correctKey: string | null
  distractorKey?: string | null
  routePoints: string
  assignedLabels?: Record<string, number> // L4: spotKey -> question number (15..19)
  activeSpotPreview?: string | null
  disabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'pick', key: string): void
}>()

const activeEntrance = computed<MapEntrance>(() => {
  const key = props.entranceKey || props.scene.defaultEntrance
  return props.scene.entrances.find((e) => e.key === key) ?? props.scene.entrances[0]
})

function headingAngle(dir: HeadingDir): number {
  if (dir === 'N') return 0
  if (dir === 'E') return 90
  if (dir === 'S') return 180
  return 270
}

function spotState(key: string): 'idle' | 'assigned' | 'correct' | 'wrong' | 'distractor' | 'dim' {
  if (props.correctKey) {
    if (key === props.correctKey) return 'correct'
    if (props.selectedKey && key === props.selectedKey && key !== props.correctKey) return 'wrong'
    if (props.distractorKey && key === props.distractorKey) return 'distractor'
    return 'dim'
  }
  if (props.assignedLabels && props.assignedLabels[key] !== undefined) {
    return 'assigned'
  }
  return 'idle'
}
</script>

<template>
  <div class="board-wrap">
    <svg
      class="map-svg"
      viewBox="0 0 640 460"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      :aria-label="scene.titleEn"
    >
      <defs>
        <marker id="route-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--ok)" />
        </marker>
        <marker id="head-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
          <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="var(--accent)" />
        </marker>
      </defs>

      <!-- Paper canvas -->
      <rect x="4" y="4" width="632" height="452" rx="14" fill="var(--bg-raise)" stroke="var(--line-hair)" stroke-width="1.2" />

      <!-- Compass rose (top-right, clear of all scenes) -->
      <g transform="translate(604, 42)" aria-hidden="true">
        <circle cx="0" cy="0" r="20" fill="var(--bg-subtle)" stroke="var(--line-soft)" />
        <path d="M0 -13 V13 M-13 0 H13" stroke="var(--line-strong)" stroke-width="1" />
        <path d="M0 -13 L3.2 -5 L0 -7 L-3.2 -5 Z" fill="var(--accent)" />
        <text x="0" y="-15" text-anchor="middle" class="compass-n">N</text>
        <text x="0" y="23" text-anchor="middle" class="compass-lbl">S</text>
        <text x="18" y="3" text-anchor="middle" class="compass-lbl">E</text>
        <text x="-18" y="3" text-anchor="middle" class="compass-lbl">W</text>
      </g>

      <!-- ══════════════════ SCENE 1: PARK ══════════════════════════════════ -->
      <template v-if="scene.id === 'park'">
        <!-- Park boundary -->
        <rect x="74" y="72" width="480" height="326" rx="10" fill="var(--bg-subtle)" stroke="var(--line-strong)" stroke-width="1.5" stroke-dasharray="6 4" />

        <!-- South Road -->
        <rect x="64" y="410" width="500" height="22" rx="4" fill="var(--bg-sunken)" />
        <text x="128" y="425" text-anchor="middle" class="road-lbl">South Road</text>

        <!-- Winding River at north (dips below compass rose on right) -->
        <path d="M22 36 Q180 18 314 36 Q460 54 630 56" stroke="var(--sky)" stroke-width="18" opacity="0.34" stroke-linecap="round" />
        <text x="150" y="40" class="water-lbl">River</text>
        <!-- Footbridge -->
        <rect x="298" y="22" width="32" height="28" rx="3" fill="var(--bg-raise)" stroke="var(--fg-2)" stroke-width="1.4" />
        <text x="364" y="24" class="corridor-lbl">Footbridge</text>

        <!-- Subtle gate indicators when not active entrance -->
        <text v-if="activeEntrance.key !== 'north'" x="282" y="64" text-anchor="end" class="corridor-lbl">North Gate</text>
        <text v-if="activeEntrance.key !== 'west'" x="68" y="224" text-anchor="end" class="corridor-lbl">West Gate</text>
        <text v-if="activeEntrance.key !== 'east'" x="560" y="198" text-anchor="start" class="corridor-lbl">East Gate</text>

        <!-- Paths -->
        <!-- Central spine (South Gate -> Lily Pond -> Lake -> North Gate -> Footbridge) -->
        <path d="M314 398 V314 M314 270 V218 M314 138 V26" stroke="var(--bg-raise)" stroke-width="11" />
        <path d="M314 398 V314 M314 270 V218 M314 138 V26" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="4 3" />

        <!-- Top northern path -->
        <path d="M132 112 H314" stroke="var(--bg-raise)" stroke-width="9" />
        <path d="M132 112 H314" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="4 3" />

        <!-- Inner loop around Lake & Lily Pond with curved East bend -->
        <path
          d="M214 112 V346 H414 V232 Q444 208 414 184 V130 H314"
          fill="none"
          stroke="var(--bg-raise)"
          stroke-width="10"
          stroke-linejoin="round"
        />
        <path
          d="M214 112 V346 H414 V232 Q444 208 414 184 V130 H314"
          fill="none"
          stroke="var(--line-strong)"
          stroke-width="1.2"
          stroke-dasharray="4 3"
          stroke-linejoin="round"
        />

        <!-- Cross path between Lake and Lily Pond -->
        <path d="M166 178 H250 M314 246 H414 M214 292 H378" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="4 3" />

        <!-- West Gate path + NW spur + SW 90-deg right-angle bend -->
        <path d="M74 235 H214 M132 235 V112 M214 346 H124 V304" fill="none" stroke="var(--bg-raise)" stroke-width="9" stroke-linejoin="round" />
        <path d="M74 235 H214 M132 235 V112 M214 346 H124 V304" fill="none" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="4 3" stroke-linejoin="round" />

        <!-- East Gate sharp bend & NE/SE branches -->
        <path d="M554 210 H486 L462 146 L508 118 M486 210 V346 H414 M486 224 H506" fill="none" stroke="var(--bg-raise)" stroke-width="9" stroke-linejoin="round" />
        <path d="M554 210 H486 L462 146 L508 118 M486 210 V346 H414 M486 224 H506" fill="none" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="4 3" stroke-linejoin="round" />

        <!-- Central Lake + Island -->
        <ellipse cx="314" cy="178" rx="62" ry="40" fill="var(--sky)" opacity="0.24" stroke="var(--sky)" stroke-width="1.5" />
        <ellipse cx="314" cy="174" rx="16" ry="9" fill="var(--mineral)" opacity="0.35" stroke="var(--mineral)" />
        <text x="314" y="204" text-anchor="middle" class="water-lbl">Lake</text>

        <!-- Lily Pond -->
        <ellipse cx="314" cy="292" rx="38" ry="22" fill="var(--sky)" opacity="0.22" stroke="var(--sky)" stroke-width="1.4" />
        <text x="314" y="296" text-anchor="middle" class="water-lbl">Lily Pond</text>

        <!-- Landmarks: Café, Old Museum, Glass Houses -->
        <rect x="184" y="80" width="56" height="24" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="212" y="96" text-anchor="middle" class="feat-lbl">Café</text>

        <rect x="142" y="354" width="84" height="32" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="184" y="374" text-anchor="middle" class="feat-lbl">Old Museum</text>

        <rect x="370" y="354" width="84" height="32" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="412" y="374" text-anchor="middle" class="feat-lbl">Glass Houses</text>

        <!-- Line of Trees on east -->
        <g fill="var(--mineral)" opacity="0.48">
          <circle cx="456" cy="106" r="10" />
          <circle cx="456" cy="148" r="10" />
          <circle cx="456" cy="190" r="10" />
          <circle cx="456" cy="232" r="10" />
          <circle cx="456" cy="274" r="10" />
          <circle cx="456" cy="316" r="10" />
        </g>
        <text x="456" y="339" text-anchor="middle" class="corridor-lbl">Line of Trees</text>
      </template>

      <!-- ══════════════════ SCENE 2: OFFICE / FACTORY ══════════════════════ -->
      <template v-else-if="scene.id === 'office'">
        <!-- Main Road at bottom (y=414..442) -->
        <rect x="36" y="414" width="552" height="26" rx="4" fill="var(--bg-sunken)" />
        <text x="132" y="431" text-anchor="middle" class="road-lbl">Main Road</text>

        <!-- Access Road on east & Turning Area at top-right (clear of building shell x=508 & compass) -->
        <rect x="526" y="94" width="46" height="320" rx="4" fill="var(--bg-sunken)" />
        <text x="549" y="160" text-anchor="middle" class="corridor-lbl">Access</text>
        <text x="549" y="172" text-anchor="middle" class="corridor-lbl">Road</text>
        <rect x="512" y="58" width="70" height="36" rx="14" fill="var(--bg-sunken)" stroke="var(--line-soft)" />
        <text x="547" y="79" text-anchor="middle" class="corridor-lbl">Turning Area</text>

        <!-- Trees on west -->
        <g fill="var(--mineral)" opacity="0.45">
          <circle cx="46" cy="122" r="12" />
          <circle cx="46" cy="176" r="12" />
          <circle cx="46" cy="230" r="12" />
          <circle cx="46" cy="284" r="12" />
          <circle cx="46" cy="338" r="12" />
        </g>
        <text x="46" y="368" text-anchor="middle" class="feat-lbl">Trees</text>

        <!-- Outer building shell -->
        <rect x="78" y="64" width="430" height="314" rx="6" fill="var(--bg-subtle)" stroke="var(--line-strong)" stroke-width="2" />

        <!-- Corridors (clear white/raise pathways) -->
        <rect x="138" y="288" width="296" height="30" fill="var(--bg-raise)" />
        <rect x="226" y="130" width="30" height="188" fill="var(--bg-raise)" />
        <rect x="408" y="130" width="26" height="188" fill="var(--bg-raise)" />
        <rect x="434" y="256" width="74" height="22" fill="var(--bg-raise)" />
        <text x="180" y="307" text-anchor="middle" class="corridor-lbl">Corridor</text>

        <!-- Central Courtyard -->
        <rect x="266" y="154" width="134" height="126" rx="6" fill="var(--mineral)" opacity="0.16" stroke="var(--mineral)" stroke-width="1.3" />
        <text x="333" y="221" text-anchor="middle" class="feat-lbl">Courtyard</text>

        <!-- Reception foyer -->
        <rect x="272" y="324" width="76" height="54" fill="var(--band-a-bg)" stroke="var(--band-a-line)" />
        <!-- Double doors at top of reception -->
        <path d="M298 324 A12 12 0 0 1 310 312 M326 324 A12 12 0 0 0 314 312" stroke="var(--accent)" stroke-width="1.3" fill="none" />
        <text x="301" y="346" text-anchor="end" class="corridor-lbl">Double</text>
        <text x="323" y="346" text-anchor="start" class="corridor-lbl">Doors</text>

        <!-- Water cooler & Stairs (placed in open corridor gap below Room E) -->
        <circle cx="241" cy="278" r="4.5" fill="var(--sky)" />
        <text x="230" y="281" text-anchor="end" class="corridor-lbl">Cooler</text>
        <g stroke="var(--fg-3)" stroke-width="1.2">
          <line x1="414" y1="336" x2="432" y2="336" />
          <line x1="414" y1="342" x2="432" y2="342" />
          <line x1="414" y1="348" x2="432" y2="348" />
          <line x1="414" y1="354" x2="432" y2="354" />
        </g>

        <!-- Rooms with EXPLICIT wall doorway gaps & swing arcs -->
        <!-- Room A (end of left corridor, door facing corridor) -->
        <path d="M138 274 H82 V332 H138 M138 274 V290 M138 316 V332" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M138 290 A14 14 0 0 0 124 304" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room B (front left 2nd room, door north into corridor) -->
        <path d="M142 324 H162 M182 324 H202 V376 H142 V324" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M162 324 A12 12 0 0 1 174 336" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room C (front left 1st room, door north into corridor) -->
        <path d="M208 324 H228 M248 324 H268 V376 H208 V324" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M228 324 A12 12 0 0 1 240 336" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room D (right next to reception, door left into reception/corridor) -->
        <path d="M352 324 H440 V376 H352 V352 M352 324 V334" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M352 334 A12 12 0 0 1 364 346" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room E (west corridor 1st room, door east; leaves gap above Cooler) -->
        <path d="M126 208 H218 V226 M218 246 V264 H126 V208" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M218 226 A12 12 0 0 0 206 238" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room F (west corridor 2nd room, door east) -->
        <path d="M126 138 H218 V158 M218 178 V198 H126 V138" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M218 158 A12 12 0 0 0 206 170" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room G (internal windowless room at top of corridor, door south) -->
        <path d="M212 72 H272 V132 H252 M232 132 H212 V72" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M232 132 A12 12 0 0 0 244 120" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room H (large factory on far side, door south to courtyard) -->
        <path d="M280 68 H398 V136 H350 M326 136 H280 V68" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M326 136 A14 14 0 0 0 340 122" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room I (far right warehouse, door on right from courtyard top-right) -->
        <path d="M406 68 H504 V138 H434 M412 138 H406 V68" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M412 138 A14 14 0 0 1 426 124" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Room J (east room, door west into east corridor) -->
        <path d="M438 192 H504 V252 H438 V234 M438 192 V214" stroke="var(--fg-2)" stroke-width="1.6" fill="var(--bg-raise)" />
        <path d="M438 214 A12 12 0 0 1 450 226" stroke="var(--accent)" stroke-width="1.1" fill="none" />

        <!-- Exterior window indicators (sky double bars; Room G intentionally has NONE) -->
        <g stroke="var(--sky)" stroke-width="2.4">
          <line x1="78" y1="286" x2="78" y2="320" />
          <line x1="156" y1="378" x2="188" y2="378" />
          <line x1="222" y1="378" x2="254" y2="378" />
          <line x1="378" y1="378" x2="416" y2="378" />
          <line x1="84" y1="224" x2="84" y2="258" />
          <line x1="84" y1="150" x2="84" y2="184" />
          <line x1="316" y1="64" x2="362" y2="64" />
          <line x1="436" y1="64" x2="476" y2="64" />
          <line x1="508" y1="208" x2="508" y2="240" />
        </g>
      </template>

      <!-- ══════════════════ SCENE 3: TOWN CENTRE ═══════════════════════════ -->
      <template v-else-if="scene.id === 'town'">
        <!-- Crawley Road (south) -->
        <rect x="44" y="376" width="512" height="24" rx="4" fill="var(--bg-sunken)" />
        <text x="174" y="392" text-anchor="middle" class="road-lbl">Crawley Road</text>

        <!-- High Street (middle) -->
        <rect x="44" y="224" width="512" height="30" rx="4" fill="var(--bg-sunken)" />
        <text x="228" y="234" text-anchor="middle" class="road-lbl">High Street →</text>

        <!-- Hill Road (north) -->
        <rect x="100" y="106" width="420" height="26" rx="4" fill="var(--bg-sunken)" />
        <text x="206" y="123" text-anchor="middle" class="road-lbl">Hill Road</text>

        <!-- Oak Road (vertical center) -->
        <rect x="276" y="56" width="28" height="344" rx="4" fill="var(--bg-sunken)" />
        <text x="290" y="328" text-anchor="middle" class="road-lbl">Oak Rd</text>

        <!-- City Road (vertical east) -->
        <rect x="426" y="56" width="28" height="344" rx="4" fill="var(--bg-sunken)" />
        <text x="440" y="328" text-anchor="middle" class="road-lbl">City Rd</text>

        <!-- School Road (far east curving NW at top) -->
        <path d="M524 398 V148 Q524 98 462 96" stroke="var(--bg-sunken)" stroke-width="26" stroke-linecap="round" fill="none" />
        <path d="M524 398 V148 Q524 98 462 96" stroke="var(--line-soft)" stroke-width="1.2" stroke-dasharray="5 4" fill="none" />
        <text x="546" y="286" text-anchor="middle" class="road-lbl">School Rd</text>

        <!-- Station Square & cul-de-sac to A -->
        <rect x="88" y="212" width="48" height="54" rx="8" fill="var(--band-a-bg)" stroke="var(--band-a-line)" />
        <path d="M112 212 V146 H72" stroke="var(--bg-sunken)" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" fill="none" />
        <path d="M112 212 V146 H72" stroke="var(--line-soft)" stroke-width="1.1" stroke-dasharray="4 3" fill="none" />

        <!-- Winding Lane off Hill Road before City Road (to F) -->
        <path d="M350 106 L368 66" stroke="var(--bg-sunken)" stroke-width="14" stroke-linecap="round" fill="none" />
        <path d="M350 106 L368 66" stroke="var(--line-soft)" stroke-width="1.1" stroke-dasharray="4 3" fill="none" />
        <text x="396" y="88" class="corridor-lbl">Winding Lane</text>

        <!-- 7 Named Landmarks -->
        <rect x="34" y="214" width="52" height="50" rx="6" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="60" y="243" text-anchor="middle" class="feat-lbl">Station</text>

        <rect x="160" y="54" width="84" height="38" rx="6" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="202" y="77" text-anchor="middle" class="feat-lbl">Library</text>

        <rect x="154" y="264" width="76" height="38" rx="6" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="192" y="287" text-anchor="middle" class="feat-lbl">Bank</text>

        <rect x="112" y="316" width="104" height="48" rx="8" fill="var(--mineral)" opacity="0.2" stroke="var(--mineral)" />
        <text x="164" y="344" text-anchor="middle" class="feat-lbl">Public Gardens</text>

        <rect x="322" y="264" width="86" height="38" rx="6" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="365" y="287" text-anchor="middle" class="feat-lbl">Supermarket</text>

        <rect x="466" y="318" width="80" height="38" rx="6" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="506" y="341" text-anchor="middle" class="feat-lbl">Post Office</text>

        <rect x="550" y="164" width="66" height="38" rx="6" fill="var(--mineral)" opacity="0.2" stroke="var(--mineral)" />
        <text x="583" y="187" text-anchor="middle" class="feat-lbl">School</text>
      </template>

      <!-- ══════════════════ SCENE 4: ESTATE & SITE ═════════════════════════ -->
      <template v-else>
        <!-- Site boundary -->
        <rect x="44" y="54" width="526" height="342" rx="10" fill="var(--bg-subtle)" stroke="var(--line-strong)" stroke-dasharray="6 4" />

        <!-- River crossing horizontally -->
        <path d="M44 252 Q180 234 290 252 T570 244" stroke="var(--sky)" stroke-width="20" opacity="0.32" />
        <text x="86" y="256" class="water-lbl">River</text>

        <!-- Ancient Bridge (label beside bridge deck so path doesn't slice text) -->
        <rect x="270" y="232" width="40" height="38" rx="4" fill="var(--bg-raise)" stroke="var(--fg-2)" stroke-width="1.6" />
        <text x="328" y="264" text-anchor="start" class="corridor-lbl">Bridge</text>

        <!-- Main path + Y-fork + North Trail routed neatly around L-shaped building -->
        <path d="M290 396 V136 H356 V54 M290 136 V116 M290 174 L108 100 M290 174 L468 102" stroke="var(--bg-raise)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" fill="none" />
        <path d="M290 396 V136 H356 V54 M290 136 V116 M290 174 L108 100 M290 174 L468 102" stroke="var(--line-strong)" stroke-width="1.3" stroke-dasharray="4 3" fill="none" />

        <!-- Side paths south & north of bridge -->
        <path d="M290 326 H162 M290 294 H382 M290 206 H382 M290 206 H146" stroke="var(--line-strong)" stroke-width="1.6" stroke-dasharray="4 3" />

        <!-- Dense Woods (west, north of river) -->
        <g fill="var(--mineral)" opacity="0.34">
          <circle cx="84" cy="176" r="14" />
          <circle cx="116" cy="170" r="15" />
          <circle cx="148" cy="176" r="14" />
          <circle cx="86" cy="206" r="14" />
          <circle cx="116" cy="208" r="14" />
        </g>
        <text x="114" y="150" text-anchor="middle" class="feat-lbl">Dense Woods</text>

        <!-- Larger Lake & Smaller Lake (east) -->
        <ellipse cx="464" cy="182" rx="40" ry="24" fill="var(--sky)" opacity="0.24" stroke="var(--sky)" stroke-width="1.4" />
        <text x="464" y="186" text-anchor="middle" class="water-lbl">Larger Lake</text>
        <ellipse cx="524" cy="118" rx="24" ry="15" fill="var(--sky)" opacity="0.24" stroke="var(--sky)" stroke-width="1.4" />
        <text x="524" y="144" text-anchor="middle" class="corridor-lbl">Smaller Lake</text>

        <!-- L-shaped building at H (top middle on northern boundary) -->
        <path d="M262 64 H292 V90 H322 V116 H262 Z" fill="var(--bg-raise)" stroke="var(--line-strong)" stroke-width="1.5" />

        <!-- Old Stables (courtyard cluster, A physically adjoins north outer wall y=294!) -->
        <path d="M84 294 H164 V314 M164 340 V360 H84 V294" fill="var(--bg-raise)" stroke="var(--line-strong)" stroke-width="1.8" />
        <rect x="94" y="304" width="60" height="46" rx="3" fill="var(--bg-subtle)" stroke="var(--line-hair)" />
        <text x="128" y="376" text-anchor="middle" class="feat-lbl">Old Stables</text>

        <!-- Main House (with front steps facing south) -->
        <rect x="196" y="294" width="66" height="48" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" stroke-width="1.5" />
        <line x1="214" y1="346" x2="244" y2="346" stroke="var(--fg-3)" stroke-width="2" />
        <line x1="218" y1="350" x2="240" y2="350" stroke="var(--fg-3)" stroke-width="1.5" />
        <text x="229" y="322" text-anchor="middle" class="feat-lbl">Main House</text>

        <!-- Ticket Office & Covered Walkway to J -->
        <rect x="434" y="316" width="76" height="34" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
        <text x="472" y="337" text-anchor="middle" class="feat-lbl">Ticket Office</text>
        <path d="M472 316 L526 276" stroke="var(--band-a-bg)" stroke-width="12" stroke-linecap="round" />
        <path d="M472 316 L526 276" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="4 3" />
        <text x="454" y="286" text-anchor="middle" class="corridor-lbl">Walkway</text>
      </template>

      <!-- Route reveal animation -->
      <polyline
        v-if="correctKey && routePoints"
        :points="routePoints"
        fill="none"
        stroke="var(--ok)"
        stroke-width="3"
        stroke-dasharray="7 5"
        stroke-linecap="round"
        stroke-linejoin="round"
        marker-end="url(#route-arrow)"
        class="route-line"
      />

      <!-- Dynamic Entrance / Start point marker with Heading Arrow -->
      <g :transform="`translate(${activeEntrance.x}, ${activeEntrance.y})`">
        <g :transform="`rotate(${headingAngle(activeEntrance.heading)})`">
          <line x1="0" y1="-9" x2="0" y2="-25" stroke="var(--accent)" stroke-width="2.2" marker-end="url(#head-arrow)" />
        </g>
        <circle cx="0" cy="0" r="8" fill="var(--fg)" />
        <circle cx="0" cy="0" r="3" fill="var(--bg-raise)" />
        <g :transform="`translate(${activeEntrance.labelDx ?? 0}, ${activeEntrance.labelDy ?? 24})`">
          <rect x="-46" y="-9" width="92" height="18" rx="9" fill="var(--fg)" opacity="0.9" />
          <text x="0" y="4" text-anchor="middle" class="start-lbl">{{ activeEntrance.label }}</text>
        </g>
      </g>

      <!-- Interactive A-J spots -->
      <g
        v-for="spot in scene.spots"
        :key="spot.key"
        :transform="`translate(${spot.x}, ${spot.y})`"
        class="spot"
        :class="[`is-${spotState(spot.key)}`, { clickable: !disabled && !correctKey }]"
        role="button"
        tabindex="0"
        :aria-label="`Location ${spot.key}`"
        @click="!disabled && !correctKey && emit('pick', spot.key)"
        @keydown.enter.prevent="!disabled && !correctKey && emit('pick', spot.key)"
      >
        <circle class="spot-halo" cx="0" cy="0" r="20" />
        <circle class="spot-circle" cx="0" cy="0" r="14.5" />
        <text x="0" y="4.5" text-anchor="middle" class="spot-text">{{ spot.key }}</text>

        <!-- L4 assigned question badge (e.g. Q15) -->
        <g v-if="assignedLabels && assignedLabels[spot.key] !== undefined" transform="translate(13, -13)">
          <rect x="-11" y="-8" width="22" height="15" rx="7.5" fill="var(--accent)" />
          <text x="0" y="3" text-anchor="middle" class="badge-num">{{ assignedLabels[spot.key] }}</text>
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.board-wrap {
  width: 100%;
  max-width: 720px;
}

.map-svg {
  width: 100%;
  height: auto;
  display: block;
  user-select: none;
}

.compass-n {
  font-size: 10.5px;
  font-weight: 700;
  fill: var(--accent-strong);
  font-family: var(--font-sans);
}
.compass-lbl {
  font-size: 8.5px;
  font-weight: 600;
  fill: var(--fg-3);
  font-family: var(--font-sans);
}
.water-lbl {
  font-size: 10.5px;
  font-weight: 600;
  fill: var(--sky);
  font-family: var(--font-sans);
}
.road-lbl {
  font-size: 10.5px;
  font-weight: 600;
  fill: var(--fg-2);
  font-family: var(--font-sans);
}
.feat-lbl {
  font-size: 10px;
  font-weight: 600;
  fill: var(--fg-2);
  font-family: var(--font-sans);
}
.corridor-lbl {
  font-size: 9px;
  font-weight: 600;
  fill: var(--fg-3);
  font-family: var(--font-sans);
}
.start-lbl {
  font-size: 9.5px;
  font-weight: 600;
  fill: var(--bg-raise);
  font-family: var(--font-sans);
}

.spot {
  transition: opacity 0.16s ease;
}
.spot.clickable {
  cursor: pointer;
}
.spot-halo {
  fill: transparent;
  transition: fill 0.14s ease;
}
.spot.clickable:hover .spot-halo {
  fill: color-mix(in srgb, var(--accent) 18%, transparent);
}
.spot-circle {
  fill: var(--bg-raise);
  stroke: var(--fg);
  stroke-width: 1.6;
  transition: fill 0.14s ease, stroke 0.14s ease;
}
.spot.clickable:hover .spot-circle {
  fill: var(--accent);
  stroke: var(--accent);
}
.spot-text {
  font-size: 12.5px;
  font-weight: 700;
  fill: var(--fg);
  font-family: var(--font-mono);
  pointer-events: none;
}
.spot.clickable:hover .spot-text {
  fill: var(--fg-on-dark);
}

.spot.is-assigned .spot-circle {
  fill: var(--band-a-bg);
  stroke: var(--accent);
  stroke-width: 2;
}

.spot.is-correct .spot-circle {
  fill: var(--ok);
  stroke: var(--ok);
}
.spot.is-correct .spot-halo {
  fill: color-mix(in srgb, var(--ok) 24%, transparent);
}
.spot.is-correct .spot-text {
  fill: var(--fg-on-dark);
}

.spot.is-wrong .spot-circle {
  fill: var(--bad);
  stroke: var(--bad);
}
.spot.is-wrong .spot-halo {
  fill: color-mix(in srgb, var(--bad) 24%, transparent);
}
.spot.is-wrong .spot-text {
  fill: var(--fg-on-dark);
}

.spot.is-distractor .spot-circle {
  fill: var(--band-a-bg);
  stroke: var(--warn);
  stroke-width: 2;
  stroke-dasharray: 3.5 2;
}
.spot.is-distractor .spot-halo {
  fill: color-mix(in srgb, var(--warn) 18%, transparent);
}
.spot.is-distractor .spot-text {
  fill: var(--warn);
}

.spot.is-dim {
  opacity: 0.42;
}

.badge-num {
  font-size: 9px;
  font-weight: 700;
  fill: var(--fg-on-dark);
  font-family: var(--font-mono);
  pointer-events: none;
}

.route-line {
  animation: dash-move 0.6s linear infinite;
}

@keyframes dash-move {
  from {
    stroke-dashoffset: 24;
  }
  to {
    stroke-dashoffset: 0;
  }
}
</style>
