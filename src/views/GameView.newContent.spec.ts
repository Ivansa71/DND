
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

describe('GameView New Content', () => {
  let wrapper: any;

  beforeEach(() => {
    vi.useRealTimers();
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

  it('handles keeper wife scroll acquisition', async () => {
      // Setup state
      wrapper.vm.currentSceneId = 'keeper_wife_explanation';
      
      // Trigger take_scroll
      await wrapper.vm.handleAction('take_scroll');
      
      // Check inventory/equipment
      expect(wrapper.vm.equipment.scroll).toBeDefined();
      expect(wrapper.vm.equipment.scroll.name).toBe('Свиток');
      expect(wrapper.vm.equipment.scroll.description).toContain('Хоп мусарок');
      
      // Check Modal
      expect(wrapper.vm.showItemModal).toBe(true);
      expect(wrapper.vm.currentItem.id).toBe('scroll');
      
      // Check transition
      expect(wrapper.vm.currentSceneId).toBe('keeper_wife_post_scroll');
  });

  it('handles zaychik riddle wrong answers logic', async () => {
      wrapper.vm.currentSceneId = 'zaychik_riddle';
      wrapper.vm.playerHp = 10;
      
      // 1. Wrong: "На меня"
      await wrapper.vm.handleAction('zaychik_wrong_me');
      expect(wrapper.vm.playerHp).toBe(9); // -1 HP
      expect(wrapper.vm.zaychikFlags.triedMe).toBe(true);
      expect(wrapper.vm.currentSceneId).toBe('zaychik_wrong_feedback');
      
      // Check filtering
      // We need to re-mount or force update computed if needed, but Vue Test Utils usually handles reactivity
      // Verify "На меня" is not in availableOptions
      // Reset scene to riddle to check options
      wrapper.vm.currentSceneId = 'zaychik_riddle';
      const options = wrapper.vm.availableOptions;
      expect(options.some((o: any) => o.text === 'На меня')).toBe(false);
      expect(options.some((o: any) => o.text === 'На небо')).toBe(true);
  });

  it('handles zaychik armor acquisition', async () => {
      wrapper.vm.currentSceneId = 'zaychik_success';
      wrapper.vm.playerMaxHp = 10;
      wrapper.vm.playerHp = 10;
      
      await wrapper.vm.handleAction('take_armor');
      
      expect(wrapper.vm.equipment.armor).toBeDefined();
      expect(wrapper.vm.equipment.armor.name).toBe('Доспехи');
      expect(wrapper.vm.playerMaxHp).toBe(25); // +15
      expect(wrapper.vm.playerHp).toBe(25); // Healed +15
      expect(wrapper.vm.currentSceneId).toBe('zaychik_post_armor');
  });

  it('starts Artem dialogue in wizard shop', () => {
      const scene = wrapper.vm.scenes['wizard_shop_enter'];
      expect(scene).toBeDefined();
      expect(scene.speakerName).toBe('Артем');
      expect(scene.rightImage).toBe('/Артем.png');
      expect(scene.options.some((o: any) => o.text === 'Откуда ты знал?')).toBe(true);
  });

  it('routes Artem wrong riddle answers to club offer', async () => {
      wrapper.vm.currentSceneId = 'artem_riddle_1';
      await wrapper.vm.handleAction('artem_r1_wrong');
      expect(wrapper.vm.currentSceneId).toBe('artem_club_offer');
  });

  it('equips club as weapon and enters risk intro', async () => {
      wrapper.vm.currentSceneId = 'artem_club_offer';
      await wrapper.vm.handleAction('take_club');
      expect(wrapper.vm.equipment.weapon).toBeDefined();
      expect(wrapper.vm.equipment.weapon.name).toBe('Дубинка');
      expect(wrapper.vm.equipment.weapon.icon).toBe('/дубинка.png');
      expect(wrapper.vm.showItemModal).toBe(true);
      expect(wrapper.vm.currentItem.id).toBe('club');
      expect(wrapper.vm.currentSceneId).toBe('artem_risk_intro');
  });

  it('applies risk wrong penalty to max HP', async () => {
      wrapper.vm.playerMaxHp = 20;
      wrapper.vm.playerHp = 20;
      await wrapper.vm.handleAction('artem_risk_wrong');
      expect(wrapper.vm.playerMaxHp).toBe(15);
      expect(wrapper.vm.playerHp).toBe(15);
      expect(wrapper.vm.currentSceneId).toBe('artem_thrown_out');
  });

  it('applies wake up bonus to max HP', async () => {
      wrapper.vm.playerMaxHp = 10;
      wrapper.vm.playerHp = 2;
      await wrapper.vm.handleAction('artem_wake_up');
      expect(wrapper.vm.playerMaxHp).toBe(25);
      expect(wrapper.vm.playerHp).toBe(17);
      expect(wrapper.vm.currentSceneId).toBe('artem_woke_up');
  });

  it('adds merchant encounter after Artem street exit', () => {
      const scene = wrapper.vm.scenes['artem_outside'];
      expect(scene).toBeDefined();
      expect(scene.buttonText).toBe('Продолжить путь');
      expect(scene.nextScene).toBe('merchant_walk_past');

      const merchant = wrapper.vm.scenes['merchant_walk_past'];
      expect(merchant).toBeDefined();
      expect(merchant.options.some((o: any) => o.text === 'Подойти')).toBe(true);
      expect(merchant.options.some((o: any) => o.text === 'Пройти мимо')).toBe(true);
  });

  it('applies merchant strength fail damage and transitions to fail scene', async () => {
      vi.useFakeTimers();
      wrapper.vm.currentSceneId = 'merchant_lift_roll';
      wrapper.vm.playerHp = 10;
      wrapper.vm.onDiceRollComplete(1);
      vi.advanceTimersByTime(4500);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.playerHp).toBe(6);
      expect(wrapper.vm.currentSceneId).toBe('merchant_lift_fail');
  });

  it('transitions merchant strength success to reward scene', async () => {
      vi.useFakeTimers();
      wrapper.vm.currentSceneId = 'merchant_lift_roll';
      wrapper.vm.playerHp = 10;
      wrapper.vm.onDiceRollComplete(13);
      vi.advanceTimersByTime(4500);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.playerHp).toBe(10);
      expect(wrapper.vm.currentSceneId).toBe('merchant_lift_success');
  });

  it('filters Katya guard options by scroll presence', () => {
      wrapper.vm.currentSceneId = 'katya_guards_intro';
      wrapper.vm.equipment.scroll = null;
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Прочитать свиток вслух')).toBe(false);

      wrapper.vm.equipment.scroll = { id: 'scroll', name: 'Свиток', description: '', icon: '/свиток.jpg' };
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Прочитать свиток вслух')).toBe(true);
  });

  it('consumes scroll when entering Katya scroll roll scene', async () => {
      wrapper.vm.equipment.scroll = { id: 'scroll', name: 'Свиток', description: '', icon: '/свиток.jpg' };
      await wrapper.vm.handleTransition('katya_guards_scroll_roll');
      expect(wrapper.vm.equipment.scroll).toBeNull();
  });

  it('filters Katya letter options by letter presence', () => {
      wrapper.vm.currentSceneId = 'katya_guards_approach';
      wrapper.vm.inventory = Array(9).fill(null);
      wrapper.vm.inventory[0] = { id: 'letter', name: 'Письмо', description: '', icon: '/письмо.jpg' };
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Отдать компромат')).toBe(true);
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Я не смог его добыть')).toBe(false);
  });

  it('filters Katya cossack compromat option by letter presence', () => {
      wrapper.vm.currentSceneId = 'katya_cossack_confront';
      wrapper.vm.inventory = Array(9).fill(null);
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Предъявить компромат')).toBe(false);

      wrapper.vm.inventory[0] = { id: 'letter', name: 'Письмо', description: '', icon: '/письмо.jpg' };
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Предъявить компромат')).toBe(true);
  });

  it('starts cossack fight as 1v1 after compromat', async () => {
      expect(wrapper.vm.scenes.katya_cossack_compromat.nextScene).toBe('katya_cossack_duel_init_enemy_first');

      await wrapper.vm.handleTransition('katya_cossack_duel_init_enemy_first');
      expect(wrapper.vm.enemies).toHaveLength(1);
      expect(wrapper.vm.enemies[0].name).toBe('Казак');
      expect(wrapper.vm.combatTurnOrder).toEqual(['player', 'Казак']);
      expect(wrapper.vm.combatTurnIndex).toBe(1);
      expect(wrapper.vm.currentSceneId).toBe('combat_enemy_damage');
  });

  it('consumes letter when entering cossack compromat scene', async () => {
      wrapper.vm.inventory = Array(9).fill(null);
      wrapper.vm.inventory[0] = { id: 'letter', name: 'Письмо', description: '', icon: '/письмо.jpg' };

      await wrapper.vm.handleTransition('katya_cossack_compromat');
      expect(wrapper.vm.inventory.some((i: any) => i?.id === 'letter')).toBe(false);
  });

  it('renders cossack men HP bars in one row', async () => {
      await wrapper.vm.handleTransition('katya_cossack_intro');
      await wrapper.vm.$nextTick();

      expect(wrapper.find('.enemies-container').exists()).toBe(true);
      expect(wrapper.find('.enemy-hp-row').exists()).toBe(true);
      expect(wrapper.findAll('.enemy-hp-row .enemy-hp-wrapper')).toHaveLength(2);
  });

  it('branches leaving with Katya based on guardsKilled flag', async () => {
      await wrapper.vm.handleTransition('katya_after_rescue');
      wrapper.vm.cityFlags.guardsKilled = true;
      await wrapper.vm.handleAction('katya_leave_with_katya');
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('tavern_return_hero');

      await wrapper.vm.handleTransition('katya_after_rescue');
      wrapper.vm.cityFlags.guardsKilled = false;
      await wrapper.vm.handleAction('katya_leave_with_katya');
      await wrapper.vm.$nextTick();
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('katya_guards_after_home_intro');
  });

  it('restarts Katya house death to katya_after_rescue', async () => {
      await wrapper.vm.handleTransition('katya_after_rescue');
      await wrapper.vm.handleTransition('katya_house_fanfics_death');
      await wrapper.vm.handleAction('restart_scene');
      expect(wrapper.vm.currentSceneId).toBe('katya_after_rescue');
  });

  it('filters post-Katya guards scroll option by scroll presence', async () => {
      wrapper.vm.equipment.scroll = null;
      await wrapper.vm.handleTransition('katya_guards_after_home_intro');
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Прочитать свиток')).toBe(false);

      wrapper.vm.equipment.scroll = { id: 'scroll', name: 'Свиток', description: '', icon: '/свиток.jpg' };
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'Прочитать свиток')).toBe(true);
  });

  it('post-Katya guards flee roll success goes to tavern', async () => {
      vi.useFakeTimers();
      await wrapper.vm.handleTransition('katya_guards_after_home_flee_roll');
      wrapper.vm.onDiceRollComplete(10);
      vi.advanceTimersByTime(4500);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('tavern_return_hero');
  });

  it('post-Katya guards flee roll fail starts combat with guards first', async () => {
      vi.useFakeTimers();
      wrapper.vm.equipment.armor = null;
      await wrapper.vm.handleTransition('katya_guards_after_home_flee_roll');
      wrapper.vm.onDiceRollComplete(9);
      vi.advanceTimersByTime(4500);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('katya_guards_after_home_flee_fail');

      await wrapper.vm.handleTransition('katya_guards_after_home_attack_init_enemy_first');
      expect(wrapper.vm.currentSceneId).toBe('combat_enemy_damage');
  });

  it('hides enemy HP bars outside guards/boss/combat scenes', async () => {
      wrapper.vm.enemies = [{ name: 'Илья', hp: 25, maxHp: 25 }];

      wrapper.vm.currentSceneId = 'brothel_entrance';
      await wrapper.vm.$nextTick();
      expect(wrapper.find('.enemies-container').exists()).toBe(false);

      wrapper.vm.currentSceneId = 'guards_deny_final';
      await wrapper.vm.$nextTick();
      expect(wrapper.find('.enemies-container').exists()).toBe(true);
  });

  it('applies nat1 on player penetration as fail with -5 self damage', async () => {
      vi.useFakeTimers();

      wrapper.vm.equipment.weapon = { id: 'sword', name: 'Меч', description: '', icon: '/меч.png' };
      wrapper.vm.equipment.armor = null;
      wrapper.vm.playerHp = 10;

      await wrapper.vm.handleTransition('guards_attack_init');
      await wrapper.vm.handleAction('combat_attack:Илья');
      expect(wrapper.vm.currentSceneId).toBe('combat_player_penetration');

      wrapper.vm.onDiceRollComplete(1);
      vi.advanceTimersByTime(2600);
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.playerHp).toBe(5);
      expect(wrapper.vm.currentSceneId).toBe('combat_info');
      expect(wrapper.vm.scenes.combat_info.nextScene).toBe('combat_enemy_damage');
      expect(wrapper.vm.scenes.combat_info.leftText.join(' ')).toContain('5');
  });

  it('applies nat20 on player penetration as +5 to next damage only', async () => {
      vi.useFakeTimers();

      wrapper.vm.equipment.weapon = { id: 'sword', name: 'Меч', description: '', icon: '/меч.png' };
      wrapper.vm.equipment.armor = null;
      wrapper.vm.playerHp = 10;

      await wrapper.vm.handleTransition('guards_attack_init');

      const ilya = wrapper.vm.enemies.find((e: any) => e.name === 'Илья');
      expect(ilya).toBeDefined();
      const hp0 = ilya.hp;

      await wrapper.vm.handleAction('combat_attack:Илья');
      expect(wrapper.vm.currentSceneId).toBe('combat_player_penetration');

      wrapper.vm.onDiceRollComplete(20);
      vi.advanceTimersByTime(2600);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('combat_player_damage');

      wrapper.vm.onDiceRollComplete(3);
      vi.advanceTimersByTime(2600);
      await wrapper.vm.$nextTick();
      expect(ilya.hp).toBe(hp0 - 8);

      wrapper.vm.currentSceneId = 'combat_player_damage';
      wrapper.vm.combatTarget = 'Илья';
      wrapper.vm.onDiceRollComplete(3);
      vi.advanceTimersByTime(2600);
      await wrapper.vm.$nextTick();
      expect(ilya.hp).toBe(hp0 - 11);
  });

  it('applies nat20 on enemy penetration as +5 to next enemy damage', async () => {
      vi.useFakeTimers();

      wrapper.vm.equipment.weapon = { id: 'sword', name: 'Меч', description: '', icon: '/меч.png' };
      wrapper.vm.equipment.armor = { id: 'armor', name: 'Доспехи', description: '', icon: '/броня.png' };
      wrapper.vm.playerHp = 10;

      await wrapper.vm.handleTransition('guards_attack_init');

      wrapper.vm.combatTurnIndex = wrapper.vm.combatTurnOrder.indexOf('Илья');
      await wrapper.vm.handleTransition('combat_enemy_penetration');
      expect(wrapper.vm.currentSceneId).toBe('combat_enemy_penetration');

      wrapper.vm.onDiceRollComplete(20);
      vi.advanceTimersByTime(2600);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('combat_enemy_damage');

      wrapper.vm.onDiceRollComplete(3);
      vi.advanceTimersByTime(2600);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.playerHp).toBe(2);
  });

  it('branches after merchant based on metGuardsAfterBrothel flag', async () => {
      wrapper.vm.cityFlags.metGuardsAfterBrothel = true;
      await wrapper.vm.handleTransition('post_merchant_check');
      expect(wrapper.vm.currentSceneId).toBe('katya_cossack_intro');

      wrapper.vm.cityFlags.metGuardsAfterBrothel = false;
      await wrapper.vm.handleTransition('post_merchant_check');
      expect(wrapper.vm.currentSceneId).toBe('katya_guards_intro');
  });

  it('branches after merchant to cossack if guards were killed', async () => {
      wrapper.vm.cityFlags.metGuardsAfterBrothel = false;
      wrapper.vm.cityFlags.guardsKilled = true;
      await wrapper.vm.handleTransition('post_merchant_check');
      expect(wrapper.vm.currentSceneId).toBe('katya_cossack_intro');
  });

  it('skips dead enemy turns in new combat flow', async () => {
      vi.useFakeTimers();

      wrapper.vm.equipment.weapon = { id: 'sword', name: 'Меч', description: '', icon: '/меч.png' };
      wrapper.vm.equipment.armor = { id: 'armor', name: 'Доспехи', description: '', icon: '/броня.png' };

      await wrapper.vm.handleTransition('guards_attack_init');
      expect(wrapper.vm.currentSceneId).toBe('combat_player_choose');

      const ilya = wrapper.vm.enemies.find((e: any) => e.name === 'Илья');
      expect(ilya).toBeDefined();
      ilya.hp = 1;

      await wrapper.vm.handleAction('combat_attack:Илья');
      expect(wrapper.vm.currentSceneId).toBe('combat_player_penetration');

      wrapper.vm.onDiceRollComplete(20);
      vi.advanceTimersByTime(4500);
      await wrapper.vm.$nextTick();
      expect(wrapper.vm.currentSceneId).toBe('combat_player_damage');

      wrapper.vm.onDiceRollComplete(5);
      vi.advanceTimersByTime(4500);
      await wrapper.vm.$nextTick();

      expect(ilya.hp).toBe(0);
      expect(wrapper.vm.currentSceneId).toBe('combat_info');
      expect(wrapper.vm.scenes.combat_info.nextScene).toBe('combat_enemy_penetration');
  });

  it('shows tavern credits 20 seconds after birthday text', async () => {
      vi.useFakeTimers();

      await wrapper.vm.handleTransition('tavern_return_reward');
      vi.advanceTimersByTime(2500);
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.currentSceneId).toBe('tavern_return_reward');
      expect(wrapper.vm.scenes.tavern_return_reward.buttonText).toBeUndefined();

      vi.advanceTimersByTime(20000);
      await wrapper.vm.$nextTick();

      expect(wrapper.vm.scenes.tavern_return_reward.leftText.some((l: string) => l.includes('Игра посвещена'))).toBe(true);
      expect(wrapper.vm.currentLines.some((l: string) => l.includes('Игра посвещена'))).toBe(true);
      expect(wrapper.vm.scenes.tavern_return_reward.buttonText).toBe('Главное меню');
      expect(wrapper.vm.scenes.tavern_return_reward.nextScene).toBe('main_menu_redirect');
  });

  it('shows city walk death at 0 HP and restart_scene returns to previous choice', async () => {
      await wrapper.vm.handleTransition('brothel_exit_choices');
      wrapper.vm.playerHp = 1;

      await wrapper.vm.handleTransition('city_walk');
      expect(wrapper.vm.currentSceneId).toBe('city_walk');
      expect(wrapper.vm.currentScene.rightText).toBe('Дерьмовое убийство');
      expect(wrapper.vm.availableOptions.some((o: any) => o.text === 'В начало сцены')).toBe(true);

      await wrapper.vm.handleAction('restart_scene');
      expect(wrapper.vm.currentSceneId).toBe('brothel_exit_choices');
  });

  it('shows guards flee death at 0 HP and restart_scene returns to guards_encounter', async () => {
      await wrapper.vm.handleTransition('guards_encounter');
      wrapper.vm.playerHp = 2;

      await wrapper.vm.handleTransition('guards_flee_success');
      expect(wrapper.vm.currentSceneId).toBe('guards_flee_success');
      expect(wrapper.vm.currentScene.rightText).toBe('просто умер');

      await wrapper.vm.handleAction('restart_scene');
      expect(wrapper.vm.currentSceneId).toBe('guards_encounter');
  });

  it('shows zaychik death at 0 HP and restart_scene returns to zaychik_encounter', async () => {
      await wrapper.vm.handleTransition('zaychik_encounter');
      await wrapper.vm.handleTransition('zaychik_riddle');
      wrapper.vm.playerHp = 1;

      await wrapper.vm.handleAction('zaychik_wrong_me');
      expect(wrapper.vm.currentSceneId).toBe('zaychik_death');
      expect(wrapper.vm.currentScene.rightText).toBe('тебя загрыз Зайчик');

      await wrapper.vm.handleAction('restart_scene');
      expect(wrapper.vm.currentSceneId).toBe('zaychik_encounter');
  });
});
