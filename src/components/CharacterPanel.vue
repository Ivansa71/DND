<script setup lang="ts">
import { ref, watch } from 'vue';

// Types for items (will be moved to a shared type file later)
interface Item {
  id: string;
  name: string;
  icon?: string; // Path to icon image
  tooltip?: string;
}

// Props (we can make this controlled by parent later)
interface Props {
  hp: number;
  maxHp: number;
  inventory?: (Item | null)[];
  equipment?: {
    weapon: Item | null;
    armor: Item | null;
    shield: Item | null;
    scroll: Item | null;
  };
}

const props = withDefaults(defineProps<Props>(), {
  hp: 10,
  maxHp: 10,
  inventory: () => Array(9).fill(null),
  equipment: () => ({
    weapon: null,
    armor: null,
    shield: null,
    scroll: null
  })
});

const emit = defineEmits(['use-item']);

const isDamaged = ref(false);
const isHealed = ref(false);

watch(() => props.hp, (newVal, oldVal) => {
  if (newVal < oldVal) {
    isDamaged.value = true;
    setTimeout(() => {
      isDamaged.value = false;
    }, 500);
  } else if (newVal > oldVal) {
    isHealed.value = true;
    setTimeout(() => {
      isHealed.value = false;
    }, 500);
  }
});

// Helper to get slot label
const getEquipLabel = (key: string) => {
  switch(key) {
    case 'weapon': return 'Оружие';
    case 'armor': return 'Броня';
    case 'shield': return 'Щит';
    case 'scroll': return 'Свиток';
    default: return '';
  }
};
</script>

<template>
  <div class="char-panel">
    <!-- HP BAR -->
    <div class="hp-section">
      <div class="hp-label">HP</div>
      <div class="hp-bar-container" :class="{ 'shake': isDamaged, 'heal-flash': isHealed }">
        <div class="hp-bar-fill" :style="{ width: `${(hp / maxHp) * 100}%` }"></div>
        <div class="hp-text">{{ hp }} / {{ maxHp }}</div>
      </div>
    </div>

    <!-- EQUIPMENT (Doll) -->
    <div class="equipment-section">
      <div class="equip-grid">
        <div v-for="(item, key) in props.equipment" :key="key" class="slot equip-slot" :title="getEquipLabel(key)">
          <div class="slot-label">{{ getEquipLabel(key) }}</div>
          <div v-if="item" class="item-content" :class="{ 'has-icon': item.icon }">
             <img v-if="item.icon" :src="item.icon" class="item-icon" />
             <div v-else>{{ item.name }}</div>
          </div>
          <div v-else class="empty-slot-icon"></div>
        </div>
      </div>
    </div>

    <!-- INVENTORY -->
    <div class="inventory-section">
      <div class="inventory-label">Рюкзак</div>
      <div class="inventory-grid">
        <div 
        v-for="(item, idx) in props.inventory" 
        :key="idx" 
        class="slot inv-slot"
        :title="item ? (item.tooltip || item.name) : ''"
        @click="item ? emit('use-item', item) : null"
      >
          <div v-if="item" class="item-content" :class="{ 'has-icon': item.icon }">
             <img v-if="item.icon" :src="item.icon" class="item-icon" />
             <div v-else>{{ item.name }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.char-panel {
  width: 300px;
  background: #1a1510;
  border: 2px solid #5a4a3a;
  border-radius: 8px;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  color: #d0c0a0;
  font-family: var(--font-main);
  box-shadow: 0 0 20px rgba(0,0,0,0.8);
  height: 85vh; /* Match book height */
  overflow-y: auto;
}

/* HP Bar */
.hp-section {
  width: 100%;
}

.hp-label {
  font-weight: bold;
  margin-bottom: 0.2rem;
  color: #a03030;
}

.hp-bar-container {
  width: 100%;
  height: 24px;
  background: #2b2b2b;
  border: 1px solid #5a4a3a;
  border-radius: 4px;
  position: relative;
  overflow: hidden;
}

.hp-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #8a2a2a, #cc3333);
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

.hp-text {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.9rem;
  font-weight: bold;
  color: #fff;
  text-shadow: 1px 1px 2px black;
  z-index: 1;
}
.hp-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.hp-label {
  font-weight: bold;
  color: #8a2a2a;
}

.hp-bar-container {
  width: 100%;
  height: 24px;
  background: #2b2b2b;
  border: 1px solid #5a4a3a;
  position: relative;
  border-radius: 4px;
  overflow: hidden;
}

.hp-bar-fill {
  height: 100%;
  background: linear-gradient(to right, #8a2a2a, #c03030);
  transition: width 0.3s ease;
}

.hp-text {
  position: absolute;
  top: 0; left: 0; width: 100%; height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.9rem;
  font-weight: bold;
  color: #fff;
  text-shadow: 1px 1px 2px #000;
}

/* Equipment */
.equipment-section {
  flex: 1;
}

.equip-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}

.slot {
  background: rgba(0,0,0,0.3);
  border: 1px dashed #5a4a3a;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  transition: all 0.2s;
  cursor: pointer;
}

.equip-slot {
  height: 100px;
  flex-direction: column;
  justify-content: flex-end;
  padding-bottom: 0.5rem;
}

.equip-slot:hover, .inv-slot:hover {
  background: rgba(90, 74, 58, 0.2);
  border-color: #8a6d3b;
}

.slot-label {
  font-size: 0.8rem;
  color: #5a4a3a;
  text-transform: uppercase;
  margin-bottom: 0.2rem;
}

.empty-slot-icon {
  position: absolute;
  top: 50%; left: 50%;
  transform: translate(-50%, -50%);
  width: 32px; height: 32px;
  opacity: 0.1;
  background: #d0c0a0;
  mask-size: contain;
  -webkit-mask-size: contain;
}

/* Inventory */
.inventory-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.inventory-label {
  font-size: 1rem;
  color: #8a6d3b;
  border-bottom: 1px solid #5a4a3a;
  padding-bottom: 0.2rem;
}

.inventory-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}

