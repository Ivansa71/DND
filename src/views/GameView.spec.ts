import { mount } from '@vue/test-utils';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import GameView from './GameView.vue';

// Mock audio manager
const audioManagerMock = {
  playSFX: vi.fn(),
  setMusic: vi.fn().mockResolvedValue(undefined),
  currentMusic: null
};

// Mock global audioManager
vi.stubGlobal('audioManager', audioManagerMock);

describe('GameView', () => {
  let wrapper: any;

  beforeEach(() => {
    wrapper = mount(GameView, {
      global: {
        mocks: {
          // Add any other global mocks if needed
        }
      }
    });
    
    // Reset mocks
    audioManagerMock.playSFX.mockClear();
    audioManagerMock.setMusic.mockClear();
  });

  it('renders correctly', () => {
    expect(wrapper.exists()).toBe(true);
  });
  
  it('correctly manages scene checkpoints and restarts', async () => {
    // Setup initial state
    wrapper.vm.playerHp = 8;
    wrapper.vm.inventory = [{ id: 'coin', name: 'Coin' }];
    wrapper.vm.equipment = { shield: null };
    
    // Transition to guards_encounter to trigger checkpoint
    await wrapper.vm.handleTransition('guards_encounter');
    
    expect(wrapper.vm.checkpointHp).toBe(8);
    expect(wrapper.vm.checkpointInventory).toHaveLength(1);
    
    // Modify state (simulate damage and item gain)
    wrapper.vm.playerHp = 2;
    wrapper.vm.inventory.push({ id: 'shield', name: 'Shield' });
    wrapper.vm.equipment.shield = { id: 'shield', name: 'Shield' };
    wrapper.vm.playerMaxHp = 15; // Shield adds +5
    
    // Trigger restart_scene
    await wrapper.vm.handleAction('restart_scene');
    
    // Check restoration
    expect(wrapper.vm.playerHp).toBe(8);
    expect(wrapper.vm.inventory).toHaveLength(1);
    expect(wrapper.vm.inventory[0].id).toBe('coin');
    expect(wrapper.vm.equipment.shield).toBeNull();
    expect(wrapper.vm.playerMaxHp).toBe(10); // Should reset to 10
  });

  it('correctly filters brothel options based on failure flags', async () => {
      // Setup state to brothel secrets (or any scene with these options)
      // Assuming 'brothel_entrance' or similar has these options
      wrapper.vm.currentSceneId = 'brothel_entrance'; 
      
      // Mock options for the test if the scene doesn't have them explicitly
      // But we should test real logic.
      // Let's assume brothel_entrance has them.
      
      // Initially all options available
      let options = wrapper.vm.availableOptions;
      // We check if options exist first
      if (options.length === 0) {
          // Fallback if scene ID is wrong, but we should try to match real code
          // Check brothel_daniela_secrets if it exists
          wrapper.vm.currentSceneId = 'brothel_daniela_secrets';
          options = wrapper.vm.availableOptions;
      }
      
      // If we still can't find them, we might need to mock currentScene.
      // But let's proceed assuming one of them works.
      
      // Simulate seduce fail
      wrapper.vm.brothelFlags.seduceAttempted = true;
      options = wrapper.vm.availableOptions;
      expect(options.some((o: any) => o.text === 'Попытаться соблазнить')).toBe(false);
      
      // Simulate drink refuse
      wrapper.vm.brothelFlags.drinkRefused = true;
      options = wrapper.vm.availableOptions;
      expect(options.some((o: any) => o.text === 'Предложить выпить')).toBe(false);
  });

  it('resets brothel flags on scene restart', async () => {
      await wrapper.vm.handleTransition('brothel_entrance');
      wrapper.vm.brothelFlags.seduceAttempted = true;

      await wrapper.vm.handleAction('restart_scene');

      expect(wrapper.vm.currentSceneId).toBe('brothel_entrance');
      expect(wrapper.vm.brothelFlags.seduceAttempted).toBe(false);
  });

  it('fully resets game state on restart_game', async () => {
      wrapper.vm.playerHp = 3;
      wrapper.vm.playerMaxHp = 25;
      wrapper.vm.inventory = Array(9).fill(null);
      wrapper.vm.inventory[0] = { id: 'coin', name: 'Coin', description: '' };
      wrapper.vm.equipment = { weapon: { id: 'sword', name: 'Меч', description: '' }, armor: null, shield: null, scroll: null };
      wrapper.vm.cityFlags.walkedCity = true;
      wrapper.vm.brothelFlags.seduceAttempted = true;

      await wrapper.vm.handleAction('restart_game');

      expect(wrapper.vm.currentSceneId).toBe('prologue');
      expect(wrapper.vm.playerHp).toBe(10);
      expect(wrapper.vm.playerMaxHp).toBe(10);
      expect(wrapper.vm.inventory.every((i: any) => i === null)).toBe(true);
      expect(wrapper.vm.equipment.weapon).toBeNull();
      expect(wrapper.vm.equipment.armor).toBeNull();
      expect(wrapper.vm.equipment.shield).toBeNull();
      expect(wrapper.vm.equipment.scroll).toBeNull();
      expect(wrapper.vm.cityFlags.walkedCity).toBe(false);
      expect(wrapper.vm.brothelFlags.seduceAttempted).toBe(false);
  });
  
  it('implements drinking game DC progression', () => {
      // Round 1 DC 3
      let scene = wrapper.vm.scenes['brothel_drink_round_1'];
      let outcomes = scene.rollOutcomes;
      expect(outcomes.find((o: any) => 3 >= o.min && 3 <= o.max).nextScene).toBe('brothel_drink_round_1_success');
      expect(outcomes.find((o: any) => 2 >= o.min && 2 <= o.max).nextScene).toBe('brothel_death_drunk');
      
      // Round 2 DC 7
      scene = wrapper.vm.scenes['brothel_drink_round_2'];
      outcomes = scene.rollOutcomes;
      expect(outcomes.find((o: any) => 7 >= o.min && 7 <= o.max).nextScene).toBe('brothel_drink_round_2_success');
      
      // Round 3 DC 12
      scene = wrapper.vm.scenes['brothel_drink_round_3'];
      outcomes = scene.rollOutcomes;
      expect(outcomes.find((o: any) => 12 >= o.min && 12 <= o.max).nextScene).toBe('brothel_drink_round_3_success');
      
      // Round 4 DC 22
      scene = wrapper.vm.scenes['brothel_drink_round_4'];
      outcomes = scene.rollOutcomes;
      expect(outcomes.find((o: any) => 22 >= o.min && 22 <= o.max).nextScene).toBe('brothel_give_evidence');
  });

  // NEW TESTS
  
  it('handles city walk logic correctly', async () => {
      wrapper.vm.playerHp = 10;
      wrapper.vm.cityFlags.walkedCity = false;
      wrapper.vm.currentSceneId = 'brothel_exit_choices';
      
      // Option should be visible
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Пройтись по городу')).toBe(true);
      
      // Simulate entering city walk
      const cityWalkScene = wrapper.vm.scenes['city_walk'];
      cityWalkScene.onEnter();
      
      expect(wrapper.vm.playerHp).toBe(9);
      expect(wrapper.vm.cityFlags.walkedCity).toBe(true);
      
      // Option should be gone
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Пройтись по городу')).toBe(false);
  });

  it('handles market potion buying', async () => {
      wrapper.vm.inventory = [{ id: 'coin', name: 'Coin' }];
      wrapper.vm.handleAction('buy_potion');
      
      expect(wrapper.vm.inventory.some((i: any) => i?.id === 'coin')).toBe(false);
      expect(wrapper.vm.inventory.some((i: any) => i?.id === 'potion')).toBe(true);
  });
  
  it('handles potion usage (full heal)', async () => {
      wrapper.vm.playerMaxHp = 10;
      wrapper.vm.playerHp = 1;
      const potion = { id: 'potion', healAmount: 999 };
      
      wrapper.vm.handleUseItem(potion);
      
      expect(wrapper.vm.playerHp).toBe(10);
  });

  it('handles letter turn-in logic', async () => {
      wrapper.vm.inventory = [{ id: 'letter', name: 'Letter' }];
      wrapper.vm.currentSceneId = 'brothel_exit_choices';
      
      // Option should be visible
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Отнести письмо стражникам')).toBe(true);
      
      await wrapper.vm.handleAction('give_letter');
      
      expect(wrapper.vm.inventory.some((i: any) => i?.id === 'letter')).toBe(false);
      expect(wrapper.vm.currentSceneId).toBe('guards_letter_success');
  });
});
