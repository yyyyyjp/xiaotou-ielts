<script setup lang="ts">
defineProps<{
  type: string
}>()
</script>

<template>
  <svg
    class="mini-svg"
    viewBox="0 0 140 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <defs>
      <marker id="arr-clay" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 1 2 L 8 5 L 1 8 z" fill="var(--accent)" />
      </marker>
      <marker id="arr-ink" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 1 2 L 8 5 L 1 8 z" fill="var(--fg-2)" />
      </marker>
    </defs>

    <!-- Background frame -->
    <rect x="2" y="2" width="136" height="92" rx="10" fill="var(--bg-subtle)" stroke="var(--line-hair)" />

    <!-- Compass N -->
    <template v-if="type === 'compass-n'">
      <rect x="48" y="54" width="44" height="24" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="70" y="70" text-anchor="middle" class="lbl-muted">Ref</text>
      <rect x="48" y="14" width="44" height="22" rx="5" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-width="1.5" />
      <text x="70" y="29" text-anchor="middle" class="lbl-accent">North</text>
      <path d="M70 52 V39" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="3 2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Compass S -->
    <template v-else-if="type === 'compass-s'">
      <rect x="48" y="16" width="44" height="24" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="70" y="32" text-anchor="middle" class="lbl-muted">Ref</text>
      <rect x="48" y="58" width="44" height="22" rx="5" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-width="1.5" />
      <text x="70" y="73" text-anchor="middle" class="lbl-accent">South</text>
      <path d="M70 42 V55" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="3 2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Compass E -->
    <template v-else-if="type === 'compass-e'">
      <rect x="16" y="35" width="38" height="26" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="35" y="52" text-anchor="middle" class="lbl-muted">Ref</text>
      <rect x="84" y="35" width="40" height="26" rx="5" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-width="1.5" />
      <text x="104" y="52" text-anchor="middle" class="lbl-accent">East</text>
      <path d="M56 48 H80" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="3 2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Compass W -->
    <template v-else-if="type === 'compass-w'">
      <rect x="86" y="35" width="38" height="26" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="105" y="52" text-anchor="middle" class="lbl-muted">Ref</text>
      <rect x="16" y="35" width="40" height="26" rx="5" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-width="1.5" />
      <text x="36" y="52" text-anchor="middle" class="lbl-accent">West</text>
      <path d="M84 48 H60" stroke="var(--accent)" stroke-width="1.8" stroke-dasharray="3 2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Intercardinal NE/NW/SE/SW -->
    <template v-else-if="type === 'compass-ne-sw'">
      <circle cx="70" cy="48" r="26" stroke="var(--line-strong)" stroke-dasharray="2 2" />
      <path d="M70 14 V82 M36 48 H104" stroke="var(--line-strong)" stroke-width="1" />
      <path d="M50 28 L90 68 M90 28 L50 68" stroke="var(--accent)" stroke-width="1.6" />
      <text x="32" y="24" text-anchor="middle" class="lbl-accent">NW</text>
      <text x="108" y="24" text-anchor="middle" class="lbl-accent">NE</text>
      <text x="32" y="80" text-anchor="middle" class="lbl-accent">SW</text>
      <text x="108" y="80" text-anchor="middle" class="lbl-accent">SE</text>
    </template>

    <!-- Left / Right -->
    <template v-else-if="type === 'left-right'">
      <path d="M70 84 V14" stroke="var(--line-strong)" stroke-width="12" stroke-linecap="round" />
      <path d="M70 76 V26" stroke="var(--fg-2)" stroke-width="1.6" stroke-dasharray="3 3" marker-end="url(#arr-ink)" />
      <rect x="14" y="32" width="38" height="28" rx="5" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-width="1.4" />
      <text x="33" y="50" text-anchor="middle" class="lbl-accent">Left</text>
      <rect x="88" y="32" width="38" height="28" rx="5" fill="var(--sky)" opacity="0.2" stroke="var(--sky)" stroke-width="1.4" />
      <text x="107" y="50" text-anchor="middle" class="lbl-sky">Right</text>
    </template>

    <!-- Opposite / Facing -->
    <template v-else-if="type === 'opposite'">
      <rect x="10" y="40" width="120" height="16" fill="var(--bg-sunken)" />
      <line x1="12" y1="48" x2="128" y2="48" stroke="var(--line-strong)" stroke-dasharray="5 4" />
      <rect x="46" y="62" width="48" height="22" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="70" y="76" text-anchor="middle" class="lbl-muted">Ref</text>
      <rect x="46" y="12" width="48" height="22" rx="4" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" stroke-width="1.5" />
      <text x="70" y="27" text-anchor="middle" class="lbl-accent">Opposite</text>
      <path d="M70 60 V37" stroke="var(--accent)" stroke-width="1.6" marker-end="url(#arr-clay)" />
    </template>

    <!-- Adjoining / Next to -->
    <template v-else-if="type === 'adjoining'">
      <rect x="26" y="28" width="44" height="40" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="48" y="52" text-anchor="middle" class="lbl-muted">Ref</text>
      <rect x="70" y="28" width="46" height="40" rx="4" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" stroke-width="1.6" />
      <text x="93" y="52" text-anchor="middle" class="lbl-accent">Next to</text>
    </template>

    <!-- Beyond -->
    <template v-else-if="type === 'beyond'">
      <circle cx="22" cy="48" r="6" fill="var(--fg)" />
      <text x="22" y="68" text-anchor="middle" class="lbl-muted">You</text>
      <rect x="52" y="24" width="24" height="48" rx="4" fill="var(--mineral)" opacity="0.25" stroke="var(--mineral)" />
      <text x="64" y="51" text-anchor="middle" class="lbl-mineral">Trees</text>
      <rect x="92" y="26" width="36" height="44" rx="5" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" stroke-width="1.6" />
      <text x="110" y="51" text-anchor="middle" class="lbl-accent">Beyond</text>
      <path d="M29 48 C48 20, 74 20, 89 44" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="3 2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Across / Same side -->
    <template v-else-if="type === 'across-same'">
      <rect x="10" y="41" width="120" height="14" fill="var(--bg-sunken)" />
      <rect x="22" y="62" width="36" height="20" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="40" y="75" text-anchor="middle" class="lbl-muted">Bank</text>
      <rect x="82" y="62" width="40" height="20" rx="4" fill="var(--mineral)" opacity="0.22" stroke="var(--mineral)" />
      <text x="102" y="75" text-anchor="middle" class="lbl-mineral">Same</text>
      <rect x="22" y="14" width="42" height="20" rx="4" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" stroke-width="1.5" />
      <text x="43" y="27" text-anchor="middle" class="lbl-accent">Across</text>
    </template>

    <!-- Between -->
    <template v-else-if="type === 'between'">
      <rect x="14" y="30" width="30" height="36" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="29" y="52" text-anchor="middle" class="lbl-muted">A</text>
      <rect x="52" y="30" width="36" height="36" rx="4" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" stroke-width="1.6" />
      <text x="70" y="52" text-anchor="middle" class="lbl-accent">Here</text>
      <rect x="96" y="30" width="30" height="36" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="111" y="52" text-anchor="middle" class="lbl-muted">B</text>
    </template>

    <!-- Look out onto -->
    <template v-else-if="type === 'look-onto'">
      <rect x="18" y="24" width="44" height="48" rx="5" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-width="1.5" />
      <text x="40" y="51" text-anchor="middle" class="lbl-accent">Room</text>
      <ellipse cx="106" cy="48" rx="20" ry="26" fill="var(--sky)" opacity="0.25" stroke="var(--sky)" />
      <text x="106" y="51" text-anchor="middle" class="lbl-sky">Lake</text>
      <path d="M64 42 L83 36 M64 48 L83 48 M64 54 L83 60" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="2 2" />
    </template>

    <!-- Surrounded / Bounded -->
    <template v-else-if="type === 'surrounded'">
      <rect x="22" y="16" width="96" height="64" rx="14" fill="none" stroke="var(--line-strong)" stroke-width="6" />
      <circle cx="70" cy="48" r="20" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" stroke-width="1.6" />
      <text x="70" y="52" text-anchor="middle" class="lbl-accent">Inside</text>
    </template>

    <!-- Corner -->
    <template v-else-if="type === 'corner'">
      <rect x="18" y="14" width="104" height="68" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <rect x="84" y="16" width="36" height="24" rx="4" fill="var(--accent)" opacity="0.25" stroke="var(--accent)" stroke-width="1.6" />
      <text x="102" y="31" text-anchor="middle" class="lbl-accent">Corner</text>
      <circle cx="30" cy="70" r="4" fill="var(--fg-2)" />
    </template>

    <!-- Far side / end -->
    <template v-else-if="type === 'far-side'">
      <rect x="22" y="14" width="96" height="68" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <rect x="26" y="16" width="88" height="18" rx="4" fill="var(--accent)" opacity="0.24" stroke="var(--accent)" stroke-width="1.5" />
      <text x="70" y="29" text-anchor="middle" class="lbl-accent">Far side</text>
      <circle cx="70" cy="74" r="5" fill="var(--fg)" />
      <path d="M70 68 V38" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="3 2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Top / Bottom / Middle -->
    <template v-else-if="type === 'top-bottom-mid'">
      <rect x="24" y="10" width="92" height="76" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <rect x="44" y="15" width="52" height="16" rx="3" fill="var(--sky)" opacity="0.22" stroke="var(--sky)" />
      <text x="70" y="26" text-anchor="middle" class="lbl-sky">Top</text>
      <rect x="44" y="40" width="52" height="16" rx="3" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" />
      <text x="70" y="51" text-anchor="middle" class="lbl-accent">Middle</text>
      <rect x="44" y="65" width="52" height="16" rx="3" fill="var(--mineral)" opacity="0.22" stroke="var(--mineral)" />
      <text x="70" y="76" text-anchor="middle" class="lbl-mineral">Bottom</text>
    </template>

    <!-- Halfway -->
    <template v-else-if="type === 'halfway'">
      <line x1="20" y1="48" x2="120" y2="48" stroke="var(--line-strong)" stroke-width="8" stroke-linecap="round" />
      <circle cx="70" cy="48" r="10" fill="var(--accent)" opacity="0.28" stroke="var(--accent)" stroke-width="1.6" />
      <text x="70" y="30" text-anchor="middle" class="lbl-accent">Half-way</text>
    </template>

    <!-- Shapes -->
    <template v-else-if="type === 'shapes'">
      <circle cx="32" cy="48" r="14" fill="var(--sky)" opacity="0.22" stroke="var(--sky)" stroke-width="1.4" />
      <rect x="56" y="34" width="26" height="28" rx="2" fill="var(--mineral)" opacity="0.22" stroke="var(--mineral)" stroke-width="1.4" />
      <path d="M94 32 H108 V50 H124 V64 H94 Z" fill="var(--accent)" opacity="0.25" stroke="var(--accent)" stroke-width="1.5" />
    </template>

    <!-- Straight -->
    <template v-else-if="type === 'straight'">
      <line x1="70" y1="84" x2="70" y2="14" stroke="var(--line-strong)" stroke-width="14" stroke-linecap="round" />
      <path d="M70 78 V22" stroke="var(--accent)" stroke-width="2.2" marker-end="url(#arr-clay)" />
    </template>

    <!-- First / Second turning -->
    <template v-else-if="type === 'first-second-turn'">
      <path d="M90 84 V14 M90 62 H36 M90 32 H36" stroke="var(--line-strong)" stroke-width="8" stroke-linecap="round" />
      <path d="M90 82 V32 H42" stroke="var(--accent)" stroke-width="2" stroke-dasharray="4 2" marker-end="url(#arr-clay)" />
      <text x="26" y="65" text-anchor="middle" class="lbl-muted">1st</text>
      <text x="26" y="35" text-anchor="middle" class="lbl-accent">2nd</text>
    </template>

    <!-- Branch off -->
    <template v-else-if="type === 'branch-off'">
      <path d="M46 84 V14" stroke="var(--line-strong)" stroke-width="9" stroke-linecap="round" />
      <path d="M46 52 L106 32" stroke="var(--line-strong)" stroke-width="7" stroke-linecap="round" />
      <path d="M46 80 V52 L102 33" stroke="var(--accent)" stroke-width="2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Fork -->
    <template v-else-if="type === 'fork'">
      <path d="M70 84 V48 L36 18 M70 48 L104 18" stroke="var(--line-strong)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M70 80 V48 L102 20" stroke="var(--accent)" stroke-width="2" marker-end="url(#arr-clay)" />
    </template>

    <!-- Bend / Curve -->
    <template v-else-if="type === 'bend-curve'">
      <path d="M30 78 V34 Q30 22 46 22 H110" stroke="var(--line-strong)" stroke-width="9" stroke-linecap="round" fill="none" />
      <circle cx="34" cy="26" r="10" fill="var(--accent)" opacity="0.28" stroke="var(--accent)" stroke-width="1.6" />
      <text x="84" y="46" text-anchor="middle" class="lbl-accent">Bend / Curve</text>
    </template>

    <!-- Cross / Past -->
    <template v-else-if="type === 'cross-past'">
      <rect x="10" y="38" width="120" height="20" fill="var(--sky)" opacity="0.25" />
      <rect x="54" y="32" width="32" height="32" rx="3" fill="var(--bg-raise)" stroke="var(--line-strong)" stroke-width="1.5" />
      <path d="M70 84 V16" stroke="var(--accent)" stroke-width="2" marker-end="url(#arr-clay)" />
      <text x="110" y="51" text-anchor="middle" class="lbl-sky">River</text>
    </template>

    <!-- Too far -->
    <template v-else-if="type === 'too-far'">
      <line x1="20" y1="54" x2="120" y2="54" stroke="var(--line-strong)" stroke-width="8" stroke-linecap="round" />
      <rect x="56" y="24" width="30" height="20" rx="4" fill="var(--ok-bg)" stroke="var(--ok)" stroke-width="1.5" />
      <text x="71" y="37" text-anchor="middle" class="lbl-ok">Here</text>
      <line x1="102" y1="20" x2="102" y2="76" stroke="var(--bad)" stroke-width="2" stroke-dasharray="3 2" />
      <text x="112" y="36" text-anchor="middle" class="lbl-bad">X</text>
    </template>

    <!-- Just before / after -->
    <template v-else-if="type === 'before-after'">
      <rect x="56" y="34" width="28" height="28" rx="3" fill="var(--sky)" opacity="0.25" stroke="var(--sky)" />
      <text x="70" y="51" text-anchor="middle" class="lbl-sky">Bridge</text>
      <rect x="18" y="38" width="32" height="20" rx="4" fill="var(--accent)" opacity="0.22" stroke="var(--accent)" />
      <text x="34" y="51" text-anchor="middle" class="lbl-accent">Before</text>
      <rect x="90" y="38" width="32" height="20" rx="4" fill="var(--mineral)" opacity="0.22" stroke="var(--mineral)" />
      <text x="106" y="51" text-anchor="middle" class="lbl-mineral">After</text>
    </template>

    <!-- Immediately -->
    <template v-else-if="type === 'immediately'">
      <path d="M24 78 V48 H116" stroke="var(--line-strong)" stroke-width="8" stroke-linecap="round" fill="none" />
      <rect x="40" y="18" width="32" height="22" rx="4" fill="var(--accent)" opacity="0.25" stroke="var(--accent)" stroke-width="1.6" />
      <text x="56" y="32" text-anchor="middle" class="lbl-accent">1st!</text>
      <rect x="82" y="18" width="32" height="22" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
    </template>

    <!-- Ordinal rooms -->
    <template v-else-if="type === 'ordinal-rooms'">
      <line x1="16" y1="68" x2="124" y2="68" stroke="var(--line-strong)" stroke-width="8" stroke-linecap="round" />
      <rect x="20" y="24" width="26" height="32" rx="3" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="33" y="44" text-anchor="middle" class="lbl-muted">1st</text>
      <rect x="52" y="24" width="28" height="32" rx="3" fill="var(--accent)" opacity="0.25" stroke="var(--accent)" stroke-width="1.6" />
      <text x="66" y="44" text-anchor="middle" class="lbl-accent">2nd</text>
      <rect x="86" y="24" width="32" height="32" rx="3" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <text x="102" y="44" text-anchor="middle" class="lbl-muted">Last</text>
    </template>

    <!-- Junction -->
    <template v-else-if="type === 'junction'">
      <line x1="14" y1="48" x2="126" y2="48" stroke="var(--line-strong)" stroke-width="10" />
      <line x1="70" y1="12" x2="70" y2="84" stroke="var(--line-strong)" stroke-width="10" />
      <circle cx="70" cy="48" r="9" fill="var(--accent)" opacity="0.3" stroke="var(--accent)" stroke-width="1.8" />
    </template>

    <!-- Courtyard / Corridor -->
    <template v-else-if="type === 'courtyard-corridor'">
      <rect x="18" y="16" width="104" height="64" rx="5" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <rect x="44" y="28" width="52" height="40" rx="4" fill="var(--mineral)" opacity="0.22" stroke="var(--mineral)" />
      <text x="70" y="51" text-anchor="middle" class="lbl-mineral">Yard</text>
      <line x1="30" y1="20" x2="30" y2="76" stroke="var(--accent)" stroke-width="3" stroke-dasharray="4 3" />
    </template>

    <!-- Walkway -->
    <template v-else>
      <rect x="16" y="34" width="28" height="28" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <rect x="96" y="34" width="28" height="28" rx="4" fill="var(--bg-raise)" stroke="var(--line-strong)" />
      <rect x="44" y="41" width="52" height="14" fill="var(--accent)" opacity="0.2" stroke="var(--accent)" stroke-dasharray="4 2" />
      <text x="70" y="27" text-anchor="middle" class="lbl-accent">Walkway</text>
    </template>
  </svg>
</template>

<style scoped>
.mini-svg {
  width: 140px;
  height: 96px;
  flex-shrink: 0;
  display: block;
}
.lbl-muted {
  font-size: 9.5px;
  font-weight: 600;
  fill: var(--fg-2);
  font-family: var(--font-sans);
}
.lbl-accent {
  font-size: 9.5px;
  font-weight: 700;
  fill: var(--accent-strong);
  font-family: var(--font-sans);
}
.lbl-sky {
  font-size: 9.5px;
  font-weight: 700;
  fill: var(--sky);
  font-family: var(--font-sans);
}
.lbl-mineral {
  font-size: 9.5px;
  font-weight: 700;
  fill: var(--mineral);
  font-family: var(--font-sans);
}
.lbl-ok {
  font-size: 9.5px;
  font-weight: 700;
  fill: var(--ok);
  font-family: var(--font-sans);
}
.lbl-bad {
  font-size: 11px;
  font-weight: 700;
  fill: var(--bad);
  font-family: var(--font-sans);
}
</style>
