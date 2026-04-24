<script setup lang="ts">
interface Props {
  item: {
    name: string;
    description: string;
    icon?: string;
  };
}

const { item } = defineProps<Props>();
const emit = defineEmits(['close']);
</script>

<template>
  <div class="modal-overlay" @click.self="emit('close')">
    <div class="modal-content">
      <div class="item-display">
        <!-- Placeholder for image if not provided -->
        <div v-if="item.icon" class="item-image-container">
           <img :src="item.icon" :alt="item.name" class="item-image" />
        </div>
        <div v-else class="item-placeholder">?</div>
      </div>
      
      <h2 class="item-title">{{ item.name }}</h2>
      <p class="item-desc">{{ item.description }}</p>
      
      <button class="close-btn" @click="emit('close')">Снарядить</button>
    </div>
  </div>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.8);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 3000;
  backdrop-filter: blur(5px);
}

.modal-content {
  background: #1a1510;
  border: 2px solid #8a6d3b;
  border-radius: 8px;
  padding: 2rem;
  width: 400px;
  max-width: 90%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  box-shadow: 0 0 30px rgba(138, 109, 59, 0.3);
  color: #e3d5c0;
  text-align: center;
  animation: popIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

.item-display {
  width: 120px;
  height: 120px;
  background: #d0c0a0; /* Use a light parchment color so the multiply effect looks good (stew on parchment) */
  border: 2px solid #5a4a3a;
  border-radius: 50%;
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
  box-shadow: inset 0 0 20px rgba(0,0,0,0.5);
}

.item-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  mix-blend-mode: multiply; /* Remove white background */
}

.item-image-container {
  width: 100%;
  height: 100%;
}

.item-placeholder {
  font-size: 3rem;
  color: #5a4a3a;
}

.item-title {
  font-family: var(--font-header, serif);
  font-size: 1.8rem;
  color: #ffaa00;
  margin: 0;
  text-shadow: 2px 2px 4px black;
}

.item-desc {
  font-size: 1.1rem;
  line-height: 1.5;
  color: #d0c0a0;
}

.close-btn {
  background: linear-gradient(180deg, #5a4a3a 0%, #3a2a1a 100%);
  border: 1px solid #8a6d3b;
  color: #e3d5c0;
  padding: 0.8rem 2rem;
  font-size: 1.1rem;
  cursor: pointer;
  border-radius: 4px;
  transition: all 0.2s;
}

.close-btn:hover {
  background: linear-gradient(180deg, #6a5a4a 0%, #4a3a2a 100%);
  transform: translateY(-2px);
  box-shadow: 0 4px 8px rgba(0,0,0,0.5);
}

@keyframes popIn {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}
</style>
