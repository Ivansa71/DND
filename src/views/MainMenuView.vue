<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { audioManager } from '@/utils/audioManager';
import ModalBase from '@/components/ModalBase.vue';

const router = useRouter();
const showLoadModal = ref(false);
const showDisclaimerModal = ref(false);

const ensureAudio = () => {
  audioManager.playMusic().catch(() => {
    // Silently fail on autoplay block, will retry on next click
  });
};

const startNewGame = () => {
  ensureAudio(); // Try again just in case
  showDisclaimerModal.value = true;
};

const confirmStartNewGame = () => {
  ensureAudio();
  showDisclaimerModal.value = false;
  router.push('/game');
};

const openLoadGame = () => {
  showLoadModal.value = true;
};

const handleGlobalClick = () => {
  ensureAudio();
};

onMounted(() => {
  ensureAudio();
  window.addEventListener('click', handleGlobalClick);
});

onUnmounted(() => {
  window.removeEventListener('click', handleGlobalClick);
});
</script>

<template>
  <div class="menu-container">
    <div class="background-overlay"></div>
    <div class="fog-layer"></div>
    
    <div class="content">
      <h1 class="title">Наследник Старых Стен</h1>
      
      <div class="menu-buttons">
        <button class="menu-btn" @click="startNewGame">
          <span class="btn-text">Начать игру</span>
          <div class="btn-border"></div>
        </button>
      </div>

      <div class="footer">
        <span class="version">v0.0.1</span>
      </div>
    </div>

    <ModalBase :show="showLoadModal" title="Load Game" @close="showLoadModal = false">
      <div class="load-modal-content">
        <p>No saves found in the archives.</p>
        <div class="modal-actions">
          <button class="modal-btn" @click="showLoadModal = false">Close</button>
        </div>
      </div>
    </ModalBase>

    <ModalBase :show="showDisclaimerModal" title="Внимание" @close="showDisclaimerModal = false">
      <div class="load-modal-content">
        <p>Схожесть игровых персонажей с реальными людьми НЕ является случайным!</p>
        <div class="modal-actions">
          <button class="modal-btn" @click="confirmStartNewGame">Играть</button>
        </div>
      </div>
    </ModalBase>
  </div>
</template>

<style scoped>
.menu-container {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background-color: #000;
  /* Use the tavern background */
  background-image: url('/tavern_bg.jpg');
  background-size: cover;
  background-position: center;
  color: var(--color-text);
  display: flex;
  justify-content: center;
  align-items: center;
  font-family: var(--font-main);
}

/* Darken the background to make text readable */
.background-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: radial-gradient(circle at center, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.85) 90%);
  z-index: 0;
}

.fog-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 200%;
  height: 100%;
  background: linear-gradient(to right, transparent 0%, rgba(10, 5, 0, 0.2) 50%, transparent 100%);
  animation: fogMove 30s infinite linear;
  z-index: 1;
  pointer-events: none;
}

@keyframes fogMove {
  0% { transform: translateX(-50%); }
  100% { transform: translateX(0%); }
}

.content {
  position: relative;
  z-index: 10;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 3.5rem;
  animation: fadeIn 2s ease-out;
  padding: 2rem;
  background: rgba(0, 0, 0, 0.3); /* Slight backdrop for content area */
  border-radius: 20px;
  box-shadow: 0 0 50px rgba(0,0,0,0.5);
  border: 1px solid rgba(255, 255, 255, 0.05);
}

.title {
  font-family: var(--font-title);
  font-size: 5rem;
  text-transform: uppercase;
  letter-spacing: 0.2rem;
  margin: 0;
  color: var(--color-gold);
  text-shadow: 
    0 2px 0 #e9e8d8,
    0 0 10px rgba(226, 169, 10, 0.5),
    0 0 30px rgba(221, 218, 10, 0.8);
  border-bottom: 2px solid transparent;
  background: linear-gradient(to bottom, #ffd700, #8a6d3b);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 0 5px rgba(0,0,0,0.8));
}

.menu-buttons {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  align-items: center;
}

/* Medieval Button Style */
.menu-btn {
  background: rgba(20, 10, 5, 0.9);
  border: none;
  color: var(--color-gold);
  padding: 1.2rem 4rem;
  font-size: 1.4rem;
  font-family: var(--font-main);
  text-transform: uppercase;
  cursor: pointer;
  position: relative;
  min-width: 300px;
  transition: all 0.3s ease;
  box-shadow: 0 4px 10px rgba(0,0,0,0.5);
}

/* Custom Border Effect */
.menu-btn::before {
  content: '';
  position: absolute;
  top: 4px; left: 4px; right: 4px; bottom: 4px;
  border: 1px solid var(--color-gold-dim);
  opacity: 0.5;
  transition: opacity 0.3s;
}

.menu-btn::after {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  border: 2px solid var(--color-gold-dim);
  clip-path: polygon(
    0 10px, 10px 0, 
    calc(100% - 10px) 0, 100% 10px, 
    100% calc(100% - 10px), calc(100% - 10px) 100%, 
    10px 100%, 0 calc(100% - 10px)
  );
  transition: all 0.3s;
}

.menu-btn:hover {
  background: rgba(40, 20, 10, 0.95);
  transform: translateY(-2px);
  color: #ffe;
  text-shadow: 0 0 10px var(--color-gold);
}

.menu-btn:hover::after {
  border-color: var(--color-gold);
  box-shadow: 0 0 15px rgba(197, 160, 89, 0.3);
}

.menu-btn:active {
  transform: translateY(1px);
}

.footer {
  margin-top: 2rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  font-size: 0.9rem;
  color: #888;
}

.text-btn {
  background: none;
  border: none;
  color: #8a6d3b;
  cursor: pointer;
  font-family: inherit;
  font-size: inherit;
  text-decoration: none;
  transition: color 0.3s;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.text-btn:hover {
  color: var(--color-gold);
  text-shadow: 0 0 5px rgba(197, 160, 89, 0.5);
}

.music-control {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.music-toast {
  color: #c55;
  font-size: 0.8rem;
  margin-top: 0.5rem;
  font-style: italic;
}

/* Modal Content Styles */
.load-modal-content {
  text-align: center;
  padding: 1rem;
}

.modal-actions {
  margin-top: 2rem;
  display: flex;
  justify-content: center;
}

.modal-btn {
  background: #3a2a1a;
  color: var(--color-text);
  border: 1px solid var(--color-gold-dim);
  padding: 0.5rem 2rem;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.2s;
  text-transform: uppercase;
}

.modal-btn:hover {
  background: #4a3a2a;
  border-color: var(--color-gold);
  color: #fff;
}

/* Animations */
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
