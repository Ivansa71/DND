import { createApp } from 'vue';
import router from './router';
import App from './App.vue';
import { audioManager } from '@/utils/audioManager';

// Clean up any default style import if it conflicts, 
// but we might want to keep it if it has useful resets. 
// For now, I'll assume App.vue has what we need or I can clear style.css
import './style.css'; 

const app = createApp(App);
app.use(router);
app.mount('#app');

// Attempt to play music immediately upon app bootstrap
audioManager.playMusic().catch((e) => {
  console.log("Autoplay blocked at bootstrap, waiting for interaction", e);
});
