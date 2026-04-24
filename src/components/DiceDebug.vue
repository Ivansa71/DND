<template>
  <div class="dice-test-container">
    <h2>DiceBox Diagnostics</h2>
    <div class="logs">
      <div v-for="(log, i) in logs" :key="i" :class="log.type">{{ log.msg }}</div>
    </div>
    <div class="controls">
      <button @click="checkAssets">Check Assets</button>
      <button @click="initBox">Init DiceBox</button>
      <button @click="roll">Roll D6</button>
      <button @click="close">Close</button>
    </div>
    <div id="debug-dice-container"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import DiceBox from '@3d-dice/dice-box';

const emit = defineEmits(['close']);
const logs = ref<{type: string, msg: string}[]>([]);

const log = (msg: string, type = 'info') => {
  logs.value.push({ type, msg: `[${new Date().toLocaleTimeString()}] ${msg}` });
};

const checkAssets = async () => {
  log('Checking assets...');
  const files = [
    '/dice-box/assets/ammo/ammo.wasm.wasm',
    '/dice-box/assets/themes/default/default.json',
    '/dice-box/assets/themes/default/diffuse-dark.png'
  ];
  
  for (const file of files) {
    try {
      const res = await fetch(file);
      if (res.ok) {
        log(`OK: ${file}`, 'success');
      } else {
        log(`FAIL: ${file} (${res.status})`, 'error');
      }
    } catch (e) {
      log(`ERR: ${file} - ${e}`, 'error');
    }
  }
};

let box: any = null;

const initBox = async () => {
  if (box) {
    log('Box already created');
    return;
  }
  
  try {
    log('Creating DiceBox instance...');
    box = new DiceBox('#debug-dice-container', {
      assetPath: '/dice-box/', // Trailing slash is important
      scale: 6
    });
    
    log('Calling box.init()...');
    await box.init();
    log('Box initialized successfully!', 'success');
  } catch (e: any) {
    log(`Init failed: ${e.message || e}`, 'error');
    console.error(e);
  }
};

const roll = async () => {
  if (!box) {
    log('Init box first!', 'warning');
    return;
  }
  
  try {
    log('Rolling d6...');
    const res = await box.roll('1d6');
    log(`Result: ${JSON.stringify(res)}`, 'success');
  } catch (e: any) {
    log(`Roll error: ${e}`, 'error');
  }
};

const close = () => {
    emit('close');
};

onMounted(() => {
    log('Diagnostics mounted');
});
</script>

<style scoped>
.dice-test-container {
  position: fixed;
  top: 0; left: 0; width: 100vw; height: 100vh;
  background: rgba(0,0,0,0.9);
  z-index: 9999;
  color: #0f0;
  font-family: monospace;
  padding: 20px;
  display: flex;
  flex-direction: column;
}
.logs {
  flex: 1;
  overflow-y: auto;
  border: 1px solid #333;
  padding: 10px;
  margin-bottom: 10px;
}
.error { color: #f55; }
.success { color: #5f5; }
.warning { color: #ff5; }
.controls {
  display: flex;
  gap: 10px;
  margin-bottom: 20px;
}
button {
  padding: 10px 20px;
  background: #333;
  color: white;
  border: 1px solid #555;
  cursor: pointer;
}
#debug-dice-container {
  width: 300px;
  height: 300px;
  background: rgba(255,255,255,0.1);
  border: 1px solid #fff;
  position: absolute;
  right: 20px;
  bottom: 20px;
}
</style>