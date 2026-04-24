<template>
  <div class="dice-test">
    <h1>Dice Box Test</h1>
    <div class="controls">
      <button @click="initBox">Init DiceBox</button>
      <button @click="rollDice" :disabled="!ready">Roll d20</button>
    </div>
    <div class="status">
      Status: {{ status }}
    </div>
    <div class="logs">
      <div v-for="(log, i) in logs" :key="i">{{ log }}</div>
    </div>
    <div id="dice-box-test-container"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import DiceBox from '@3d-dice/dice-box';

const status = ref('Waiting to init...');
const ready = ref(false);
const logs = ref<string[]>([]);
let box: any = null;

const addLog = (msg: string) => {
  logs.value.push(`${new Date().toLocaleTimeString()} - ${msg}`);
  console.log(`[DiceTest] ${msg}`);
};

const initBox = async () => {
  status.value = 'Initializing...';
  addLog('Starting initialization...');
  
  try {
    // Check if files exist via fetch before init
    try {
      addLog('Checking for ammo.wasm.wasm...');
      const resp = await fetch('/dice-box/ammo/ammo.wasm.wasm');
      addLog(`ammo.wasm.wasm status: ${resp.status}`);
    } catch (e) {
      addLog(`Failed to fetch ammo: ${e}`);
    }

    box = new DiceBox('#dice-box-test-container', {
      assetPath: '/dice-box/',
      scale: 9, 
      theme: 'default',
      gravity: 2, // Slower fall
      mass: 5,
      friction: 0.8,
      onScreen: true
    });

    // Manual canvas resize fix
    const container = document.getElementById('dice-box-test-container');
    if (container) {
       const resizeObserver = new ResizeObserver(() => {
          const canvas = container.querySelector('canvas');
          if (canvas) {
             canvas.width = container.clientWidth;
             canvas.height = container.clientHeight;
          }
       });
       resizeObserver.observe(container);
    }

    addLog('DiceBox instance created. Calling init()...');
    await box.init();
    status.value = 'Ready';
    ready.value = true;
    addLog('Initialization complete!');
  } catch (err: any) {
    status.value = 'Error';
    addLog(`Error during init: ${err.message || err}`);
    console.error(err);
  }
};

const rollDice = async () => {
  if (!box) return;
  addLog('Rolling d20...');
  try {
    const result = await box.roll('1d20');
    addLog(`Roll result: ${JSON.stringify(result)}`);
  } catch (err: any) {
    addLog(`Roll error: ${err}`);
  }
};
</script>

<style scoped>
.dice-test {
  padding: 20px;
  background: #222;
  color: #fff;
  min-height: 100vh;
}
.controls {
  margin-bottom: 20px;
}
button {
  margin-right: 10px;
  padding: 10px 20px;
  cursor: pointer;
}
.logs {
  background: #000;
  border: 1px solid #444;
  padding: 10px;
  height: 200px;
  overflow-y: auto;
  font-family: monospace;
  margin-bottom: 20px;
}
#dice-box-test-container {
  width: 100%;
  height: 400px;
  background: #333;
  position: relative;
}
:deep(canvas) {
  width: 100% !important;
  height: 100% !important;
}
</style>
