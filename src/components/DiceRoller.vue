<template>
  <div id="dice-box-container"></div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import DiceBox from '@3d-dice/dice-box';
import { audioManager } from '@/utils/audioManager';

const emit = defineEmits<{
  (e: 'roll-complete', result: number): void
}>();

let box: any = null;
let initPromise: Promise<void> | null = null;

onMounted(() => {
  // Lazy init is handled in roll()
});

const initBox = async () => {
  if (box) return initPromise;
  
  try {
      box = new DiceBox('#dice-box-container', {
        assetPath: '/dice-box/',
        scale: 9, // Increased scale
        theme: 'default',
        gravity: 2, // Slower fall for better visibility
        mass: 5,
        friction: 0.8,
        onScreen: true,
        canvasId: 'dice-canvas-el' // Assign ID to find it later
      });
      
      // Resize observer to ensure canvas matches container
      const container = document.getElementById('dice-box-container');
      if (container) {
         const resizeObserver = new ResizeObserver(() => {
            // If box.canvas exists, we might need to update its size
            const canvas = container.querySelector('canvas');
            if (canvas) {
               canvas.width = container.clientWidth;
               canvas.height = container.clientHeight;
            }
         });
         resizeObserver.observe(container);
      }
    
      const initTimeout = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Init timed out')), 5000)
      );
    
      initPromise = Promise.race([box.init(), initTimeout]).then(() => {
        console.log('DiceBox initialized');
      });
      
      return initPromise;
  } catch (e) {
      console.error("DiceBox construction failed", e);
      box = null;
      throw e;
  }
};

const doFallback = (die: string) => {
  console.log('Using fallback roll for', die);
  const max = parseInt(die.replace('d', '')) || 6;
  setTimeout(() => {
    emit('roll-complete', Math.floor(Math.random() * max) + 1);
  }, 1000); // Small delay to simulate roll
};

const roll = async (die: string) => {
  // Initialize if needed
  try {
     await initBox();
  } catch (e) {
     console.warn('Init failed, using fallback');
     doFallback(die);
     return;
  }

  // Double check box exists
  if (!box) {
    doFallback(die);
    return;
  }
  
  // Custom styling per die type
  let themeColor = '#e3d5c0'; // Default parchment
  
  if (die === 'd4') {
    themeColor = '#800000'; // Red/Rust for D4
  } else if (die === 'd6') {
    themeColor = '#8B4513'; // Wood/Brown for D6
  } else if (die === 'd20') {
    themeColor = '#FFD700'; // Gold for D20
  } else if (die === 'd10') {
    themeColor = '#4B0082'; // Indigo for D10
  } else if (die === 'd12') {
    themeColor = '#2F4F4F'; // Dark Slate Gray for D12
  }
  
  try {
    box.clear();
    
    // Roll the dice
    // Syntax: box.roll('1d4', { themeColor: ... })
    
    // Play sound effect
    audioManager.playSimpleSfx('/audio/кубик.mp3');

    // Create a timeout promise to prevent hanging
    const rollPromise = box.roll(`1${die}`, {
      themeColor: themeColor
    });
    
    const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Roll timed out')), 4000)
    );
    
    // Race against timeout
    const result: any = await Promise.race([rollPromise, timeoutPromise]);
    
    // Result handling
    let total = 0;
    if (Array.isArray(result)) {
        total = result.reduce((acc: number, d: any) => acc + d.value, 0);
    } else if (result && typeof result === 'object') {
        total = (result as any).value || 0;
    }
    
    // Emit result immediately so parent can start timer, 
    // but the physics will have stopped.
    emit('roll-complete', total);
    
  } catch (e) {
    console.error('Roll failed or timed out', e);
    doFallback(die);
  }
};

defineExpose({ roll });
</script>

<style scoped>
#dice-box-container {
  width: 100%;
  height: 100%;
  position: absolute;
  top: 0;
  left: 0;
  z-index: 10;
}

/* Force canvas to fill container */
:deep(canvas) {
  width: 100% !important;
  height: 100% !important;
  display: block;
}
</style>