.inv-slot {
  aspect-ratio: 1;
}

/* Item Content */
.item-content {
  color: #e3d5c0;
  font-size: 0.9rem;
  text-align: center;
}

.item-content.has-icon {
  width: 100%;
  height: 100%;
  background: #d0c0a0; /* Parchment background for the image to blend against */
  border-radius: 4px;
  overflow: hidden; /* Ensure image doesn't overflow corners */
}
/* Shake Animation */
@keyframes shake {
  0% { transform: translate(1px, 1px) rotate(0deg); }
  10% { transform: translate(-1px, -2px) rotate(-1deg); }
  20% { transform: translate(-3px, 0px) rotate(1deg); }
  30% { transform: translate(3px, 2px) rotate(0deg); }
  40% { transform: translate(1px, -1px) rotate(1deg); }
  50% { transform: translate(-1px, 2px) rotate(-1deg); }
  60% { transform: translate(-3px, 1px) rotate(0deg); }
  70% { transform: translate(3px, 1px) rotate(-1deg); }
  80% { transform: translate(-1px, -1px) rotate(1deg); }
  90% { transform: translate(1px, 2px) rotate(0deg); }
  100% { transform: translate(1px, -2px) rotate(-1deg); }
}

.shake {
  animation: shake 0.5s;
  border-color: red !important;
  box-shadow: 0 0 10px red;
}

.heal-flash {
  animation: heal 0.5s;
  border-color: #00ff00 !important;
  box-shadow: 0 0 10px #00ff00;
}

@keyframes heal {
  0% { transform: scale(1); filter: brightness(1); }
  50% { transform: scale(1.02); filter: brightness(1.5); }
  100% { transform: scale(1); filter: brightness(1); }
}

.item-icon {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 4px;
  mix-blend-mode: multiply;
  display: block; /* Remove inline gap */
}
</style>