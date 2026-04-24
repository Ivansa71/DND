
import { mount } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import GameView from './GameView.vue';

// Mock audio manager
const audioManagerMock = {
  playSFX: vi.fn(),
  setMusic: vi.fn().mockResolvedValue(undefined),
  currentMusic: null
};

// Mock global audioManager
vi.stubGlobal('audioManager', audioManagerMock);

describe('GameView Scenes', () => {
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

  it('brothel_threaten scene has correct buttonText', () => {
    const scene = wrapper.vm.scenes['brothel_threaten'];
    expect(scene).toBeDefined();
    expect(scene.buttonText).toBe('Далее');
    expect(scene.nextScene).toBe('brothel_death_guards');
  });

  it('brothel_drink_start scene option text is "Выпить"', () => {
    const scene = wrapper.vm.scenes['brothel_drink_start'];
    expect(scene).toBeDefined();
    expect(scene.options).toHaveLength(1);
    expect(scene.options[0].text).toBe('Выпить');
    expect(scene.options[0].action).toBe('play_drink_sfx');
  });

  it('brothel_seduce_success scene has correct buttonText', () => {
    const scene = wrapper.vm.scenes['brothel_seduce_success'];
    expect(scene).toBeDefined();
    expect(scene.buttonText).toBe('Далее');
    expect(scene.nextScene).toBe('brothel_go_upstairs');
  });

  it('shield item has correct icon', async () => {
      // Simulate taking shield
      await wrapper.vm.handleAction('take_shield');
      
      const shield = wrapper.vm.equipment.shield;
      expect(shield).toBeDefined();
      expect(shield.name).toBe('Щит');
      expect(shield.icon).toBe('/Щит.jpg');
  });
});
