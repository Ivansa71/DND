import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router';
import MainMenuView from '@/views/MainMenuView.vue';
import GameView from '@/views/GameView.vue';
import DiceTestView from '@/views/DiceTestView.vue';

const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    name: 'MainMenu',
    component: MainMenuView,
  },
  {
    path: '/test-dice',
    name: 'DiceTest',
    component: DiceTestView,
  },
  {
    path: '/game',
    name: 'Game',
    component: GameView,
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

export default router;
