<script setup lang="ts">
import { onMounted, onUnmounted, watch, nextTick, ref } from 'vue';

const props = defineProps<{
  show: boolean;
  title?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const closeBtnRef = ref<HTMLButtonElement | null>(null);

const close = () => {
  emit('close');
};

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.show) {
    close();
  }
};

watch(() => props.show, (newVal) => {
  if (newVal) {
    nextTick(() => {
      closeBtnRef.value?.focus();
    });
  }
});

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="show" class="modal-overlay" @click.self="close">
        <div class="modal-content" role="dialog" aria-modal="true" :aria-label="title">
          <header class="modal-header">
            <h3 v-if="title">{{ title }}</h3>
            <button 
              ref="closeBtnRef" 
              class="close-btn" 
              @click="close" 
              aria-label="Close"
            >
              &times;
            </button>
          </header>
          <div class="modal-body">
            <slot></slot>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(2px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.modal-content {
  background: #1a0f05;
  border: 2px solid var(--color-gold-dim);
  box-shadow: 0 0 30px rgba(0, 0, 0, 0.9);
  color: var(--color-text);
  min-width: 300px;
  max-width: 500px;
  padding: 1.5rem;
  position: relative;
  font-family: var(--font-main);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--color-gold-dim);
  padding-bottom: 0.5rem;
}

.modal-header h3 {
  margin: 0;
  font-family: var(--font-title);
  text-transform: uppercase;
  letter-spacing: 1px;
  color: var(--color-gold); 
}

.close-btn {
  background: transparent;
  border: none;
  color: #888;
  font-size: 1.5rem;
  cursor: pointer;
  line-height: 1;
  padding: 0 0.5rem;
  transition: color 0.2s;
}

.close-btn:hover {
  color: #fff;
}

/* Transitions */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.3s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-active .modal-content,
.modal-leave-active .modal-content {
  transition: transform 0.3s ease;
}

.modal-enter-from .modal-content,
.modal-leave-to .modal-content {
  transform: translateY(-20px);
}
</style>
