<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { audioManager } from '@/utils/audioManager';
import CharacterPanel from '@/components/CharacterPanel.vue';
import DiceRoller from '@/components/DiceRoller.vue';
import DiceDebug from '@/components/DiceDebug.vue';
import ItemModal from '@/components/ItemModal.vue';

const router = useRouter();

// --- TYPES ---
interface Item {
  id: string;
  name: string;
  description: string;
  icon?: string;
  healAmount?: number;
  tooltip?: string;
}

interface DialogueOption {
  text: string;
  nextScene?: string;
  action?: string;
}

interface RollOutcome {
  min: number;
  max: number;
  nextScene?: string;
  damage?: number;
  damageEnemy?: boolean;
}

interface Scene {
  id: string;
  leftText: string[]; // Lines to show
  speakerName?: string; // Name of the speaker
  rightImage?: string; // Image path
  rightText?: string; // Large text instead of image
  options?: DialogueOption[];
  sfx?: string; // Sound effect to play on enter
  music?: string; // Background music track
  postSfxText?: string[]; // Text to show AFTER SFX
  nextScene?: string; // Auto-transition or button
  buttonText?: string;
  diceRoll?: string; // 'd4', 'd6', etc.
  rollButtonText?: string; // Custom text for roll button
  rollLabel?: string; // Label above roll button (e.g. "Strength Check")
  rollOutcomes?: RollOutcome[];
  onEnter?: (prevSceneId?: string) => void;
}

// --- STATE ---
const currentSceneId = ref('prologue');
const pageNumber = ref(1); // Left page number (Right is +1)
const visibleCount = ref<number>(0);
const isComplete = ref(false);
const showPostSfx = ref(false);
const showRollButton = ref(false); // Controls manual dice roll button
const scenesVersion = ref(0);
const checkpointHp = ref(10); // Checkpoint for scene restarts
const checkpointInventory = ref<(Item | null)[]>([]);
const checkpointEquipment = ref<any>({}); // Use any for simplicity in init, will be typed
const currentSceneStart = ref('prologue'); // Track the start of the current major scene
const preCombatMusic = ref<string | null>(null);
const currentMusicPath = ref('/audio/tavern_music.mp3');

type CheckpointSnapshot = {
  sceneStartId: string;
  playerHp: number;
  playerMaxHp: number;
  inventory: (Item | null)[];
  equipment: { weapon: Item | null; armor: Item | null; shield: Item | null; scroll: Item | null };
  brothelFlags: { seduceAttempted: boolean; drinkRefused: boolean };
  cityFlags: { walkedCity: boolean; metGuardsAfterBrothel: boolean; guardsKilled: boolean };
  merchantFlags: { checkpointSet: boolean };
  zaychikFlags: { triedMe: boolean; triedSky: boolean; triedDown: boolean; triedUnknown: boolean };
  merchantCheckpointHp: number;
  merchantCheckpointInventory: (Item | null)[];
  merchantCheckpointEquipment: { weapon: Item | null; armor: Item | null; shield: Item | null; scroll: Item | null };
  bossOutcome: 'alive' | 'unconscious' | 'killed';
  enemies: Enemy[];
  combatLog: string[];
  combatPrefix: string;
  combatTarget: string | null;
  combatTurnOrder: string[];
  combatTurnIndex: number;
  combatDeathSceneId: string;
  combatVictorySceneId: string;
  combatRightImage: string | null;
  preCombatMusic: string | null;
  currentMusicPath: string;
};

const checkpointSnapshot = ref<CheckpointSnapshot | null>(null);

let pendingTimeoutIds: number[] = [];
const scheduleTimeout = (fn: () => void, delayMs: number) => {
  const id = window.setTimeout(fn, delayMs);
  pendingTimeoutIds.push(id);
  return id;
};
const clearAllTimeouts = () => {
  pendingTimeoutIds.forEach(id => window.clearTimeout(id));
  pendingTimeoutIds = [];
};

const deepCopy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const makeEmptyInventory = () => Array(9).fill(null) as (Item | null)[];

const pickRandom = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

const resetToInitialState = () => {
  clearAllTimeouts();

  playerHp.value = 10;
  playerMaxHp.value = 10;

  inventory.value = makeEmptyInventory();
  equipment.value = { weapon: null, armor: null, shield: null, scroll: null };

  showItemModal.value = false;
  currentItem.value = null;

  brothelFlags.value = { seduceAttempted: false, drinkRefused: false };
  cityFlags.value = { walkedCity: false, metGuardsAfterBrothel: false, guardsKilled: false };
  merchantFlags.value = { checkpointSet: false };
  zaychikFlags.value = { triedMe: false, triedSky: false, triedDown: false, triedUnknown: false };

  merchantCheckpointHp.value = 10;
  merchantCheckpointInventory.value = makeEmptyInventory();
  merchantCheckpointEquipment.value = { weapon: null, armor: null, shield: null, scroll: null };

  bossOutcome.value = 'alive';

  enemies.value = [];
  combatLog.value = [];
  combatPrefix.value = 'guards';
  combatTarget.value = null;
  combatTurnOrder.value = [];
  combatTurnIndex.value = 0;
  combatDeathSceneId.value = 'guards_death';
  combatVictorySceneId.value = 'guards_victory';
  combatRightImage.value = null;
  enemyDamaged.value = false;

  showDice.value = false;
  showDebug.value = false;
  currentDiceType.value = 'd6';

  currentSceneStart.value = 'prologue';
  checkpointHp.value = 10;
  checkpointInventory.value = makeEmptyInventory();
  checkpointEquipment.value = { weapon: null, armor: null, shield: null, scroll: null };
  checkpointSnapshot.value = null;

  preCombatMusic.value = null;
  currentMusicPath.value = '/audio/tavern_music.mp3';
  audioManager.setMusic('/audio/tavern_music.mp3').catch(e => console.warn('Music switch failed', e));

  currentSceneId.value = 'prologue';
  pageNumber.value = 1;
  visibleCount.value = 0;
  isComplete.value = false;
  showPostSfx.value = false;
  showRollButton.value = false;

  scheduleTimeout(showNextLine, 500);
};

const backgroundImage = computed(() => {
  if (
    currentSceneId.value.startsWith('guards_') ||
    currentSceneId.value === 'tavern_exit' ||
    currentSceneId.value.startsWith('merchant_') ||
    currentSceneId.value.startsWith('katya_')
  ) {
    return '/улица.jpg';
  }
  return '/tavern_bg.jpg';
});

// --- BOSS & COMBAT STATE ---
const bossOutcome = ref<'alive' | 'unconscious' | 'killed'>('alive');
const combatTarget = ref<string | null>(null);
const combatLog = ref<string[]>([]);
const combatPrefix = ref('guards');
const combatTurnOrder = ref<string[]>([]);
const combatTurnIndex = ref(0);
const combatDeathSceneId = ref('guards_death');
const combatVictorySceneId = ref('guards_victory');
const combatRightImage = ref<string | null>(null);

// --- DICE STATE ---
const showDice = ref(false);
const showDebug = ref(false); // New debug toggle
const currentDiceType = ref('d6');
const diceRollerRef = ref<InstanceType<typeof DiceRoller> | null>(null);
const brothelFlags = ref({
  seduceAttempted: false,
  drinkRefused: false
});
const cityFlags = ref({
  walkedCity: false,
  metGuardsAfterBrothel: false,
  guardsKilled: false
});
const merchantFlags = ref({
  checkpointSet: false
});
const merchantCheckpointHp = ref(10);
const merchantCheckpointInventory = ref<(Item | null)[]>([]);
const merchantCheckpointEquipment = ref<any>({});
const zaychikFlags = ref({
  triedMe: false,
  triedSky: false,
  triedDown: false,
  triedUnknown: false
});

const triggerDiceRoll = (type: string) => {
  showDice.value = true;
  currentDiceType.value = type;
  scheduleTimeout(() => {
    diceRollerRef.value?.roll(type);
  }, 50);
};

const onDiceRollComplete = (result: number) => {
  console.log('Dice result:', result);
  
  // Wait longer (e.g. 4 seconds) so user can see the dice
  scheduleTimeout(() => {
    // Fade out first
    showDice.value = false;
    
    // Process outcome after small delay to allow fade out
    scheduleTimeout(() => {
      const scene = currentScene.value;

      if (scene.id === 'combat_player_penetration') {
        if (result === 1) {
          playerHp.value = Math.max(0, playerHp.value - 5);

          scenes.combat_info.leftText = [getPenetrationNat1Text('player')];
          scenes.combat_info.nextScene = playerHp.value <= 0 ? combatDeathSceneId.value : getNextCombatSceneId(true);
          handleTransition('combat_info');
          return;
        }

        if (result === 20) {
          pendingDamageBonus.value = { attacker: 'player', bonus: 5 };
          pendingDamageBonusFlavor.value = getPenetrationNat20Text('player');
          handleTransition('combat_player_damage');
          return;
        }

        const weaponId = equipment.value.weapon?.id ?? null;
        const dc = weaponId === 'club' ? 10 : weaponId === 'sword' ? 5 : 15;
        if (result >= dc) {
          handleTransition('combat_player_damage');
          return;
        }

        const blockedTexts = [
          'Ты влетаешь в железо, как в бетон. Ноль урона.',
          'Лязг, искры, и только стыд. Броня не пробита.',
          'Удар ушёл в броню и умер там. Дальше ход.',
          'По звуку понятно: ты попал, но смысла в этом не было.'
        ];
        scenes.combat_info.leftText = [blockedTexts[Math.floor(Math.random() * blockedTexts.length)]];
        scenes.combat_info.nextScene = getNextCombatSceneId(true);
        handleTransition('combat_info');
        return;
      }

      if (scene.id === 'combat_player_damage') {
        const bonus =
          pendingDamageBonus.value?.attacker === 'player'
            ? pendingDamageBonus.value.bonus
            : 0;
        const totalDamage = result + bonus;
        if (bonus > 0) {
          pendingDamageBonus.value = null;
          pendingDamageBonusFlavor.value = null;
        }

        const targetName = combatTarget.value;
        const target = enemies.value.find(e => e.name === targetName);
        if (target) {
          target.hp = Math.max(0, target.hp - totalDamage);
          enemyDamaged.value = true;
          scheduleTimeout(() => enemyDamaged.value = false, 500);
        }

        const hitTexts = [
          `Ты вваливаешь ${totalDamage} урона по ${targetName}.`,
          `${targetName} ловит ${totalDamage} урона и скрипит зубами.`,
          `Хрясть. ${targetName} получает ${totalDamage}.`,
          `Урон ${totalDamage}. ${targetName} явно не рад.`
        ];
        const line = pickRandom(hitTexts);
        if (bonus > 0) {
          scenes.combat_info.leftText = [`${line} (+5 за крит по пробитию)`];
        } else {
          scenes.combat_info.leftText = [line];
        }
        scenes.combat_info.nextScene = getNextCombatSceneId(true);
        handleTransition('combat_info');
        return;
      }

      if (scene.id === 'combat_enemy_penetration') {
        const attacker = getCurrentCombatantName();
        if (result === 1) {
          const enemy = enemies.value.find(e => e.name === attacker);
          if (enemy) {
            enemy.hp = Math.max(0, enemy.hp - 5);
            enemyDamaged.value = true;
            scheduleTimeout(() => enemyDamaged.value = false, 500);
          }

          scenes.combat_info.leftText = [getPenetrationNat1Text(attacker)];
          scenes.combat_info.nextScene = getNextCombatSceneId(true);
          handleTransition('combat_info');
          return;
        }

        if (result === 20) {
          pendingDamageBonus.value = { attacker, bonus: 5 };
          pendingDamageBonusFlavor.value = getPenetrationNat20Text(attacker);
          handleTransition('combat_enemy_damage');
          return;
        }

        const dc = attacker === 'Илья' || attacker === 'Настя'
          ? 13
          : attacker === 'Казак'
            ? 5
            : attacker.startsWith('Мужик')
              ? 10
              : 15;

        if (result >= dc) {
          handleTransition('combat_enemy_damage');
          return;
        }

        const blockedTexts = [
          `${attacker} долбит по броне, но выходит только лязг. Ноль урона.`,
          `Броня держит. ${attacker} бесится, но не пробивает.`,
          `${attacker} замахнулся красиво, а получилось как всегда: броня не пробита.`,
          `Удар глохнет в металле. ${attacker} только матерится.`
        ];
        scenes.combat_info.leftText = [blockedTexts[Math.floor(Math.random() * blockedTexts.length)]];
        scenes.combat_info.nextScene = getNextCombatSceneId(true);
        handleTransition('combat_info');
        return;
      }

      if (scene.id === 'combat_enemy_damage') {
        const attacker = getCurrentCombatantName();
        const bonus =
          pendingDamageBonus.value?.attacker === attacker
            ? pendingDamageBonus.value.bonus
            : 0;
        const totalDamage = result + bonus;
        if (bonus > 0) {
          pendingDamageBonus.value = null;
          pendingDamageBonusFlavor.value = null;
        }

        playerHp.value = Math.max(0, playerHp.value - totalDamage);

        const dmgTexts = [
          `${attacker} вваливает тебе ${totalDamage} урона.`,
          `${attacker} попадает. Минус ${totalDamage} хп.`,
          `Тебя шатает. ${attacker} снял ${totalDamage} хп.`,
          `Больно. ${attacker} откусил ${totalDamage} хп.`
        ];
        const line = pickRandom(dmgTexts);
        if (bonus > 0) {
          scenes.combat_info.leftText = [`${line} (+5 за крит по пробитию)`];
        } else {
          scenes.combat_info.leftText = [line];
        }
        scenes.combat_info.nextScene = playerHp.value <= 0 ? combatDeathSceneId.value : getNextCombatSceneId(true);
        handleTransition('combat_info');
        return;
      }

      if (scene.rollOutcomes) {
        const outcome = scene.rollOutcomes.find(o => result >= o.min && result <= o.max);
        if (outcome) {
          // Apply damage if any
          if (outcome.damage) {
            playerHp.value = Math.max(0, playerHp.value - outcome.damage);
          }

          if (outcome.damageEnemy) {
             // Capture HP before damage for overkill check
             // Default to first enemy for now (Boss)
             const target = enemies.value[0];
             const hpBefore = target ? target.hp : 0;
             
             if (target) {
                target.hp = Math.max(0, target.hp - result);
             }
             
             enemyDamaged.value = true;
             scheduleTimeout(() => enemyDamaged.value = false, 500);

             // Handle Boss Fight Outcome
             handleBossOutcome(scene.id, result, hpBefore);
             return; // Stop standard transition
          }
          if (outcome.nextScene) {
            handleTransition(outcome.nextScene);
          }
        }
      }
    }, 500); // Wait for transition
  }, 2000); // 2 seconds viewing time
};

// --- BOSS LOGIC ---
const handleBossOutcome = (sceneId: string, damage: number, hpBefore: number) => {
  // If Boss is still alive
  if (enemies.value[0] && enemies.value[0].hp > 0) {
    // Fight continues -> Loop back to Boss Turn (e.g. boss_smash_cup or maybe boss_damage_low/high?)
    // If we want the Boss to attack again, we go to 'boss_smash_cup' which rolls d4
    handleTransition('boss_smash_cup');
    return;
  }

  // If Boss HP <= 0 (Victory)
  // Check Overkill conditions
  
  // Kick (d6) Overkill: damage >= hpBefore + 2
  if (sceneId === 'boss_fight_kick' && damage >= hpBefore + 2) {
    bossOutcome.value = 'killed';
    handleTransition('boss_victory_spartan');
    return;
  }
  
  // Chair (d10) Overkill: damage >= hpBefore + 2
  if (sceneId === 'boss_fight_chair' && damage >= hpBefore + 2) {
    bossOutcome.value = 'killed';
    handleTransition('boss_victory_chair');
    return;
  }

  // Default Victory (Unconscious)
  // For Punch (d4) or Kick/Chair without overkill
  bossOutcome.value = 'unconscious';
  handleTransition('boss_victory_unconscious');
};

// --- PLAYER STATE ---
const playerHp = ref(10);
const playerMaxHp = ref(10);

interface Enemy {
  name: string;
  hp: number;
  maxHp: number;
}
const enemies = ref<Enemy[]>([]);
const enemyDamaged = ref(false); // For animation
const activeEnemies = computed(() => enemies.value.filter(e => e.hp > 0));
const shouldShowEnemyBars = computed(() => {
  if (activeEnemies.value.length === 0) {
    return false;
  }

  if (!currentScene.value.rightImage) {
    return false;
  }

  const id = currentSceneId.value;
  return (
    id.startsWith('combat_') ||
    id.startsWith('guards_') ||
    id.startsWith('boss_') ||
    id.startsWith('katya_guards_') ||
    id.startsWith('katya_cossack_')
  );
});

const cossackEnemy = computed(() => activeEnemies.value.find(e => e.name === 'Казак') ?? null);
const cossackLeftMan = computed(() => activeEnemies.value.find(e => e.name === 'Мужик слева') ?? null);
const cossackRightMan = computed(() => activeEnemies.value.find(e => e.name === 'Мужик справа') ?? null);
const cossackMen = computed(() => {
  const left = cossackLeftMan.value;
  const right = cossackRightMan.value;
  return [left, right].filter(Boolean) as Enemy[];
});
const shouldShowCossackMenInline = computed(() => {
  return (
    currentSceneId.value.startsWith('katya_cossack_') &&
    !!cossackEnemy.value &&
    cossackMen.value.length === 2
  );
});

const pendingDamageBonus = ref<{ attacker: string; bonus: number } | null>(null);
const pendingDamageBonusFlavor = ref<string | null>(null);

const getPenetrationNat1Text = (attacker: string) => {
  const name = attacker === 'player' ? 'Ты' : attacker;
  const variants = [
    `${name} машешь как инвалид. Минус 5 хп самому себе.`,
    `${name} попадает по себе. Броню не пробил. -5 хп.`,
    `${name} выкинул 1. Позор века. -5 хп себе.`,
    `${name} бьет так, что страдает только ${attacker === 'player' ? 'ты' : 'он'}. -5 хп.`
  ];
  return pickRandom(variants);
};

const getPenetrationNat20Text = (attacker: string) => {
  const name = attacker === 'player' ? 'Ты' : attacker;
  const variants = [
    `${name} пробивает броню как бог. Следующий урон +5.`,
    `${name} выкинул 20. Броня трещит. К урону +5.`,
    `Крит по пробитию. ${name} сейчас сделает больно: +5 к урону.`,
    `${name} идеально втыкает. Урону добавится +5.`
  ];
  return pickRandom(variants);
};

const getCurrentCombatantName = () => combatTurnOrder.value[combatTurnIndex.value] ?? 'player';

const advanceCombatTurn = () => {
  const order = combatTurnOrder.value;
  if (order.length === 0) {
    return;
  }

  for (let i = 0; i < order.length; i++) {
    const idx = (combatTurnIndex.value + 1 + i) % order.length;
    const name = order[idx];
    if (name === 'player') {
      combatTurnIndex.value = idx;
      return;
    }
    const enemy = enemies.value.find(e => e.name === name);
    if (enemy && enemy.hp > 0) {
      combatTurnIndex.value = idx;
      return;
    }
  }
};

const getNextCombatSceneId = (advanceTurn: boolean) => {
  if (activeEnemies.value.length === 0) {
    return combatVictorySceneId.value;
  }

  if (advanceTurn) {
    advanceCombatTurn();
  }

  const name = getCurrentCombatantName();
  if (name === 'player') {
    return 'combat_player_choose';
  }

  return equipment.value.armor ? 'combat_enemy_penetration' : 'combat_enemy_damage';
};

const setCombatScenesVisuals = () => {
  const img = combatRightImage.value;
  if (!img) {
    return;
  }
  scenes.combat_player_choose.rightImage = img;
  scenes.combat_player_penetration.rightImage = img;
  scenes.combat_player_damage.rightImage = img;
  scenes.combat_enemy_penetration.rightImage = img;
  scenes.combat_enemy_damage.rightImage = img;
  scenes.combat_info.rightImage = img;
};

const startCombat = (params: {
  prefix: string;
  enemies: Enemy[];
  order: string[];
  firstCombatant: 'player' | string;
  rightImage: string;
  deathSceneId: string;
  victorySceneId: string;
}) => {
  combatPrefix.value = params.prefix;
  combatLog.value = [];
  combatTarget.value = null;
  combatTurnOrder.value = params.order;
  combatDeathSceneId.value = params.deathSceneId;
  combatVictorySceneId.value = params.victorySceneId;
  combatRightImage.value = params.rightImage;
  enemies.value = params.enemies;

  const firstName = params.firstCombatant === 'player' ? 'player' : params.firstCombatant;
  const idx = combatTurnOrder.value.indexOf(firstName);
  combatTurnIndex.value = idx === -1 ? 0 : idx;

  setCombatScenesVisuals();
  handleTransition(getNextCombatSceneId(false));
};

const setKatyaCossackPreview = () => {
  enemies.value = [
    { name: 'Казак', hp: 50, maxHp: 50 },
    { name: 'Мужик слева', hp: 25, maxHp: 25 },
    { name: 'Мужик справа', hp: 30, maxHp: 30 }
  ];
};
const inventory = ref<(Item | null)[]>(Array(9).fill(null));
const equipment = ref<{
  weapon: Item | null;
  armor: Item | null;
  shield: Item | null;
  scroll: Item | null;
}>({
  weapon: null,
  armor: null,
  shield: null,
  scroll: null
});

// --- MODAL STATE ---
const showItemModal = ref(false);
const currentItem = ref<Item | null>(null);

const addToInventory = (item: Item) => {
  // Find first empty slot
  const emptyIndex = inventory.value.findIndex(slot => slot === null);
  if (emptyIndex !== -1) {
    inventory.value[emptyIndex] = item;
    // Show modal
    currentItem.value = item;
    showItemModal.value = true;
  } else {
    console.warn('Inventory full!');
  }
};

const handleUseItem = (item: Item) => {
  if (item.healAmount) {
    if (playerHp.value < playerMaxHp.value) {
      const heal = Math.min(item.healAmount, playerMaxHp.value - playerHp.value);
      if (heal > 0) {
        playerHp.value += heal;
        // Optional: remove item if consumable? User didn't specify, but stew sounds consumable.
        // "после этого рагу добавляется в инвентарь... по клику... хп игрока должны востановиться"
        // Usually food is consumed. I'll remove it.
        const idx = inventory.value.indexOf(item);
        if (idx !== -1) {
          inventory.value[idx] = null;
        }
      }
    }
  }
};

// --- SCENE DATA ---
const scenes: Record<string, Scene> = {
  prologue: {
    id: 'prologue',
    music: '/audio/tavern_music.mp3', // Restore tavern music on restart
    leftText: [
      "Ты не первый.",
      "И не последний.",
      "Ты родился в этом городе — спустя тысячу лет.",
      "Его улицы ты знаешь под другим небом,",
      "его камни носят другие имена.",
      "Но задолго до тебя…",
      "кто-то из твоей крови ходил здесь впервые.",
      "Год не записан.",
      "Короны ещё не сменились.",
      "История ещё не знает, кого запомнить.",
      "Этот человек — ты.",
      "Город — Белёв.",
      "Каменный, сырой, молодой.",
      "Он ещё не знает, что простоит века.",
      "Память о нём дремлет в твоей крови.",
      "Вечер. Таверна.",
      "Дым от очага стелется низко.",
      "Люди говорят вполголоса.",
      "Здесь не спрашивают, откуда ты.",
      "Здесь спрашивают — что ты умеешь.",
      "Тебе нужна работа.",
      "Тебе нужно задание.",
      "С этого начинается всё."
    ],
    buttonText: "Продолжить",
    nextScene: 'keeper_intro'
  },
  combat_player_choose: {
    id: 'combat_player_choose',
    leftText: [],
    rightImage: '/стражники.png',
    onEnter: () => {
      const alive = activeEnemies.value;
      scenes.combat_player_choose.leftText = alive.length > 0
        ? ['Твой ход. Кого будем бить?']
        : ['Твой ход.']
      scenes.combat_player_choose.options = alive.map((e) => ({
        text: `Ударить ${e.name}`,
        action: `combat_attack:${e.name}`
      }));
    },
    options: []
  },
  combat_player_penetration: {
    id: 'combat_player_penetration',
    leftText: [],
    rightImage: '/стражники.png',
    diceRoll: 'd20',
    rollButtonText: "Бросить кубик 1d20",
    onEnter: () => {
      pendingDamageBonus.value = null;
      pendingDamageBonusFlavor.value = null;
      const weaponId = equipment.value.weapon?.id ?? null;
      const dc = weaponId === 'club' ? 10 : weaponId === 'sword' ? 5 : 15;
      scenes.combat_player_penetration.rollLabel = `Пробитие брони (DC ${dc})`;
      scenes.combat_player_penetration.leftText = ['Ты пытаешься пробить броню.'];
    },
    options: []
  },
  combat_player_damage: {
    id: 'combat_player_damage',
    leftText: [],
    rightImage: '/стражники.png',
    diceRoll: 'd4',
    rollButtonText: "Бросить кубик",
    onEnter: () => {
      const weaponId = equipment.value.weapon?.id ?? null;
      const dice = weaponId === 'club' ? 'd6' : weaponId === 'sword' ? 'd12' : 'd4';
      scenes.combat_player_damage.diceRoll = dice;
      scenes.combat_player_damage.rollButtonText = `Бросить кубик 1${dice}`;
      scenes.combat_player_damage.rollLabel = `Урон (1${dice})`;
      const base = ['Броня пробита. Наноси урон.'];
      if (pendingDamageBonus.value?.attacker === 'player') {
        const line = pendingDamageBonusFlavor.value || getPenetrationNat20Text('player');
        scenes.combat_player_damage.leftText = [...base, line];
      } else {
        scenes.combat_player_damage.leftText = base;
      }
    },
    options: []
  },
  combat_enemy_penetration: {
    id: 'combat_enemy_penetration',
    leftText: [],
    rightImage: '/стражники.png',
    diceRoll: 'd20',
    rollButtonText: "Бросить кубик 1d20",
    onEnter: () => {
      pendingDamageBonus.value = null;
      pendingDamageBonusFlavor.value = null;
      const attacker = getCurrentCombatantName();
      const dc = attacker === 'Илья' || attacker === 'Настя'
        ? 13
        : attacker === 'Казак'
          ? 5
          : attacker.startsWith('Мужик')
            ? 10
            : 15;
      scenes.combat_enemy_penetration.rollLabel = `${attacker}: пробитие брони (DC ${dc})`;
      scenes.combat_enemy_penetration.leftText = [`${attacker} пытается пробить твою броню.`];
    },
    options: []
  },
  combat_enemy_damage: {
    id: 'combat_enemy_damage',
    leftText: [],
    rightImage: '/стражники.png',
    diceRoll: 'd10',
    rollButtonText: "Бросить кубик",
    onEnter: () => {
      const attacker = getCurrentCombatantName();
      const dice = attacker === 'Настя'
        ? 'd6'
        : attacker === 'Илья'
          ? 'd10'
          : attacker === 'Казак'
            ? 'd10'
            : attacker.startsWith('Мужик')
              ? 'd6'
            : 'd4';
      scenes.combat_enemy_damage.diceRoll = dice;
      scenes.combat_enemy_damage.rollButtonText = `Бросить кубик 1${dice}`;
      scenes.combat_enemy_damage.rollLabel = `Урон ${attacker} (1${dice})`;
      const base = [`${attacker} атакует.`];
      if (pendingDamageBonus.value?.attacker === attacker) {
        const line = pendingDamageBonusFlavor.value || getPenetrationNat20Text(attacker);
        scenes.combat_enemy_damage.leftText = [...base, line];
      } else {
        scenes.combat_enemy_damage.leftText = base;
      }
    },
    options: []
  },
  combat_info: {
    id: 'combat_info',
    leftText: [],
    rightImage: '/стражники.png',
    buttonText: "Дальше",
    nextScene: 'combat_player_choose'
  },
  keeper_intro: {
    id: 'keeper_intro',
    speakerName: 'Хозяин таверны',
    leftText: ['"Привет друг, тебе как обычно?"'],
    rightImage: '/tavern_keeper.png',
    options: [
      { text: "Пинту эля.", nextScene: 'keeper_ale' },
      { text: "Рагу с бараниной.", nextScene: 'keeper_stew' },
      { text: "Я не за этим пришел.", nextScene: 'keeper_quest' },
      { text: "Как ты сюда попал, ты же айтишник???", nextScene: 'keeper_meta' }
    ]
  },
  keeper_ale: {
    id: 'keeper_ale',
    speakerName: 'Хозяин таверны',
    leftText: ['"Держи приятель."'],
    sfx: '/audio/глоток эля.mp3',
    postSfxText: ['"У меня есть для тебя работенка, видно что тебе не помешает пара лишних монет."'],
    rightImage: '/tavern_keeper.png',
    options: [
      { text: "Не помешает", nextScene: 'keeper_work_details' },
      { text: "Что за работа", nextScene: 'keeper_work_details' },
      { text: "Мне не нужна работа", nextScene: 'keeper_no_work' }
    ]
  },
  keeper_stew: {
    id: 'keeper_stew',
    speakerName: 'Хозяин таверны',
    leftText: ['"Держи приятель."'],
    sfx: '/audio/звук еды.mp3',
    postSfxText: ['"У меня есть для тебя работенка, видно что тебе не помешает пара лишних монет."'],
    rightImage: '/tavern_keeper.png',
    onEnter: () => {
       addToInventory({
         id: 'stew',
         name: 'Рагу с бараниной',
         description: 'Рагу с бараниной не только утоляет голод но и не много улучшает самочуствие (+2 хп)',
         healAmount: 2,
         icon: '/рагу.jpg',
         tooltip: '+2хп'
       });
    },
    options: [
      { text: "Не помешает", nextScene: 'keeper_work_details' },
      { text: "Что за работа", nextScene: 'keeper_work_details' },
      { text: "Мне не нужна работа", nextScene: 'keeper_no_work' }
    ]
  },
  keeper_quest: {
    id: 'keeper_quest',
    speakerName: 'Хозяин таверны',
    leftText: ['"Так что тебе надо?"'],
    rightImage: '/tavern_keeper.png',
    options: [
      { text: "Мне нужна работа", nextScene: 'keeper_work_details' }
    ]
  },
  keeper_meta: {
    id: 'keeper_meta',
    speakerName: 'Хозяин таверны',
    leftText: [
      '"Да брат, здорово ты вчера погулял, вон даже стол разломал и Валерку дурачка покалечил. Надо бы возместить ущерб, а то стража лютует. Мебель ерунда, как никак друзья, а вот за Валерку придется тебе как то откупаться."'
    ],
    rightImage: '/tavern_keeper.png',
    options: [
      { text: "Что за работа?", nextScene: 'keeper_work_details' },
      { text: "поискать деньги в карманах", nextScene: 'keeper_check_pockets' }
    ]
  },
  // Placeholder targets
  keeper_work_details: {
    id: 'keeper_work_details',
    speakerName: 'Хозяин таверны',
    leftText: ['"Подруга моей жены - Катя попала в передрягу. Задолжала местному бизнесмену Казак у него погоняло. Надо бы сходить да решить вопрос, а я уж тебя не обижу, с начала иди к жене, я подробностей не знаю, а она тебе уж все разъянит."'],
    rightImage: '/tavern_keeper.png',
    buttonText: "В путь",
    nextScene: 'boss_encounter'
  },
  keeper_no_work: {
    id: 'keeper_no_work',
    speakerName: 'Хозяин таверны',
    leftText: [
      '"Ты вчера погулял, вон даже стол разломал и Валерку дурачка покалечил. Надо бы возместить ущерб, а то стража лютует. Мебель ерунда, как никак друзья, а вот за Валерку придется тебе как то откупаться."',
      "Пошарив по карманам ты понимаешь что вчера пропил все деньги и нужно соглашаться на предложение."
    ],
    rightImage: '/tavern_keeper.png',
    options: [
      { text: "Согласиться", nextScene: 'keeper_work_details' }
    ]
  },
  keeper_check_pockets: {
    id: 'keeper_check_pockets',
    leftText: ["Пошарив по карманам ты понимаешь что вчера пропил все деньги и нужно соглашаться на предложение."],
    rightImage: '/tavern_keeper.png',
    options: [
      { text: "Согласиться", nextScene: 'keeper_work_details' }
    ]
  },
  boss_encounter: {
    id: 'boss_encounter',
    music: '/audio/tavern_music.mp3', // Restore music on restart
    speakerName: 'Босс',
    leftText: [
      "Перед выходом из таверны тебя окликает старый знакомый.",
      '"Ванооооо, здорово вчера потусили, помнишь как ты Валерку отпинал? Садись давай выпьем"'
    ],
    rightImage: '/boss.png',
    // Set boss stats when entering this scene
    onEnter: () => { 
      enemies.value = [{ name: 'Босс', hp: 2, maxHp: 2 }];
      playerHp.value = playerMaxHp.value; // Reset player HP
      bossOutcome.value = 'alive'; // Reset boss outcome
    },
    options: [
      { text: "Сесть и выпить", nextScene: 'boss_drink_initial' },
      { text: '"Отстань Босс, я спешу"', nextScene: 'boss_blocks_path' },
      { text: "Молча идти к выходу", nextScene: 'boss_blocks_path' }
    ]
  },
  
  // --- Boss Branch: Drinking ---
  boss_drink_initial: {
    id: 'boss_drink_initial',
    leftText: ['(Вы садитесь за стол. Босс наливает.)'],
    sfx: '/audio/глоток эля.mp3',
    rightImage: '/boss.png',
    options: [
      { text: "Выпить еще", nextScene: 'boss_drink_more' },
      { text: "Уйти", nextScene: 'boss_blocks_path' }
    ]
  },
  boss_drink_more: {
    id: 'boss_drink_more',
    leftText: ["Ты очнулся в камере, утром тебя казнят..."],
    rightText: "СИНЬКА ЗЛО",
    options: [
        { text: "В начало сцены", action: 'restart_scene' },
        { text: "В начало игры", action: 'restart_game' }
      ]
  },

  // --- Boss Branch: Conflict ---
  boss_blocks_path: {
    id: 'boss_blocks_path',
    speakerName: 'Босс',
    leftText: [
      "Босс закрывает тебе путь и сует кружку.",
      '"Выпей, а то я обижусь"'
    ],
    rightImage: '/boss.png',
    options: [
      { text: "Выпить", nextScene: 'boss_drink_forced' },
      { text: "Выбить кружку у Босса из рук", nextScene: 'boss_smash_cup' },
      { text: "Попытаться обойти", nextScene: 'boss_chair_death' } 
    ]
  },
  boss_drink_forced: {
    id: 'boss_drink_forced',
    leftText: ["Ты очнулся в камере, утром тебя казнят..."],
    rightText: "СИНЬКА ЗЛО",
    options: [
        { text: "В начало сцены", action: 'restart_scene' },
        { text: "В начало игры", action: 'restart_game' }
      ]
  },
  boss_smash_cup: {
    id: 'boss_smash_cup',
    music: '/audio/Битва.mp3', // Switch to battle music
    speakerName: 'Босс',
    leftText: [
      '"Ты что сука, пойло разлил"'
    ],
    rightImage: '/evil_boss.png',
    diceRoll: 'd4',
    rollButtonText: "Бросить кубик",
    rollOutcomes: [
      { min: 1, max: 1, nextScene: 'boss_damage_low', damage: 1 },
      { min: 2, max: 2, nextScene: 'boss_damage_low', damage: 2 },
      { min: 3, max: 3, nextScene: 'boss_damage_high', damage: 3 },
      { min: 4, max: 4, nextScene: 'boss_damage_high', damage: 4 }
    ]
  },
  boss_damage_low: {
    id: 'boss_damage_low',
    leftText: ["Босс бьет тебя по лицу, ты отшатнулся, но не упал."],
    rightImage: '/evil_boss.png',
    options: [
      { text: "Ударить в ответ", nextScene: 'boss_fight_back' },
      { text: "Попытаться обойти", nextScene: 'boss_chair_death' }
    ]
  },
  boss_damage_high: {
    id: 'boss_damage_high',
    leftText: ["Ты не ожидал от Босса удара такой силы..."],
    rightImage: '/evil_boss.png',
    options: [
      { text: "Ударить рукой", nextScene: 'boss_fight_back' },
      { text: "Пнуть ногой", nextScene: 'boss_fight_kick' },
      { text: "Ударить стулом", nextScene: 'boss_fight_chair' }
    ]
  },
  boss_fight_back: {
    id: 'boss_fight_back',
    leftText: [
      "Ты размахиваешься для удара...",
    ],
    rightImage: '/evil_boss.png',
    diceRoll: 'd4', // Roll for damage
    rollButtonText: "Бросить кубик",
    rollOutcomes: [
      { min: 1, max: 4, nextScene: 'boss_take_hit', damageEnemy: true } // Dynamic damage based on roll
    ]
  },
  boss_fight_kick: {
    id: 'boss_fight_kick',
    leftText: ["Ты готовишься к мощному удару ногой..."],
    rightImage: '/evil_boss.png',
    diceRoll: 'd6',
    rollButtonText: "Бросить кубик",
    rollOutcomes: [
      { min: 1, max: 6, nextScene: 'boss_take_hit', damageEnemy: true }
    ]
  },
  boss_fight_chair: {
    id: 'boss_fight_chair',
    leftText: ["Ты хватаешь тяжелый стул..."],
    rightImage: '/evil_boss.png',
    diceRoll: 'd10',
    rollButtonText: "Бросить кубик",
    rollOutcomes: [
      { min: 1, max: 10, nextScene: 'boss_take_hit', damageEnemy: true }
    ]
  },
  boss_take_hit: {
    id: 'boss_take_hit',
    leftText: ["(Обработка удара...)"], // This should be skipped quickly
    rightImage: '/evil_boss.png',
    // Logic is handled in onDiceRollComplete
    options: []
  },
  
  // --- Victory Scenes ---
  boss_victory_unconscious: {
    id: 'boss_victory_unconscious',
    music: 'restore',
    leftText: ["Босс падает без сознания."],
    rightImage: '/boss.png', // Or separate unconscious image
    buttonText: "Выйти из таверны",
    nextScene: 'tavern_exit'
  },
  boss_victory_spartan: {
    id: 'boss_victory_spartan',
    music: 'restore',
    leftText: [
      'Ты пробиваешь Боссу "спартанского".',
      'Он отлетает к стене и медленно сползает вниз.',
      'Подойдя к нему ты понимаешь, что он мертв...'
    ],
    rightImage: '/boss.png',
    options: [
      { text: "Обыскать", nextScene: 'boss_loot_coin' },
      { text: "Уйти", nextScene: 'boss_leave' }
    ]
  },
  boss_victory_chair: {
    id: 'boss_victory_chair',
    music: 'restore',
    leftText: [
      'Ты бьешь со всей дури Босса стулом и попадаешь прямо по голове.',
      'Босс мешком падает на пол.',
      'Нагнувшись к нему ты понимаешь, что Босс мертв...'
    ],
    rightImage: '/boss.png',
    options: [
      { text: "Обыскать", nextScene: 'boss_loot_coin' },
      { text: "Уйти", nextScene: 'boss_leave' }
    ]
  },
  boss_loot_coin: {
    id: 'boss_loot_coin',
    leftText: [
      "Ты обыскиваешь карманы Босса.",
      "Среди мусора и крошек ты находишь тяжелую золотую монету."
    ],
    rightImage: '/boss.png',
    onEnter: () => {
       addToInventory({
         id: 'coin',
         name: 'Золотая монета',
         description: 'Золото решает все',
         icon: '/монета.jpg'
       });
    },
    buttonText: "Выйти из таверны",
    nextScene: 'tavern_exit'
  },
  boss_leave: {
    id: 'boss_leave',
    leftText: [
      "Ты решаешь не марать руки.",
      "Босс получил по заслугам, а тебе пора двигаться дальше."
    ],
    rightImage: '/boss.png',
    buttonText: "Выйти из таверны",
    nextScene: 'tavern_exit'
  },
  tavern_exit: {
    id: 'tavern_exit',
    leftText: [
      "Ты толкаешь тяжелую дверь и выходишь на свежий ночной воздух.",
      "Позади остается шум таверны и тело твоего врага."
    ],
    buttonText: "Выйти",
    nextScene: 'guards_encounter'
  },
  guards_encounter: {
    id: 'guards_encounter',
    music: '/audio/улица.mp3',
    speakerName: 'Стражники Макаровы',
    leftText: [
      "Выйдя из таверны ты замечаешь приближающуюся стражу.",
      "Стражников двое. Это Илья и Настя Макаровы."
    ],
    rightImage: '/стражники.png',
    onEnter: (prevSceneId) => {
       enemies.value = [
         { name: 'Илья', hp: 25, maxHp: 25 },
         { name: 'Настя', hp: 20, maxHp: 20 }
       ];
    },
    buttonText: "Дальше",
    nextScene: 'guards_dialogue_start'
  },
  guards_dialogue_start: {
    id: 'guards_dialogue_start',
    speakerName: 'Стражники Макаровы',
    leftText: [
        '"Эй ты - зачем Валерку избил? Кулаки зачесались? Плати штраф или пойдешь на висилицу!!!"'
    ],
    rightImage: '/стражники.png',
    options: [
        { text: "Это не я!!!", nextScene: 'guards_deny' },
        { text: "Он сам виноват!", nextScene: 'guards_blame' },
        { text: "Господин стражник, он назвал Вас цыганом...", nextScene: 'guards_gypsy_roll' },
        { text: "Дать монету", nextScene: 'guards_bribe' },
        { text: "Напасть на стражников", nextScene: 'guards_dex_roll' }
    ]
  },
  guards_deny: {
      id: 'guards_deny',
      speakerName: 'Стражники Макаровы',
      leftText: ['"А кто??? Вся таверна видела как ты его швырял!!"'],
      rightImage: '/стражники.png',
      options: [
        { text: "Он сам виноват!", nextScene: 'guards_blame' },
        { text: "Господин стражник, он назвал Вас цыганом...", nextScene: 'guards_gypsy_roll' },
        { text: "Дать монету", nextScene: 'guards_bribe' },
        { text: "Напасть на стражников", nextScene: 'guards_dex_roll' }
      ]
  },
  guards_blame: {
      id: 'guards_blame',
      speakerName: 'Стражники Макаровы',
      leftText: [
          '"Хорошо, пойду узнаю, а ты стой тут!!!"',
          "Ты вспоминаешь про лежащего в таверне Босса...."
      ],
      rightImage: '/стражники.png',
      buttonText: "Ждать",
      nextScene: 'guards_check_boss'
  },
  guards_check_boss: {
      id: 'guards_check_boss',
      leftText: ["(Проверка статуса босса...)"],
      onEnter: () => {
          if (bossOutcome.value === 'killed') {
              handleTransition('guards_boss_killed');
          } else {
              handleTransition('guards_boss_unconscious');
          }
      },
      options: []
  },
  guards_boss_unconscious: {
      id: 'guards_boss_unconscious',
      speakerName: 'Стражники Макаровы',
      leftText: [
          "Стражник выходит из таверны с мрачным выражением лица.",
          '"Валерку избил, Босса избил ты в край одурел??? Ты задержан!!!"'
      ],
      rightImage: '/стражники.png',
      options: [
        { text: "Это не я!!!", nextScene: 'guards_deny_final' },
        { text: "Господин стражник, он назвал Вас цыганом...", nextScene: 'guards_gypsy_roll' },
        { text: "Дать монету", nextScene: 'guards_bribe' },
        { text: "Напасть на стражников", nextScene: 'guards_dex_roll' }
      ]
  },
  guards_deny_final: {
      id: 'guards_deny_final',
      speakerName: 'Стражники Макаровы',
      leftText: ['"А кто??? Вся таверна видела как ты его швырял!!"'],
      rightImage: '/стражники.png',
      options: [
        { text: "Господин стражник, он назвал Вас цыганом...", nextScene: 'guards_gypsy_roll' },
        { text: "Дать монету", nextScene: 'guards_bribe' },
        { text: "Напасть на стражников", nextScene: 'guards_dex_roll' }
      ]
  },
  guards_boss_killed: {
      id: 'guards_boss_killed',
      speakerName: 'Стражники Макаровы',
      leftText: [
          "Стражник выбегает из таверны.",
          '"Схватить убийцу!!!!"'
      ],
      rightImage: '/стражники.png',
      options: [
          { text: "Атаковать", nextScene: 'guards_dex_roll' },
          { text: "Сбежать", nextScene: 'guards_flee_roll' }
      ]
  },
  guards_flee_roll: {
      id: 'guards_flee_roll',
      leftText: ["Ты пытаешься сбежать..."],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: "Бросок на ловкость (Сложность 15)",
      rollButtonText: "Бросить кубик",
      rollOutcomes: [
          { min: 1, max: 15, nextScene: 'guards_flee_fail' },
          { min: 16, max: 20, nextScene: 'guards_flee_success' }
      ]
  },
  guards_flee_success: {
      id: 'guards_flee_success',
      leftText: [],
      rightImage: '/стражники.png',
      onEnter: () => {
          playerHp.value = Math.max(0, playerHp.value - 2);
          if (playerHp.value <= 0) {
            scenes.guards_flee_success.leftText = ["ты умер"];
            scenes.guards_flee_success.rightText = "просто умер";
            scenes.guards_flee_success.options = [
              { text: "В начало сцены", action: 'restart_scene' },
              { text: "В начало игры", action: 'restart_game' }
            ];
            return;
          }
          scenes.guards_flee_success.rightText = undefined;
          scenes.guards_flee_success.leftText = [
            "С трудом ты убегаешь от стражи.",
            "Пока ты убегал, нелепо споткунлся о камень и отбил ногу -2хп."
          ];
          scenes.guards_flee_success.options = [
            { text: "Походить по городу", nextScene: 'city_walk' },
            { text: "Пойти на базар", nextScene: 'market_visit' },
            { text: "Пойти к жене Хозяина таверны", nextScene: 'keeper_wife' }
          ];
      },
      options: []
  },
  guards_flee_fail: {
      id: 'guards_flee_fail',
      leftText: [
          "Ты резко разворачиваешься и бежишь, но твой похмельный мозг не учел что сзади тебя стена таверны.",
          'Ты со всего маху врезаешься в стену, сквозь гул в ушах слышишь голос стражников "О в тюрягу тащить не придется".',
          "Стражник бьет тебя второй раз головой о стену - ты умер."
      ],
      rightText: "Похмельным утром даже стена становится смертельно опасна",
      options: [
          { text: "В начало сцены", action: 'restart_scene' },
          { text: "В начало игры", action: 'restart_game' }
      ]
    },
  guards_gypsy_roll: {
      id: 'guards_gypsy_roll',
      leftText: ['"Господин стражник, он назвал Вас цыганом..."'],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: "Бросок на харизму (Сложность 7)",
      rollButtonText: "Бросить кубик",
      rollOutcomes: [
          { min: 1, max: 6, nextScene: 'guards_dex_roll' },
          { min: 7, max: 20, nextScene: 'guards_gypsy_success' }
      ]
  },
  guards_gypsy_success: {
      id: 'guards_gypsy_success',
      speakerName: 'Стражники Макаровы',
      leftText: [
          '"Ах он мразь, тварина, я порву его!!! Спасибо! Вот держи."',
          "Стражник протягивает тебе Щит."
      ],
      rightImage: '/стражники.png',
      options: [
          { text: "Взять щит", action: 'take_shield' }
      ]
  },
  guards_shield_taken: {
      id: 'guards_shield_taken',
      speakerName: 'Стражники Макаровы',
      leftText: [
          '"Нам вон новые выдали, а тебе пригодится, но штраф заплатить все равно надо."'
      ],
      rightImage: '/стражники.png',
      options: [
          { text: "Дать монету", nextScene: 'guards_bribe' },
          { text: "У меня нет денег", nextScene: 'guards_no_money' },
          { text: "Атаковать", nextScene: 'guards_dex_roll' }
      ]
  },
  guards_bribe: {
      id: 'guards_bribe',
      speakerName: 'Стражники Макаровы',
      leftText: ['"У какого забулдыги ты ее отобрал? Штраф за избиение 50 золотых!"'],
      rightImage: '/стражники.png',
      options: [
          { text: "У меня нет денег", nextScene: 'guards_no_money' },
          { text: "Атаковать", nextScene: 'guards_dex_roll' }
      ]
  },
  guards_no_money: {
      id: 'guards_no_money',
      speakerName: 'Стражники Макаровы',
      leftText: [
          '"Могу дать тебе время до заката завтрашнего дня, в замен принеси мне компромат на Казака. Знаешь его? Я уже пол года пытаюсь его поймать, но он сука всегда ускользает. Не подкопаешься."',
          '"Знаю что в местном барделе есть девушка, он с ней часто время проводит, но страже она ничего не скажет, выведай у нее что нибудь стоящее, а я уж перед начальством как нибудь выкрою для тебя день."',
          "Возможно компромат поможет тебе выполнить задание Хозяина таверны..."
      ],
      rightImage: '/стражники.png',
      options: [
          { text: "Согласиться", nextScene: 'guards_brothel_quest' },
          { text: "Отказать", nextScene: 'guards_refuse_quest' }
      ]
  },
  guards_brothel_quest: {
      id: 'guards_brothel_quest',
      leftText: ["(Отправляемся в бордель...)"],
      buttonText: "Идти в бордель",
      nextScene: 'brothel_entrance'
  },
  guards_refuse_quest: {
      id: 'guards_refuse_quest',
      speakerName: 'Стражники Макаровы',
      leftText: ['"Ты что, не понял? Либо компромат, либо виселица. Выбирай мудро."'],
      rightImage: '/стражники.png',
      buttonText: "Идти в бордель",
      nextScene: 'brothel_entrance'
  },
  guards_dex_roll: {
      id: 'guards_dex_roll',
      leftText: ["Стражники хватаются за оружие!"],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: "Бросок на ловкость (Сложность 15)",
      rollButtonText: "Бросить кубик",
      rollOutcomes: [
          { min: 1, max: 14, nextScene: 'guards_dex_fail' },
          { min: 15, max: 20, nextScene: 'guards_dex_success' }
      ]
  },
  guards_dex_success: {
      id: 'guards_dex_success',
      leftText: ["Ты молниеносно реагируешь на угрозу!"],
      rightImage: '/стражники.png',
      buttonText: "Атаковать",
      nextScene: 'guards_attack_init'
  },
  guards_dex_fail: {
      id: 'guards_dex_fail',
      leftText: ["Ты не успеваешь среагировать и стражники атакуют первыми!"],
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'guards_attack_init_enemy_first'
  },
  guards_attack_init: {
      id: 'guards_attack_init',
      music: '/audio/Битва.mp3',
      leftText: ["Бой начинается!"],
      rightImage: '/стражники.png',
      onEnter: () => {
          startCombat({
            prefix: 'guards',
            enemies: [
              { name: 'Илья', hp: 25, maxHp: 25 },
              { name: 'Настя', hp: 20, maxHp: 20 }
            ],
            order: ['player', 'Илья', 'Настя'],
            firstCombatant: 'player',
            rightImage: '/стражники.png',
            deathSceneId: 'guards_death',
            victorySceneId: 'guards_victory'
          });
      },
      options: []
  },
  guards_attack_init_enemy_first: {
      id: 'guards_attack_init_enemy_first',
      music: '/audio/Битва.mp3',
      leftText: ["Стражники кидаются первыми!"],
      rightImage: '/стражники.png',
      onEnter: () => {
          startCombat({
            prefix: 'guards',
            enemies: [
              { name: 'Илья', hp: 25, maxHp: 25 },
              { name: 'Настя', hp: 20, maxHp: 20 }
            ],
            order: ['player', 'Илья', 'Настя'],
            firstCombatant: 'Илья',
            rightImage: '/стражники.png',
            deathSceneId: 'guards_death',
            victorySceneId: 'guards_victory'
          });
      },
      options: []
  },
  guards_attack_roll: {
      id: 'guards_attack_roll',
      leftText: ["Ты атакуешь..."],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: "Бросок атаки",
      rollButtonText: "Бросить кубик",
      options: []
  },
  guards_attack_damage: {
      id: 'guards_attack_damage',
      leftText: ["Ты пробил броню! Наноси урон!"],
      rightImage: '/стражники.png',
      diceRoll: 'd4',
      rollButtonText: "Бросить кубик",
      options: []
  },
  guards_attack_damage_result: {
      id: 'guards_attack_damage_result',
      leftText: [], // Dynamically filled
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'guards_enemy_turn_ilya' // Dynamically updated
  },
  guards_attack_miss: {
      id: 'guards_attack_miss',
      leftText: [], // Dynamically filled
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'guards_enemy_turn_ilya' // Dynamically updated
  },
  guards_combat_result: {
      id: 'guards_combat_result',
      leftText: [], 
      rightImage: '/стражники.png',
      options: [
          { text: "Ударить Илью", action: 'attack_ilya' },
          { text: "Ударить Настю", action: 'attack_nastya' }
      ]
  },
  guards_enemy_turn_ilya: {
      id: 'guards_enemy_turn_ilya',
      leftText: ["Илья замахивается дубинкой!"],
      rightImage: '/стражники.png',
      diceRoll: 'd12',
      rollLabel: "Атака Ильи",
      rollButtonText: "Далее",
      options: []
  },
  guards_enemy_turn_ilya_result: {
      id: 'guards_enemy_turn_ilya_result',
      leftText: [], // Dynamically filled
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'guards_enemy_turn_nastya' // Dynamically updated
  },
  guards_enemy_turn_nastya: {
      id: 'guards_enemy_turn_nastya',
      leftText: ["Настя делает выпад мечом!"],
      rightImage: '/стражники.png',
      diceRoll: 'd12',
      rollLabel: "Атака Насти",
      rollButtonText: "Далее",
      options: []
  },
  guards_enemy_turn_nastya_result: {
      id: 'guards_enemy_turn_nastya_result',
      leftText: [], // Dynamically filled
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'guards_combat_round_end' // Dynamically updated
  },
  guards_combat_round_end: {
      id: 'guards_combat_round_end',
      leftText: [], // Dynamically filled
      rightImage: '/стражники.png',
      buttonText: "Продолжить бой",
      nextScene: 'guards_combat_result'
  },
  guards_victory: {
      id: 'guards_victory',
      music: 'restore',
      leftText: [
          "Оба стражника повержены.",
          "Тяжело дыша, ты оглядываешь место побоища."
      ],
      rightImage: '/стражники.png',
      onEnter: () => {
          cityFlags.value.guardsKilled = true;
      },
      options: [
          { text: "Пройтись по городу", nextScene: 'city_walk' },
          { text: "Пойти на базар", nextScene: 'market_visit' },
          { text: "Пойти к жене Хозяина таверны", nextScene: 'keeper_wife' }
      ]
  },
  guards_leave_victory: {
      id: 'guards_leave_victory',
      leftText: ["Ты покидаешь место боя, оставляя тела стражников позади."],
      // buttonText: "В начало (Демо окончено)",
      // nextScene: 'prologue',
      options: [
        { text: "В начало сцены", action: 'restart_scene' },
        { text: "В начало игры", action: 'restart_game' }
      ]
  },
  guards_death: {
      id: 'guards_death',
      music: 'restore',
      leftText: ["Тебя зарубили стражники, словно капусту"],
      rightText: "Может он все таки цыган?",
      options: [
        { text: "В начало сцены", action: 'restart_scene' },
        { text: "В начало игры", action: 'restart_game' }
      ]
    },
  boss_chair_death: {
    id: 'boss_chair_death',
    music: 'restore',
    leftText: [
      "Ты спокойно обходишь и идешь к выходу.",
      "Уже перед выходом слышишь дикий ор, обернувшись ты успеваешь заметить как Босс бьет тебя стулом по голове."
    ],
    rightText: "ТЕБЯ УБИЛ ПЬЯНЫЙ БОСС",
    options: [
        { text: "В начало сцены", action: 'restart_scene' },
        { text: "В начало игры", action: 'restart_game' }
      ]
  },
  
  // Brothel Scene
  brothel_entrance: {
      id: 'brothel_entrance',
      music: '/audio/улица 2.mp3',
      speakerName: 'Даниила',
      leftText: [
          "Ты заходишь в бордель и видишь нужную тебе шлюху, ее зовут Даниила.",
          "Ты решаешь подойти ближе.",
          '"Привет красавчик, всего 3 золотых на час"'
      ],
      rightImage: '/Даниила.png',
      options: [
          { text: "Мне нужен компромат на Казака, я знаю он захаживает к тебе", nextScene: 'brothel_daniela_secrets' }
      ]
  },
  brothel_daniela_secrets: {
      id: 'brothel_daniela_secrets',
      speakerName: 'Даниила',
      leftText: [
          '"С чего бы я должна делиться секретами? Я тебя в первые вижу."'
      ],
      rightImage: '/Даниила.png',
      // Options handled dynamically based on state
      onEnter: () => {
         // Logic handled in template or computed options, but Scene structure is static.
         // We need a way to filter options.
         // We will use a special action 'brothel_secrets_choice' to determine options or just render all and filter in template?
         // The current system uses static options. We need dynamic options.
         // Workaround: Use different scene IDs for different states or modify options in onEnter (reactive).
         // Better: Use a computed property for currentScene that filters options.
         // For now, let's just use 'brothel_daniela_secrets' and we will inject logic in the handleTransition or computed.
      },
      // Placeholder, will be overriden by computed or specialized scenes
      options: [
        { text: "Попытаться соблазнить", nextScene: 'brothel_seduce_roll' },
        { text: "Предложить выпить", nextScene: 'brothel_drink_offer_roll' },
        { text: "Угрожать", nextScene: 'brothel_threaten' },
        { text: "Уйти", nextScene: 'brothel_exit_choices' }
      ]
  },
  brothel_seduce_roll: {
      id: 'brothel_seduce_roll',
      leftText: ["(Бросок на сексуальность, Сложность 2)"],
      rightImage: '/Даниила.png',
      diceRoll: 'd20',
      rollLabel: 'Сексуальность (DC 2)',
      rollOutcomes: [
          { min: 1, max: 1, nextScene: 'brothel_seduce_fail' },
          { min: 2, max: 20, nextScene: 'brothel_seduce_success' }
      ]
  },
  brothel_seduce_fail: {
      id: 'brothel_seduce_fail',
      speakerName: 'Даниила',
      leftText: [
          '"Эй, убери руки, меня пользуют по 15 человек в день, ты думаешь я поведусь???"'
      ],
      rightImage: '/Даниила.png',
      onEnter: () => {
          brothelFlags.value.seduceAttempted = true;
      },
      options: [
          // Filtered options will be handled by a dynamic check or manual duplication
          // Let's manually duplicate for now to avoid refactoring the whole engine
          { text: "Предложить выпить", nextScene: 'brothel_drink_offer_roll' },
          { text: "Угрожать", nextScene: 'brothel_threaten' },
          { text: "Уйти", nextScene: 'brothel_exit_choices' }
      ]
  },
  brothel_seduce_success: {
      id: 'brothel_seduce_success',
      leftText: [
          "Ты целуешь Даниилу в губы и прижимаешь к себе."
      ],
      rightImage: '/Даниила.png',
      buttonText: "Далее",
      nextScene: 'brothel_go_upstairs'
  },
  brothel_go_upstairs: {
      id: 'brothel_go_upstairs',
      speakerName: 'Даниила',
      leftText: [
          '"Ну ладно красавчик, пошли наверх"'
      ],
      rightImage: '/Даниила.png',
      options: [
          { text: "Пойти с шлюхой", action: 'sex_scene' }
      ]
  },
  brothel_after_sex: {
      id: 'brothel_after_sex',
      speakerName: 'Даниила',
      leftText: [
          '"Уф, ну ты прям ВЕЛИКАН! Что ты хочешь узнать?"'
      ],
      rightImage: '/Даниила.png',
      options: [
          { text: "Давай компромат на Казака", nextScene: 'brothel_give_evidence' }
      ]
  },
  brothel_give_evidence: {
      id: 'brothel_give_evidence',
      speakerName: 'Даниила',
      leftText: [
          '"Вот письмо, там все что тебе нужно."'
      ],
      rightImage: '/Даниила.png',
      options: [
          { text: "Взять письмо", action: 'take_letter' }
      ]
  },
  brothel_exit_choices: {
      id: 'brothel_exit_choices',
      leftText: ["Куда направимся?"],
      options: [
        { text: "Пройтись по городу", nextScene: 'city_walk' },
        { text: "Пойти на базар", nextScene: 'market_visit' },
        { text: "Пойти к жене Хозяина таверны", nextScene: 'keeper_wife' },
        { text: "Отнести письмо стражникам", nextScene: 'guards_letter_turnin' } // Will be filtered if no letter
      ]
  },
  guards_letter_turnin: {
      id: 'guards_letter_turnin',
      leftText: ['"Ну что, принес?"'],
      rightImage: '/стражники.png',
      options: [
          { text: "Держи", action: 'give_letter' },
          { text: "У нее ничего нет", nextScene: 'guards_letter_lie_roll' }
      ]
  },
  guards_letter_success: {
      id: 'guards_letter_success',
      leftText: ['"Отлично сработано, теперь ищи деньги оплатить штраф, срок до завтра"'],
      rightImage: '/стражники.png',
      onEnter: () => {
        cityFlags.value.metGuardsAfterBrothel = true;
      },
      options: [
           { text: "Пойти на базар", nextScene: 'market_visit' },
           { text: "Пойти к жене Хозяина таверны", nextScene: 'keeper_wife' }
      ]
  },
  guards_letter_lie_roll: {
      id: 'guards_letter_lie_roll',
      leftText: ["(Бросок на Харизму, Сложность 13)"],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: 'Харизма (DC 13)',
      rollOutcomes: [
          { min: 1, max: 12, nextScene: 'guards_letter_lie_fail' },
          { min: 13, max: 20, nextScene: 'guards_letter_lie_success' }
      ]
  },
  guards_letter_lie_success: {
      id: 'guards_letter_lie_success',
      leftText: ['"Ну ты пытался, даю срок выплатить штраф до завтра"'],
      rightImage: '/стражники.png',
      onEnter: () => {
        cityFlags.value.metGuardsAfterBrothel = true;
      },
      options: [
          { text: "Пойти на базар", nextScene: 'market_visit' },
          { text: "Пойти к жене Хозяина таверны", nextScene: 'keeper_wife' }
      ]
  },
  guards_letter_lie_fail: {
      id: 'guards_letter_lie_fail',
      leftText: ['"Кого ты пытаешься наебать щенок???"'],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'guards_attack_init' // Reuse combat
  },
  brothel_threaten: {
      id: 'brothel_threaten',
      speakerName: 'Даниила',
      leftText: ['"Охрана!!!!"'],
      rightImage: '/Даниила.png',
      buttonText: "Далее",
      nextScene: 'brothel_death_guards'
  },
  brothel_death_guards: {
      id: 'brothel_death_guards',
      leftText: [
          "Тебя забили хуями охранники барделя."
      ],
      rightText: "КТО ЖЕ МОГ ЗНАТЬ ЧТО У НИХ ТАКИЕ ДУБИНКИ?",
      options: [
          { text: "В начало сцены", action: 'restart_scene' },
          { text: "В начало игры", action: 'restart_game' }
      ]
  },
  // Drink Path
  brothel_drink_offer_roll: {
      id: 'brothel_drink_offer_roll',
      leftText: ["(Бросок на Харизму, Сложность 10)"],
      rightImage: '/Даниила.png',
      diceRoll: 'd20',
      rollLabel: 'Харизма (DC 10)',
      rollOutcomes: [
          { min: 1, max: 9, nextScene: 'brothel_drink_refuse' },
          { min: 10, max: 20, nextScene: 'brothel_drink_start' }
      ]
  },
  brothel_drink_refuse: {
      id: 'brothel_drink_refuse',
      speakerName: 'Даниила',
      leftText: ['"Я на работе не пью!"'],
      rightImage: '/Даниила.png',
      onEnter: () => {
          brothelFlags.value.drinkRefused = true;
      },
      options: [
          { text: "Попытаться соблазнить", nextScene: 'brothel_seduce_roll' },
          { text: "Угрожать", nextScene: 'brothel_threaten' },
          { text: "Уйти", nextScene: 'brothel_exit_choices' }
      ]
  },
  brothel_drink_start: {
      id: 'brothel_drink_start',
      speakerName: 'Даниила',
      leftText: ['"Давай"'],
      rightImage: '/Даниила.png',
      options: [
          { text: "Выпить", nextScene: 'brothel_drink_round_1', action: 'play_drink_sfx' }
      ]
  },
  brothel_drink_round_1: {
      id: 'brothel_drink_round_1',
      leftText: ["(Бросок на Выносливость, Сложность 3)"],
      rightImage: '/Даниила.png',
      diceRoll: 'd20',
      rollLabel: 'Выносливость (DC 3)',
      rollOutcomes: [
          { min: 1, max: 2, nextScene: 'brothel_death_drunk' },
          { min: 3, max: 20, nextScene: 'brothel_drink_round_1_success' }
      ]
  },
  brothel_drink_round_1_success: {
      id: 'brothel_drink_round_1_success',
      leftText: ["Ты выпил. Едем дальше?"],
      rightImage: '/Даниила.png',
      options: [
          { text: "Выпить еще", nextScene: 'brothel_drink_round_2', action: 'play_drink_sfx' },
          { text: "Уйти", nextScene: 'brothel_exit_choices' }
      ]
  },
  brothel_drink_round_2: {
      id: 'brothel_drink_round_2',
      leftText: ["(Бросок на Выносливость, Сложность 7)"],
      rightImage: '/Даниила.png',
      diceRoll: 'd20',
      rollLabel: 'Выносливость (DC 7)',
      rollOutcomes: [
          { min: 1, max: 6, nextScene: 'brothel_death_drunk' },
          { min: 7, max: 20, nextScene: 'brothel_drink_round_2_success' }
      ]
  },
  brothel_drink_round_2_success: {
      id: 'brothel_drink_round_2_success',
      leftText: ["Голова немного кружится."],
      rightImage: '/Даниила.png',
      options: [
          { text: "Выпить еще", nextScene: 'brothel_drink_round_3', action: 'play_drink_sfx' },
          { text: "Уйти", nextScene: 'brothel_exit_choices' }
      ]
  },
  brothel_drink_round_3: {
      id: 'brothel_drink_round_3',
      leftText: ["(Бросок на Выносливость, Сложность 12)"],
      rightImage: '/Даниила.png',
      diceRoll: 'd20',
      rollLabel: 'Выносливость (DC 12)',
      rollOutcomes: [
          { min: 1, max: 11, nextScene: 'brothel_death_drunk' },
          { min: 12, max: 20, nextScene: 'brothel_drink_round_3_success' }
      ]
  },
  brothel_drink_round_3_success: {
      id: 'brothel_drink_round_3_success',
      leftText: ["Ты держишься молодцом."],
      rightImage: '/Даниила.png',
      options: [
          { text: "Выпить еще", nextScene: 'brothel_drink_round_4', action: 'play_drink_sfx' },
          { text: "Спросить про компромат", nextScene: 'brothel_give_evidence' }
      ]
  },
  brothel_drink_round_4: {
      id: 'brothel_drink_round_4',
      leftText: ["(Бросок на Выносливость, Сложность 22)"],
      rightImage: '/Даниила.png',
      diceRoll: 'd20',
      rollLabel: 'Выносливость (DC 22)',
      rollOutcomes: [
          { min: 1, max: 21, nextScene: 'brothel_death_drunk' },
          { min: 22, max: 30, nextScene: 'brothel_give_evidence' } // God mode
      ]
  },
  brothel_death_drunk: {
      id: 'brothel_death_drunk',
      leftText: [
          "Ты напился до такой степени что тебя имел весь бардель - ты умер от разрыва жопы."
      ],
      rightText: "ВСЕГДА БУДЬ НА ЧЕКУ И БЕРЕГИ ОЧКО",
      options: [
          { text: "В начало сцены", action: 'restart_scene' },
          { text: "В начало игры", action: 'restart_game' }
      ]
  },
  city_walk: {
      id: 'city_walk',
      leftText: ["Пока ты гулял тебе прилетела какашка в лицо -1хп"],
      onEnter: () => {
          playerHp.value = Math.max(0, playerHp.value - 1);
          if (playerHp.value <= 0) {
            scenes.city_walk.leftText = ["Тебе прилетела какаха прямо в голову, ты рухнул на землю и подох от вони"];
            scenes.city_walk.rightText = "Дерьмовое убийство";
            scenes.city_walk.options = [
              { text: "В начало сцены", action: 'restart_scene' },
              { text: "В начало игры", action: 'restart_game' }
            ];
            scenes.city_walk.buttonText = undefined;
            scenes.city_walk.nextScene = undefined;
            return;
          }
          cityFlags.value.walkedCity = true;
          scenes.city_walk.rightText = undefined;
          scenes.city_walk.options = undefined;
          scenes.city_walk.leftText = ["Пока ты гулял тебе прилетела какашка в лицо -1хп"];
          scenes.city_walk.buttonText = "Вернуться";
          scenes.city_walk.nextScene = 'brothel_exit_choices';
      },
      buttonText: "Вернуться",
      nextScene: 'brothel_exit_choices'
  },
  market_visit: {
      id: 'market_visit',
      leftText: [
          "Ну вот пришел."
      ],
      options: [
          { text: "Купить зелье", action: 'buy_potion', nextScene: 'market_visit' },
          { text: "Пойти к жене Хозяина таверны", nextScene: 'keeper_wife' }
      ]
  },
  keeper_wife: {
      id: 'keeper_wife',
      speakerName: 'Жена Хозяина таверны',
      leftText: ['"Чего тебе?"'],
      rightImage: '/жена хозяина таверны.png',
      options: [
        { text: "Я пришел чтобы помочь твоей подруге, расскажи что случилось", nextScene: 'keeper_wife_explanation' }
      ]
  },
  keeper_wife_explanation: {
      id: 'keeper_wife_explanation',
      speakerName: 'Жена Хозяина таверны',
      leftText: [
        '"Моя подруга массово покупала фанфики о том как Драко Малфой трахает Гермиону, вот и задолжала этому Казаку. Я видела как он пошел к ее дому, тебе надо спешить. Возьми это."'
      ],
      rightImage: '/жена хозяина таверны.png',
      options: [
        { text: "Взять свиток", action: 'take_scroll' }
      ]
  },
  keeper_wife_post_scroll: {
      id: 'keeper_wife_post_scroll',
      speakerName: 'Жена Хозяина таверны',
      leftText: ['"Тебе нужна броня, а то с голым задом тебя отстрапонят, у Зайчика есть подходящая, советую сходить к нему"'],
      rightImage: '/жена хозяина таверны.png',
      options: [
          { text: "Пойти к Зайчику", nextScene: 'zaychik_encounter' }
      ]
  },
  zaychik_encounter: {
      id: 'zaychik_encounter',
      leftText: ["Ты видишь кудрявого и косоглазого парня, он сидит облокотившись на стену."],
      rightImage: '/Шиша.png',
      options: [
          { text: "Эй Зайчик, говорят у тебя есть доспехи?", nextScene: 'zaychik_riddle' }
      ]
  },
  zaychik_riddle: {
      id: 'zaychik_riddle',
      speakerName: 'Зайчик',
      leftText: ['"Есть, угадаешь куда смотрю, подарю доспехи"'],
      rightImage: '/Шиша.png',
      options: [
          { text: "На меня", action: 'zaychik_wrong_me' },
          { text: "На небо", action: 'zaychik_wrong_sky' },
          { text: "Вниз", action: 'zaychik_wrong_down' },
          { text: "Я не знаю", action: 'zaychik_wrong_unknown' },
          { text: "Вверх", nextScene: 'zaychik_success' }
      ]
  },
  zaychik_wrong_feedback: {
      id: 'zaychik_wrong_feedback',
      leftText: [], // Filled dynamically
      rightImage: '/Шиша.png',
      buttonText: "Попробовать еще",
      nextScene: 'zaychik_riddle'
  },
  zaychik_death: {
      id: 'zaychik_death',
      leftText: ["Ты погиб"],
      rightText: "тебя загрыз Зайчик",
      options: [
        { text: "В начало сцены", action: 'restart_scene' },
        { text: "В начало игры", action: 'restart_game' }
      ]
  },
  zaychik_success: {
      id: 'zaychik_success',
      speakerName: 'Зайчик',
      leftText: ['"Правильно!!!"'],
      rightImage: '/Шиша.png',
      options: [
          { text: "Взять броню", action: 'take_armor' }
      ]
  },
  zaychik_post_armor: {
      id: 'zaychik_post_armor',
      leftText: ["(Броня получена)"],
      rightImage: '/Шиша.png',
      options: [
          { text: "Пойти к дому Кати", nextScene: 'katya_path_wizard' }
      ]
  },
  katya_path_wizard: {
      id: 'katya_path_wizard',
      leftText: ["Ты видишь лавку колдуна"],
      rightImage: '/улица.jpg',
      options: [
          { text: "Зайти", nextScene: 'wizard_shop_enter' }
      ]
  },
  wizard_shop_enter: {
      id: 'wizard_shop_enter',
      speakerName: 'Артем',
      leftText: ['"Я знал что ты придешь."'],
      rightImage: '/Артем.png',
      options: [
          { text: "Откуда ты знал?", nextScene: 'artem_known' }
      ]
  },
  artem_known: {
      id: 'artem_known',
      speakerName: 'Артем',
      leftText: ['"Я великий маг!!!"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Ты можешь видеть будущее?", nextScene: 'artem_linear' }
      ]
  },
  artem_linear: {
      id: 'artem_linear',
      speakerName: 'Артем',
      leftText: ['"Нет идиот, сюжет линейный, ты не мог пройти мимо лавки!"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Что тебе нужно от меня?", nextScene: 'artem_need_weapon' }
      ]
  },
  artem_need_weapon: {
      id: 'artem_need_weapon',
      speakerName: 'Артем',
      leftText: [
          '"Я знаю что тебя ждет битва, разработчик не смог придумать ничего лучше чем подсунуть меня, для того чтобы дать тебе оружие. Не кулаками же ты будешь побеждать Казака!"'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Давай сюда оружие сраный NPC.", nextScene: 'artem_three_questions_intro' }
      ]
  },
  artem_three_questions_intro: {
      id: 'artem_three_questions_intro',
      speakerName: 'Артем',
      leftText: [
          '"Все не так просто ты должен ответить на три вопроса, ответишь верно и получишь преимущество над врагом, если же нет, то храни тебя Селуне."'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Давай свои вопросы", nextScene: 'artem_riddle_1' }
      ]
  },
  artem_riddle_1: {
      id: 'artem_riddle_1',
      speakerName: 'Артем',
      leftText: [
          'Я могу быть сломан,',
          'Но не тронут рукой.',
          'Меня можно дать',
          'И тут же потерять.',
          'что я?'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Стекло", action: 'artem_r1_wrong' },
          { text: "Сердце", action: 'artem_r1_wrong' },
          { text: "Обещание", nextScene: 'artem_riddle_1_correct' }
      ]
  },
  artem_riddle_1_correct: {
      id: 'artem_riddle_1_correct',
      speakerName: 'Артем',
      leftText: ['"Верно, не даром в школу ходил, слушай второй вопрос"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Давай", nextScene: 'artem_riddle_2' }
      ]
  },
  artem_riddle_2: {
      id: 'artem_riddle_2',
      speakerName: 'Артем',
      leftText: [
          'Я говорю без языка,',
          'Слышу без ушей,',
          'Прихожу без шагов',
          'И исчезаю без следа.',
          'Я могу нести истину',
          'Или погубить короля.',
          'что я?'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Слух", nextScene: 'artem_riddle_2_correct' },
          { text: "Мысль", action: 'artem_r2_wrong' },
          { text: "Письмо", action: 'artem_r2_wrong' }
      ]
  },
  artem_riddle_2_correct: {
      id: 'artem_riddle_2_correct',
      speakerName: 'Артем',
      leftText: ['"Я знал, что ты тот еще сплетник, слушай третий вопрос"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Давай", nextScene: 'artem_riddle_3' }
      ]
  },
  artem_riddle_3: {
      id: 'artem_riddle_3',
      speakerName: 'Артем',
      leftText: [
          'Я запираю, не имея дверей,',
          'Храню, не имея сундуков,',
          'Я спасаю и гублю одновременно.',
          'Чем сильнее меня боятся,',
          'Тем больше меня становится.',
          'Кто я?'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Тайна", action: 'artem_r3_wrong' },
          { text: "Тьма", action: 'artem_r3_wrong' },
          { text: "Страх", nextScene: 'artem_riddle_3_correct' }
      ]
  },
  artem_riddle_3_correct: {
      id: 'artem_riddle_3_correct',
      speakerName: 'Артем',
      leftText: ['"Ты ответил на все вопросы и заслужил награду"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Взять меч", action: 'take_sword' }
      ]
  },
  artem_club_offer: {
      id: 'artem_club_offer',
      speakerName: 'Артем',
      leftText: ['"Вот ты дубина, на тебе дубину"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Взять дубинку", action: 'take_club' }
      ]
  },
  artem_risk_intro: {
      id: 'artem_risk_intro',
      speakerName: 'Артем',
      leftText: [
          '"У меня есть еще вопрос, готов ли ты рискнуть, на кону в прямом смысле твоя жизнь"'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Спрашивай", nextScene: 'artem_risk_question' },
          { text: "Не хочу рисковать", nextScene: 'artem_risk_refuse' }
      ]
  },
  artem_risk_refuse: {
      id: 'artem_risk_refuse',
      speakerName: 'Артем',
      leftText: ['"Тогда удачи тебе путник"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Уйти", nextScene: 'artem_outside' }
      ]
  },
  artem_risk_question: {
      id: 'artem_risk_question',
      speakerName: 'Артем',
      leftText: [
          'Я вхожу в тебя без боли.',
          'Меня теряют ночью',
          'И ищут утром.',
          'Без меня ты слаб,',
          'Но со мной — не бессмертен.',
          'Кто я?'
      ],
      rightImage: '/Артем.png',
      options: [
          { text: "Вино", action: 'artem_risk_wrong' },
          { text: "Сон", nextScene: 'artem_risk_sleep' },
          { text: "Кровь", action: 'artem_risk_wrong' }
      ]
  },
  artem_risk_sleep: {
      id: 'artem_risk_sleep',
      speakerName: 'Артем',
      leftText: ['"Ты теряешь сознание"'],
      rightImage: '/Артем.png',
      options: [
          { text: "Очнуться", action: 'artem_wake_up' }
      ]
  },
  artem_thrown_out: {
      id: 'artem_thrown_out',
      leftText: [
          "Волшебника переполняет ярость и он взмахом руки вышибает тебя из палатки -5 макс. хп",
          "Ты выходишь на улицу"
      ],
      rightImage: '/улица.jpg',
      buttonText: "Продолжить путь",
      nextScene: 'merchant_walk_past'
  },
  artem_woke_up: {
      id: 'artem_woke_up',
      leftText: [
          "Ты лежишь на улице, вставая понимаешь что чувствуешь себя в разы лучше +15 макс. хп",
          "Ты выходишь на улицу"
      ],
      rightImage: '/улица.jpg',
      buttonText: "Продолжить путь",
      nextScene: 'merchant_walk_past'
  },
  artem_outside: {
      id: 'artem_outside',
      leftText: ["Ты выходишь на улицу"],
      rightImage: '/улица.jpg',
      buttonText: "Продолжить путь",
      nextScene: 'merchant_walk_past'
  },
  merchant_walk_past: {
      id: 'merchant_walk_past',
      music: '/audio/улица.mp3',
      leftText: [
          "Пройдя дальше по улице ты проходишь мимо купца.",
          "Он ходит вокруг своей телеги и ругается."
      ],
      rightImage: '/улица.jpg',
      onEnter: () => {
          merchantFlags.value.checkpointSet = false;
      },
      options: [
          { text: "Подойти", nextScene: 'merchant_kamaz_intro' },
          { text: "Пройти мимо", nextScene: 'merchant_leave' }
      ]
  },
  merchant_kamaz_intro: {
      id: 'merchant_kamaz_intro',
      speakerName: 'Купец',
      leftText: [
          '"Ебучий хлам, мать твою, продам нахуй."'
      ],
      rightImage: '/камаз.jpg',
      options: [
          { text: "Что друг, сломался?", nextScene: 'merchant_kamaz_problem' }
      ]
  },
  merchant_kamaz_problem: {
      id: 'merchant_kamaz_problem',
      speakerName: 'Купец',
      leftText: [
          '"Колесо опять отвалилось. Два миллиона золотых отдал за этот хлам."',
          '"Слушай, сможешь приподнять, а я колесо поставлю?"'
      ],
      rightImage: '/камаз.jpg',
      options: [
          { text: "Да не вопрос", nextScene: 'merchant_lift_roll' },
          { text: "Не друг, разбирайся сам", nextScene: 'merchant_leave' }
      ]
  },
  merchant_lift_roll: {
      id: 'merchant_lift_roll',
      speakerName: 'Купец',
      leftText: ["Ты пытаешься поднять телегу."],
      rightImage: '/камаз.jpg',
      diceRoll: 'd20',
      rollButtonText: "Бросить кубик 1d20",
      rollLabel: 'Испытание на силу (DC 13)',
      onEnter: () => {
          if (!merchantFlags.value.checkpointSet) {
              merchantCheckpointHp.value = playerHp.value;
              merchantCheckpointInventory.value = JSON.parse(JSON.stringify(inventory.value));
              merchantCheckpointEquipment.value = JSON.parse(JSON.stringify(equipment.value));
              merchantFlags.value.checkpointSet = true;
          }
      },
      rollOutcomes: [
          { min: 1, max: 12, nextScene: 'merchant_lift_fail', damage: 4 },
          { min: 13, max: 20, nextScene: 'merchant_lift_success' }
      ]
  },
  merchant_lift_fail: {
      id: 'merchant_lift_fail',
      leftText: [
          "Ты не удерживаешь телегу и роняешь себе на ногу -4хп."
      ],
      rightImage: '/камаз.jpg',
      onEnter: () => {
          if (playerHp.value <= 0) {
              handleTransition('merchant_cart_death');
          }
      },
      options: [
          { text: "Попробовать снова", nextScene: 'merchant_lift_roll' },
          { text: "Извини друг, не получается", nextScene: 'merchant_cant_help' }
      ]
  },
  merchant_cant_help: {
      id: 'merchant_cant_help',
      speakerName: 'Купец',
      leftText: [
          '"Ладно, бывает. Видать не в жилу."'
      ],
      rightImage: '/камаз.jpg',
      buttonText: "Уйти",
      nextScene: 'post_merchant_check'
  },
  merchant_lift_success: {
      id: 'merchant_lift_success',
      speakerName: 'Купец',
      leftText: [
          '"Во, спасибо. Заебала эта телега."',
          '"Вот тебе за старания."'
      ],
      rightImage: '/камаз.jpg',
      options: [
          { text: "Взять зелье", action: 'merchant_take_potion' }
      ]
  },
  merchant_after_reward: {
      id: 'merchant_after_reward',
      leftText: [
          "Ты прячешь зелье и отходишь от телеги."
      ],
      rightImage: '/камаз.jpg',
      buttonText: "Уйти",
      nextScene: 'post_merchant_check'
  },
  merchant_leave: {
      id: 'merchant_leave',
      leftText: ["Ты решаешь не лезть и идешь дальше."],
      rightImage: '/улица.jpg',
      buttonText: "Уйти",
      nextScene: 'post_merchant_check'
  },
  merchant_cart_death: {
      id: 'merchant_cart_death',
      leftText: [
          "Телега валится, как будто ждала этого всю жизнь.",
          "Ты даже не успеваешь понять, что хрустнуло первым."
      ],
      rightText: "ТЕБЯ РАЗДАВИЛО ТЕЛЕГОЙ",
      options: [
          { text: "В начало сцены", action: 'restart_merchant' },
          { text: "В начало игры", action: 'restart_game' }
      ]
  },
  post_merchant_check: {
      id: 'post_merchant_check',
      leftText: ["(Проверка...)"],
      onEnter: () => {
          if (cityFlags.value.metGuardsAfterBrothel || cityFlags.value.guardsKilled) {
              handleTransition('katya_cossack_intro');
          } else {
              handleTransition('katya_guards_intro');
          }
      }
  },
  katya_cossack_intro: {
      id: 'katya_cossack_intro',
      music: '/audio/улица.mp3',
      speakerName: 'Казак',
      leftText: [
          "Подойдя к дому Кати ты видишь около него Казака и мужиков в масках."
      ],
      rightImage: '/казак.png',
      onEnter: () => {
          setKatyaCossackPreview();
      },
      buttonText: "Подойти",
      nextScene: 'katya_cossack_confront'
  },
  katya_cossack_confront: {
      id: 'katya_cossack_confront',
      speakerName: 'Казак',
      leftText: [
          '"О, глянь. Еще один герой пришел."',
          '"Катя мне должна. И я свое забираю. Не лезь — и уйдешь целый."'
      ],
      rightImage: '/казак.png',
      options: [
          { text: "Атаковать", nextScene: 'katya_cossack_attack_init_player_first' },
          { text: "эй толстая жопа тебе пиздец", nextScene: 'katya_cossack_intimidation_roll' },
          { text: "Предъявить компромат", nextScene: 'katya_cossack_compromat' }
      ]
  },
  katya_cossack_compromat: {
      id: 'katya_cossack_compromat',
      speakerName: 'Герой',
      onEnter: () => {
          const letterIdx = inventory.value.findIndex(i => i?.id === 'letter');
          if (letterIdx !== -1) {
              inventory.value[letterIdx] = null;
          }
      },
      leftText: [
          "Ты читаешь компромат.",
          "Все фанфики что я продавал - подделка. И вообще мне больше нравится Гарри чем Драко...",
          "Мужики переглядываются, ругаясь матом бросают оружие и уходят. Кажется, один даже плакал.",
          '"Казак хмурится, тянется к сабле и шипит: «Ладно. Сам.»"'
      ],
      rightImage: '/казак.png',
      buttonText: "К бою!",
      nextScene: 'katya_cossack_duel_init_enemy_first'
  },
  katya_cossack_duel_init_enemy_first: {
      id: 'katya_cossack_duel_init_enemy_first',
      music: '/audio/Битва.mp3',
      leftText: ["Казак бьет первым!"],
      rightImage: '/казак.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_cossack',
            enemies: [
              { name: 'Казак', hp: 50, maxHp: 50 }
            ],
            order: ['player', 'Казак'],
            firstCombatant: 'Казак',
            rightImage: '/казак.png',
            deathSceneId: 'katya_cossack_death',
            victorySceneId: 'katya_cossack_victory'
          });
      },
      options: []
  },
  katya_cossack_talk: {
      id: 'katya_cossack_talk',
      speakerName: 'Казак',
      leftText: [
          '"Спокойно? Ну давай. Только быстро."',
          '"У меня времени нет. Деньги — это не чувства."'
      ],
      rightImage: '/казак.png',
      options: [
          { text: "Уйти", nextScene: 'katya_cossack_leave' },
          { text: "Атаковать", nextScene: 'katya_cossack_attack_init_enemy_first' }
      ]
  },
  katya_cossack_leave: {
      id: 'katya_cossack_leave',
      leftText: [
          "Ты отходишь от дома.",
          "Сзади слышишь, как Казак снова орёт на Катю через дверь."
      ],
      rightImage: '/казак.png',
      buttonText: "В начало",
      nextScene: 'prologue'
  },
  katya_cossack_intimidation_roll: {
      id: 'katya_cossack_intimidation_roll',
      speakerName: 'Казак',
      leftText: ['Ты делаешь шаг вперед и говоришь так, чтобы слышали все.'],
      rightImage: '/казак.png',
      diceRoll: 'd20',
      rollLabel: 'Запугивание (DC 18)',
      rollButtonText: "Бросить кубик 1d20",
      rollOutcomes: [
          { min: 1, max: 17, nextScene: 'katya_cossack_intimidation_fail' },
          { min: 18, max: 20, nextScene: 'katya_cossack_intimidation_success' }
      ]
  },
  katya_cossack_intimidation_success: {
      id: 'katya_cossack_intimidation_success',
      speakerName: 'Казак',
      leftText: [
          "Казак описался, заплакал и ушел вместе с мужиками."
      ],
      rightImage: '/казак.png',
      buttonText: "Войти в дом",
      nextScene: 'katya_after_rescue'
  },
  katya_cossack_intimidation_fail: {
      id: 'katya_cossack_intimidation_fail',
      speakerName: 'Казак',
      leftText: [
          '"Ты чего, клоун?"',
          '"Держите его."'
      ],
      rightImage: '/казак.png',
      buttonText: "К бою!",
      nextScene: 'katya_cossack_attack_init_enemy_first'
  },
  katya_cossack_attack_init_player_first: {
      id: 'katya_cossack_attack_init_player_first',
      music: '/audio/Битва.mp3',
      leftText: ["Бой начинается!"],
      rightImage: '/казак.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_cossack',
            enemies: [
              { name: 'Казак', hp: 50, maxHp: 50 },
              { name: 'Мужик слева', hp: 25, maxHp: 25 },
              { name: 'Мужик справа', hp: 30, maxHp: 30 }
            ],
            order: ['player', 'Казак', 'Мужик слева', 'Мужик справа'],
            firstCombatant: 'player',
            rightImage: '/казак.png',
            deathSceneId: 'katya_cossack_death',
            victorySceneId: 'katya_cossack_victory'
          });
      },
      options: []
  },
  katya_cossack_attack_init_enemy_first: {
      id: 'katya_cossack_attack_init_enemy_first',
      music: '/audio/Битва.mp3',
      leftText: ["Казак бьет первым!"],
      rightImage: '/казак.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_cossack',
            enemies: [
              { name: 'Казак', hp: 50, maxHp: 50 },
              { name: 'Мужик слева', hp: 25, maxHp: 25 },
              { name: 'Мужик справа', hp: 30, maxHp: 30 }
            ],
            order: ['player', 'Казак', 'Мужик слева', 'Мужик справа'],
            firstCombatant: 'Казак',
            rightImage: '/казак.png',
            deathSceneId: 'katya_cossack_death',
            victorySceneId: 'katya_cossack_victory'
          });
      },
      options: []
  },
  katya_cossack_victory: {
      id: 'katya_cossack_victory',
      music: 'restore',
      leftText: [
          "Ты с трудом победил."
      ],
      rightImage: '/казак.png',
      buttonText: "Войти в дом",
      nextScene: 'katya_after_rescue'
  },
  katya_cossack_death: {
      id: 'katya_cossack_death',
      music: 'restore',
      leftText: ["Казак убил тебя и продал Катю в сексуальное рабство."],
      rightText: "ТЫ УМЕР",
      options: [
          { text: "В начало сцены", action: 'restart_scene' },
          { text: "В начало игры", action: 'restart_game' }
      ]
  },
  katya_after_rescue: {
      id: 'katya_after_rescue',
      music: '/audio/улица.mp3',
      speakerName: 'Катя',
      leftText: [
          "Мой герой ты спас меня, пойдем скорее отсюда"
      ],
      rightImage: '/Катя.png',
      options: [
          { text: "Фанфики что ты покупала подделка", nextScene: 'katya_house_fanfics_death' },
          { text: "Для начала благодарственный минет не помешал бы", nextScene: 'katya_house_bj_roll' },
          { text: "Уйти с Катей", action: 'katya_leave_with_katya' }
      ]
  },
  katya_house_bj_roll: {
      id: 'katya_house_bj_roll',
      music: '/audio/улица.mp3',
      leftText: ["(Бросок 1d20, проверка на сексуальность, Сложность 10)"],
      rightImage: '/Катя.png',
      diceRoll: 'd20',
      rollLabel: 'Сексуальность (DC 10)',
      rollButtonText: "Бросить кубик 1d20",
      rollOutcomes: [
          { min: 1, max: 9, nextScene: 'katya_house_bj_fail' },
          { min: 10, max: 20, nextScene: 'katya_house_bj_success' }
      ]
  },
  katya_house_bj_success: {
      id: 'katya_house_bj_success',
      music: '/audio/улица.mp3',
      leftText: ["Катя улыбается и берет тебя за руку."],
      rightImage: '/Катя.png',
      buttonText: "Уйти с Катей",
      nextScene: 'katya_house_leave'
  },
  katya_house_bj_fail: {
      id: 'katya_house_bj_fail',
      music: '/audio/улица.mp3',
      leftText: ["Катя смотрит на тебя с отвращением."],
      rightImage: '/Катя.png',
      buttonText: "Уйти",
      nextScene: 'katya_house_leave'
  },
  katya_house_leave: {
      id: 'katya_house_leave',
      leftText: ["(Переход...)"],
      onEnter: () => {
          if (cityFlags.value.guardsKilled) {
              handleTransition('tavern_return_hero');
          } else {
              handleTransition('katya_guards_after_home_intro');
          }
      }
  },
  katya_guards_after_home_intro: {
      id: 'katya_guards_after_home_intro',
      music: '/audio/улица.mp3',
      speakerName: 'Стражники',
      leftText: ["Пора платить штраф."],
      rightImage: '/стражники.png',
      options: [
          { text: "Прочитать свиток", nextScene: 'katya_guards_after_home_scroll_roll' },
          { text: "Денег нет", nextScene: 'katya_guards_after_home_no_money' },
          { text: "Атаковать", nextScene: 'katya_guards_after_home_attack_init_player_first' }
      ]
  },
  katya_guards_after_home_scroll_roll: {
      id: 'katya_guards_after_home_scroll_roll',
      speakerName: 'Стражники',
      leftText: ['Ты достаешь свиток и читаешь - "Хоп мусарок, не шей мне срок"'],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: 'Интеллект (DC 7)',
      rollButtonText: "Бросить кубик 1d20",
      onEnter: () => {
          equipment.value.scroll = null;
      },
      rollOutcomes: [
          { min: 1, max: 6, nextScene: 'katya_guards_after_home_scroll_fail' },
          { min: 7, max: 20, nextScene: 'katya_guards_after_home_scroll_success' }
      ]
  },
  katya_guards_after_home_scroll_success: {
      id: 'katya_guards_after_home_scroll_success',
      speakerName: 'Стражники',
      leftText: ["Стражники просто ушли."],
      rightImage: '/стражники.png',
      buttonText: "В таверну",
      nextScene: 'tavern_return_hero'
  },
  katya_guards_after_home_scroll_fail: {
      id: 'katya_guards_after_home_scroll_fail',
      speakerName: 'Стражники',
      leftText: ['"Ага, хрен тебе."'],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'katya_guards_after_home_attack_init_enemy_first'
  },
  katya_guards_after_home_no_money: {
      id: 'katya_guards_after_home_no_money',
      speakerName: 'Стражники',
      leftText: ['"Тогда пошли на висилицу."'],
      rightImage: '/стражники.png',
      options: [
          { text: "Атаковать", nextScene: 'katya_guards_after_home_attack_init_player_first' },
          { text: "Сбежать", nextScene: 'katya_guards_after_home_flee_roll' }
      ]
  },
  katya_guards_after_home_flee_roll: {
      id: 'katya_guards_after_home_flee_roll',
      speakerName: 'Стражники',
      leftText: ["(Бросок на ловкость, Сложность 10)"],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: 'Ловкость (DC 10)',
      rollButtonText: "Бросить кубик 1d20",
      rollOutcomes: [
          { min: 1, max: 9, nextScene: 'katya_guards_after_home_flee_fail' },
          { min: 10, max: 20, nextScene: 'tavern_return_hero' }
      ]
  },
  katya_guards_after_home_flee_fail: {
      id: 'katya_guards_after_home_flee_fail',
      leftText: ["Не получилось сбежать."],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'katya_guards_after_home_attack_init_enemy_first'
  },
  katya_guards_after_home_attack_init_player_first: {
      id: 'katya_guards_after_home_attack_init_player_first',
      music: '/audio/Битва.mp3',
      leftText: ["Ты кидаешься первым!"],
      rightImage: '/стражники.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_guards_after_home',
            enemies: [
              { name: 'Илья', hp: 25, maxHp: 25 },
              { name: 'Настя', hp: 20, maxHp: 20 }
            ],
            order: ['player', 'Илья', 'Настя'],
            firstCombatant: 'player',
            rightImage: '/стражники.png',
            deathSceneId: 'katya_guards_death',
            victorySceneId: 'katya_guards_after_home_victory'
          });
      },
      options: []
  },
  katya_guards_after_home_attack_init_enemy_first: {
      id: 'katya_guards_after_home_attack_init_enemy_first',
      music: '/audio/Битва.mp3',
      leftText: ["Стражники бьют первыми!"],
      rightImage: '/стражники.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_guards_after_home',
            enemies: [
              { name: 'Илья', hp: 25, maxHp: 25 },
              { name: 'Настя', hp: 20, maxHp: 20 }
            ],
            order: ['player', 'Илья', 'Настя'],
            firstCombatant: 'Илья',
            rightImage: '/стражники.png',
            deathSceneId: 'katya_guards_death',
            victorySceneId: 'katya_guards_after_home_victory'
          });
      },
      options: []
  },
  katya_guards_after_home_victory: {
      id: 'katya_guards_after_home_victory',
      music: 'restore',
      leftText: ["Оба стражника повержены."],
      rightImage: '/стражники.png',
      onEnter: () => {
          cityFlags.value.guardsKilled = true;
      },
      buttonText: "В таверну",
      nextScene: 'tavern_return_hero'
  },
  katya_house_fanfics_death: {
      id: 'katya_house_fanfics_death',
      music: 'restore',
      leftText: ["Катя вгрызается тебе в горло"],
      rightText: "ТЫ УМЕР",
      options: [
          { text: "В начало сцены", action: 'restart_scene' },
          { text: "В начало игры", action: 'restart_game' }
      ]
  },
  tavern_return_hero: {
      id: 'tavern_return_hero',
      music: '/audio/tavern_music.mp3',
      leftText: ["Герой вернулся!!!"],
      rightImage: '/tavern_keeper.png',
      options: [
          { text: "Подойти к Хозяину таверны", nextScene: 'tavern_return_keeper_1' }
      ]
  },
  tavern_return_keeper_1: {
      id: 'tavern_return_keeper_1',
      music: '/audio/tavern_music.mp3',
      speakerName: 'Хозяин таверны',
      leftText: ["Да друг, тяжелое было испытание, посмотри как ты изменился, прям не узнать."],
      rightImage: '/tavern_keeper.png',
      options: [
          { text: "Посмотреть в зеркало", nextScene: 'tavern_return_mirror' }
      ]
  },
  tavern_return_mirror: {
      id: 'tavern_return_mirror',
      music: '/audio/tavern_music.mp3',
      leftText: ["Ты подходишь к зеркалу."],
      rightImage: '/Слива2.png',
      buttonText: "Вернуться к Хозяину таверны",
      nextScene: 'tavern_return_keeper_2'
  },
  tavern_return_keeper_2: {
      id: 'tavern_return_keeper_2',
      music: '/audio/tavern_music.mp3',
      speakerName: 'Хозяин таверны',
      leftText: [
          "Испытание было не из легких, но ты не сдавался, ты преодолевал все трудности и шел  к своей цели, не ради награды, а ради приключений. В этом весь ты, человек чьей силе воли можно завидовать. Настоящий мужчина."
      ],
      rightImage: '/tavern_keeper.png',
      buttonText: "Получить награду",
      nextScene: 'tavern_return_reward'
  },
  tavern_return_reward: {
      id: 'tavern_return_reward',
      music: '/audio/tavern_music.mp3',
      leftText: [
          "Поздравляем тебя с днем твоего рождения! Мы с Надей от всей души рады что у нас есть такой друг. Я горжусь тобой и тем каким человеком ты стал. Ты пример того что дружба не измеряется ни деньгами ни временем. Люблю тебя!"
      ],
      rightImage: '/друзья.jpg',
      onEnter: () => {
          const baseText = [
              "Поздравляем тебя с днем твоего рождения! Мы с Надей от всей души рады что у нас есть такой друг. Я горжусь тобой и тем каким человеком ты стал. Ты пример того что дружба не измеряется ни деньгами ни временем. Люблю тебя!"
          ];
          scenes.tavern_return_reward.leftText = baseText;
          scenes.tavern_return_reward.buttonText = undefined;
          scenes.tavern_return_reward.nextScene = undefined;

          scheduleTimeout(() => {
              scenes.tavern_return_reward.leftText = [
                  ...baseText,
                  "",
                  "Игра посвещена лучшему другу Ивану Южалину.",
                  "Разработчик-сценарист - друг Иван.",
                  "Разработчик-тестировщик - подруга Надежда."
              ];
              scenes.tavern_return_reward.buttonText = "Главное меню";
              scenes.tavern_return_reward.nextScene = 'main_menu_redirect';

              visibleCount.value = scenes.tavern_return_reward.leftText.length;
              isComplete.value = true;
              scenesVersion.value++;
          }, 20000);
      }
  },
  main_menu_redirect: {
      id: 'main_menu_redirect',
      leftText: [],
      onEnter: () => {
          router.push('/');
      }
  },
  katya_guards_intro: {
      id: 'katya_guards_intro',
      music: '/audio/улица.mp3',
      speakerName: 'Стражники',
      leftText: [
          "Ты что сука обмануть нас решил"
      ],
      rightImage: '/стражники.png',
      options: [
          { text: "Как раз шел к Вам господа", nextScene: 'katya_guards_approach' },
          { text: "Уйдите с дороги или зарублю к хуям цыганским", nextScene: 'katya_guards_intimidation_roll' },
          { text: "Прочитать свиток вслух", nextScene: 'katya_guards_scroll_roll' },
          { text: "Атаковать", nextScene: 'katya_guards_attack_init_player_first' }
      ]
  },
  katya_guards_approach: {
      id: 'katya_guards_approach',
      speakerName: 'Стражники',
      leftText: ['"Давай сюда компромат."'],
      rightImage: '/стражники.png',
      options: [
          { text: "Отдать компромат", action: 'katya_give_letter' },
          { text: "Я не смог его добыть", nextScene: 'katya_guards_no_letter' },
          { text: "Хрен я Вам че дам", nextScene: 'katya_guards_refuse' }
      ]
  },
  katya_guards_letter_given: {
      id: 'katya_guards_letter_given',
      speakerName: 'Стражники',
      leftText: ['"Другое дело. Не затягивай с штрафом."'],
      rightImage: '/стражники.png',
      buttonText: "Уйти",
      nextScene: 'katya_cossack_intro'
  },
  katya_guards_no_letter: {
      id: 'katya_guards_no_letter',
      speakerName: 'Стражники',
      leftText: ['"Ах ты лживая сука."'],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'katya_guards_attack_init'
  },
  katya_guards_refuse: {
      id: 'katya_guards_refuse',
      speakerName: 'Стражники',
      leftText: ['"Ах ты лживая сука."'],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'katya_guards_attack_init'
  },
  katya_guards_intimidation_roll: {
      id: 'katya_guards_intimidation_roll',
      speakerName: 'Стражники',
      leftText: ["(Бросок на запугивание, Сложность 17)"],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: 'Запугивание (DC 17)',
      rollButtonText: "Бросить кубик 1d20",
      rollOutcomes: [
          { min: 1, max: 16, nextScene: 'katya_guards_intimidation_fail' },
          { min: 17, max: 20, nextScene: 'katya_guards_intimidation_success' }
      ]
  },
  katya_guards_intimidation_success: {
      id: 'katya_guards_intimidation_success',
      speakerName: 'Стражники',
      leftText: [
          "Стражники пугливо переглянулись.",
          '"Ладно. Не затягивай с штрафом."'
      ],
      rightImage: '/стражники.png',
      buttonText: "Уйти",
      nextScene: 'katya_cossack_intro'
  },
  katya_guards_intimidation_fail: {
      id: 'katya_guards_intimidation_fail',
      speakerName: 'Стражники',
      leftText: ['"Ага, хрен тебе."'],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'katya_guards_attack_init'
  },
  katya_guards_scroll_roll: {
      id: 'katya_guards_scroll_roll',
      speakerName: 'Стражники',
      leftText: [
          'Ты достаешь свиток и читаешь - "Хоп мусарок, не шей мне срок"'
      ],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: 'Интеллект (DC 7)',
      rollButtonText: "Бросить кубик 1d20",
      onEnter: () => {
          equipment.value.scroll = null;
      },
      rollOutcomes: [
          { min: 1, max: 6, nextScene: 'katya_guards_scroll_fail' },
          { min: 7, max: 20, nextScene: 'katya_guards_scroll_success' }
      ]
  },
  katya_guards_scroll_success: {
      id: 'katya_guards_scroll_success',
      speakerName: 'Стражники',
      leftText: ["Стражники просто ушли."],
      rightImage: '/стражники.png',
      buttonText: "Уйти",
      nextScene: 'katya_cossack_intro'
  },
  katya_guards_scroll_fail: {
      id: 'katya_guards_scroll_fail',
      speakerName: 'Стражники',
      leftText: ['"Ага, хрен тебе."'],
      rightImage: '/стражники.png',
      buttonText: "К бою!",
      nextScene: 'katya_guards_attack_init'
  },
  katya_guards_attack_init: {
      id: 'katya_guards_attack_init',
      music: '/audio/Битва.mp3',
      leftText: ["Бой начинается!"],
      rightImage: '/стражники.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_guards',
            enemies: [
              { name: 'Илья', hp: 25, maxHp: 25 },
              { name: 'Настя', hp: 20, maxHp: 20 }
            ],
            order: ['player', 'Илья', 'Настя'],
            firstCombatant: 'Илья',
            rightImage: '/стражники.png',
            deathSceneId: 'katya_guards_death',
            victorySceneId: 'katya_guards_victory'
          });
      },
      options: []
  },
  katya_guards_attack_init_player_first: {
      id: 'katya_guards_attack_init_player_first',
      music: '/audio/Битва.mp3',
      leftText: ["Ты кидаешься первым!"],
      rightImage: '/стражники.png',
      onEnter: () => {
          startCombat({
            prefix: 'katya_guards',
            enemies: [
              { name: 'Илья', hp: 25, maxHp: 25 },
              { name: 'Настя', hp: 20, maxHp: 20 }
            ],
            order: ['player', 'Илья', 'Настя'],
            firstCombatant: 'player',
            rightImage: '/стражники.png',
            deathSceneId: 'katya_guards_death',
            victorySceneId: 'katya_guards_victory'
          });
      },
      options: []
  },
  katya_guards_attack_roll: {
      id: 'katya_guards_attack_roll',
      leftText: ["Ты атакуешь..."],
      rightImage: '/стражники.png',
      diceRoll: 'd20',
      rollLabel: "Бросок атаки",
      rollButtonText: "Бросить кубик",
      options: []
  },
  katya_guards_attack_damage: {
      id: 'katya_guards_attack_damage',
      leftText: ["Ты пробил броню! Наноси урон!"],
      rightImage: '/стражники.png',
      diceRoll: 'd4',
      rollButtonText: "Бросить кубик",
      options: []
  },
  katya_guards_attack_damage_result: {
      id: 'katya_guards_attack_damage_result',
      leftText: [],
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'katya_guards_enemy_turn_ilya'
  },
  katya_guards_attack_miss: {
      id: 'katya_guards_attack_miss',
      leftText: [],
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'katya_guards_enemy_turn_ilya'
  },
  katya_guards_combat_result: {
      id: 'katya_guards_combat_result',
      leftText: [],
      rightImage: '/стражники.png',
      options: [
          { text: "Ударить Илью", action: 'attack_ilya' },
          { text: "Ударить Настю", action: 'attack_nastya' }
      ]
  },
  katya_guards_enemy_turn_ilya: {
      id: 'katya_guards_enemy_turn_ilya',
      leftText: ["Илья замахивается дубинкой!"],
      rightImage: '/стражники.png',
      diceRoll: 'd12',
      rollLabel: "Атака Ильи",
      rollButtonText: "Далее",
      options: []
  },
  katya_guards_enemy_turn_ilya_result: {
      id: 'katya_guards_enemy_turn_ilya_result',
      leftText: [],
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'katya_guards_enemy_turn_nastya'
  },
  katya_guards_enemy_turn_nastya: {
      id: 'katya_guards_enemy_turn_nastya',
      leftText: ["Настя делает выпад мечом!"],
      rightImage: '/стражники.png',
      diceRoll: 'd12',
      rollLabel: "Атака Насти",
      rollButtonText: "Далее",
      options: []
  },
  katya_guards_enemy_turn_nastya_result: {
      id: 'katya_guards_enemy_turn_nastya_result',
      leftText: [],
      rightImage: '/стражники.png',
      buttonText: "Далее",
      nextScene: 'katya_guards_combat_round_end'
  },
  katya_guards_combat_round_end: {
      id: 'katya_guards_combat_round_end',
      leftText: [],
      rightImage: '/стражники.png',
      buttonText: "Продолжить бой",
      nextScene: 'katya_guards_combat_result'
  },
  katya_guards_victory: {
      id: 'katya_guards_victory',
      music: 'restore',
      leftText: ["Сраные цыгане."],
      rightImage: '/стражники.png',
      onEnter: () => {
          cityFlags.value.guardsKilled = true;
      },
      options: [
          { text: "Взять щит", action: 'take_shield_katya' },
          { text: "Уйти", nextScene: 'katya_cossack_intro' }
      ]
  },
  katya_guards_shield_taken: {
      id: 'katya_guards_shield_taken',
      music: 'restore',
      leftText: ["(Щит получен)"],
      rightImage: '/стражники.png',
      buttonText: "Уйти",
      nextScene: 'katya_cossack_intro'
  },
  katya_guards_death: {
      id: 'katya_guards_death',
      music: 'restore',
      leftText: ["Тебя зарубили стражники, словно капусту"],
      rightText: "Да еб твою мать",
      options: [
          { text: "В начало сцены", action: 'restart_scene' },
          { text: "В начало игры", action: 'restart_game' }
      ]
  },
  boss_drink: {
    id: 'boss_drink',
    leftText: ["(Ветка в разработке: Вы сели пить с Боссом)"],
    buttonText: "В начало",
    nextScene: 'prologue'
  },
  boss_refuse: {
    id: 'boss_refuse',
    leftText: ["(Ветка в разработке: Вы отказали Боссу)"],
    buttonText: "В начало",
    nextScene: 'prologue'
  },
  boss_ignore: {
    id: 'boss_ignore',
    leftText: ["(Ветка в разработке: Вы проигнорировали Босса)"],
    buttonText: "В начало",
    nextScene: 'prologue'
  }
};

const currentScene = computed(() => scenes[currentSceneId.value] || scenes['prologue']);

const currentLines = computed(() => {
  scenesVersion.value;
  const base = currentScene.value.leftText || [];
  if (showPostSfx.value && currentScene.value.postSfxText) {
    return [...base, ...currentScene.value.postSfxText];
  }
  return base;
});

const availableOptions = computed(() => {
  if (!currentScene.value.options) return [];
  const opts = currentScene.value.options.filter(opt => {
    if (opt.text === "Дать монету") {
       return inventory.value.some(i => i?.id === 'coin');
    }
    if (opt.text === "Попытаться соблазнить") {
        return !brothelFlags.value.seduceAttempted;
    }
    if (opt.text === "Предложить выпить") {
        return !brothelFlags.value.drinkRefused;
    }
    if (opt.text === "Пройтись по городу") {
        return !cityFlags.value.walkedCity;
    }
    if (opt.text === "Отнести письмо стражникам") {
        return inventory.value.some(i => i?.id === 'letter');
    }
    if (opt.text === "Купить зелье") {
        return inventory.value.some(i => i?.id === 'coin');
    }
    if (opt.text === "Прочитать свиток вслух") {
        return !!equipment.value.scroll;
    }
    if (opt.text === "Прочитать свиток") {
        return !!equipment.value.scroll;
    }
    if (opt.text === "Отдать компромат") {
        return inventory.value.some(i => i?.id === 'letter');
    }
    if (opt.text === "Предъявить компромат") {
        return inventory.value.some(i => i?.id === 'letter');
    }
    if (opt.text === "Я не смог его добыть") {
        return !inventory.value.some(i => i?.id === 'letter');
    }
    if (opt.text === "Взять щит") {
        return !equipment.value.shield;
    }
    // Zaychik Riddle Options
    if (opt.text === "На меня") return !zaychikFlags.value.triedMe;
    if (opt.text === "На небо") return !zaychikFlags.value.triedSky;
    if (opt.text === "Вниз") return !zaychikFlags.value.triedDown;
    if (opt.text === "Я не знаю") return !zaychikFlags.value.triedUnknown;

    return true;
  });
  return opts;
});

// --- LOGIC ---

const handleTransition = async (nextSceneId: string) => {
  clearAllTimeouts();
  // Update State
  const prevSceneId = currentSceneId.value;
  currentSceneId.value = nextSceneId;
  pageNumber.value += 2; // Increment pages
  
  // Reset Animation
  visibleCount.value = 0;
  isComplete.value = false;
  showPostSfx.value = false;
  showRollButton.value = false;

  const scene = scenes[nextSceneId];
  
  // Execute scene entry logic (e.g. stats reset)
  if (scene.onEnter) {
    scene.onEnter(prevSceneId);
  }

  // Update Checkpoint for Major Scenes
  if (['prologue', 'boss_encounter', 'guards_encounter', 'brothel_entrance', 'katya_after_rescue', 'katya_guards_intro', 'katya_guards_after_home_intro', 'katya_cossack_intro', 'brothel_exit_choices', 'zaychik_encounter', 'guards_victory'].includes(nextSceneId)) {
      currentSceneStart.value = nextSceneId;
      checkpointHp.value = playerHp.value;
      // Deep copy to prevent reference issues
      checkpointInventory.value = JSON.parse(JSON.stringify(inventory.value));
      checkpointEquipment.value = JSON.parse(JSON.stringify(equipment.value));
      checkpointSnapshot.value = {
        sceneStartId: nextSceneId,
        playerHp: playerHp.value,
        playerMaxHp: playerMaxHp.value,
        inventory: deepCopy(inventory.value),
        equipment: deepCopy(equipment.value),
        brothelFlags: deepCopy(brothelFlags.value),
        cityFlags: deepCopy(cityFlags.value),
        merchantFlags: deepCopy(merchantFlags.value),
        zaychikFlags: deepCopy(zaychikFlags.value),
        merchantCheckpointHp: merchantCheckpointHp.value,
        merchantCheckpointInventory: deepCopy(merchantCheckpointInventory.value),
        merchantCheckpointEquipment: deepCopy(merchantCheckpointEquipment.value),
        bossOutcome: bossOutcome.value,
        enemies: deepCopy(enemies.value),
        combatLog: deepCopy(combatLog.value),
        combatPrefix: combatPrefix.value,
        combatTarget: combatTarget.value,
        combatTurnOrder: deepCopy(combatTurnOrder.value),
        combatTurnIndex: combatTurnIndex.value,
        combatDeathSceneId: combatDeathSceneId.value,
        combatVictorySceneId: combatVictorySceneId.value,
        combatRightImage: combatRightImage.value,
        preCombatMusic: preCombatMusic.value,
        currentMusicPath: currentMusicPath.value
      };
  }
  
  // Update music if scene specifies it
  if (scene.music) {
    let musicToPlay = scene.music;
    
    if (musicToPlay === 'restore') {
        if (preCombatMusic.value) {
            musicToPlay = preCombatMusic.value;
            preCombatMusic.value = null; // Reset after restore
        } else {
            // Fallback if nothing saved
            musicToPlay = '/audio/tavern_music.mp3'; 
        }
    }
    
    // Handle saving BEFORE switching
    if (musicToPlay === '/audio/Битва.mp3' && currentMusicPath.value !== '/audio/Битва.mp3' && !preCombatMusic.value) {
         preCombatMusic.value = currentMusicPath.value;
    }

    currentMusicPath.value = musicToPlay;
    audioManager.setMusic(musicToPlay).catch(e => console.warn('Music switch failed', e));
  }
  
  // Handle Dice Roll Setup (Manual Trigger)
  if (scene.diceRoll) {
     showRollButton.value = true;
  }
  
  // Play SFX Logic if exists
  if (scene.sfx) {
    // Show initial lines first (fast)
    // Actually, usually we want to show text THEN play sound or simultaneously?
    // User said: "появляется текст... и сключается звук... после него опять появляется текст"
    // So: Show initial text -> Play SFX -> Show post text.
    
    // We start showing initial lines
    showNextLine();
    
    // Wait for initial lines to be visible? Or just start SFX immediately?
    // User said: "появляется текст 'держи приятель' и включается звук"
    // So let's wait a tiny bit or just play.
    
    await audioManager.playSFX(scene.sfx);
    
    // After SFX is done:
    showPostSfx.value = true;
    // Continue animation for new lines
    showNextLine();
  } else {
    // Standard animation
    scheduleTimeout(showNextLine, 500);
  }
};

const showNextLine = () => {
  if (visibleCount.value < currentLines.value.length) {
    visibleCount.value++;
    // Dynamic delay?
    scheduleTimeout(showNextLine, 1000); 
  } else {
    // If we are waiting for SFX to finish, we don't set complete yet?
    // Actually handleTransition sets showPostSfx=true after SFX.
    // So if we have played all currentLines:
    
    // Check if we are in "pre-sfx" state (scene has sfx but showPostSfx is false)
    if (currentScene.value.sfx && !showPostSfx.value) {
       // Do nothing, wait for SFX promise in handleTransition to resolve
    } else {
       isComplete.value = true;
    }
  }
};

const nextStage = () => {
  if (currentScene.value.nextScene) {
    handleTransition(currentScene.value.nextScene);
  }
};

const handleOption = (option: DialogueOption) => {
  if (option.action) {
    handleAction(option.action, option.nextScene);
  } else if (option.nextScene) {
    handleTransition(option.nextScene);
  }
};

const handleAction = (action: string, nextScene?: string) => {
  if (action.startsWith('combat_attack:')) {
    combatTarget.value = action.slice('combat_attack:'.length);
    handleTransition('combat_player_penetration');
  } else if (action === 'take_shield') {
      const shieldItem = {
          id: 'shield',
          name: 'Щит',
          description: 'Крепкий щит стражника (+5 Макс ХП)',
          icon: '/Щит.jpg'
      };
      
      // Add to Equipment
      equipment.value.shield = shieldItem;
      
      // Show Modal
      currentItem.value = shieldItem;
      showItemModal.value = true;
      
      playerMaxHp.value += 5;
      playerHp.value += 5;
      handleTransition('guards_shield_taken');
  } else if (action === 'take_shield_katya') {
      const shieldItem = {
          id: 'shield',
          name: 'Щит',
          description: 'Крепкий щит стражника (+5 Макс ХП)',
          icon: '/Щит.jpg'
      };
      equipment.value.shield = shieldItem;
      currentItem.value = shieldItem;
      showItemModal.value = true;
      playerMaxHp.value += 5;
      playerHp.value += 5;
      handleTransition('katya_guards_shield_taken');
  } else if (action === 'take_letter') {
      const letterItem = {
          id: 'letter',
          name: 'Письмо',
          description: 'Тут явно что-то важное...',
          icon: '/письмо.jpg',
          tooltip: 'компромат'
      };
      addToInventory(letterItem); 
      // addToInventory opens modal. Transition to exit choices in background.
      handleTransition('brothel_exit_choices');
  } else if (action === 'katya_give_letter') {
      const letterIdx = inventory.value.findIndex(i => i?.id === 'letter');
      if (letterIdx !== -1) {
          inventory.value[letterIdx] = null;
      }
      handleTransition('katya_guards_letter_given');
  } else if (action === 'katya_leave_with_katya') {
      handleTransition('katya_house_leave');
  } else if (action === 'sex_scene') {
      audioManager.playSFX('/audio/стоны.mp3');
      // Wait 20s then transition
      scheduleTimeout(() => {
          handleTransition('brothel_after_sex');
      }, 20000);
  } else if (action === 'play_drink_sfx') {
      audioManager.playSFX('/audio/глоток эля.mp3');
      if (nextScene) {
          handleTransition(nextScene);
      }
  } else if (action === 'restart_game') {
      resetToInitialState();
  } else if (action === 'restart_scene') {
      clearAllTimeouts();
      if (!checkpointSnapshot.value) {
        resetToInitialState();
        return;
      }

      const snap = checkpointSnapshot.value;
      currentSceneStart.value = snap.sceneStartId;

      playerHp.value = snap.playerHp;
      playerMaxHp.value = snap.playerMaxHp;

      inventory.value = snap.inventory.length ? deepCopy(snap.inventory) : makeEmptyInventory();
      {
        const restoredEquipment = deepCopy(snap.equipment);
        equipment.value = {
          weapon: restoredEquipment.weapon ?? null,
          armor: restoredEquipment.armor ?? null,
          shield: restoredEquipment.shield ?? null,
          scroll: restoredEquipment.scroll ?? null
        };
      }

      showItemModal.value = false;
      currentItem.value = null;

      brothelFlags.value = deepCopy(snap.brothelFlags);
      cityFlags.value = deepCopy(snap.cityFlags);
      merchantFlags.value = deepCopy(snap.merchantFlags);
      zaychikFlags.value = deepCopy(snap.zaychikFlags);

      merchantCheckpointHp.value = snap.merchantCheckpointHp;
      merchantCheckpointInventory.value = deepCopy(snap.merchantCheckpointInventory);
      merchantCheckpointEquipment.value = deepCopy(snap.merchantCheckpointEquipment);

      bossOutcome.value = snap.bossOutcome;

      enemies.value = deepCopy(snap.enemies);
      combatLog.value = deepCopy(snap.combatLog);
      combatPrefix.value = snap.combatPrefix;
      combatTarget.value = snap.combatTarget;
      combatTurnOrder.value = deepCopy(snap.combatTurnOrder);
      combatTurnIndex.value = snap.combatTurnIndex;
      combatDeathSceneId.value = snap.combatDeathSceneId;
      combatVictorySceneId.value = snap.combatVictorySceneId;
      combatRightImage.value = snap.combatRightImage;

      preCombatMusic.value = snap.preCombatMusic;
      currentMusicPath.value = snap.currentMusicPath;
      audioManager.setMusic(snap.currentMusicPath).catch(e => console.warn('Music switch failed', e));

      handleTransition(currentSceneStart.value);
  } else if (action === 'take_scroll') {
      const scrollItem = {
          id: 'scroll',
          name: 'Свиток',
          description: 'Хоп мусарок, не шей мне срок. Что бы это значило?',
          icon: '/свиток.jpg'
      };
      equipment.value.scroll = scrollItem;
      currentItem.value = scrollItem;
      showItemModal.value = true;
      handleTransition('keeper_wife_post_scroll');
  } else if (action === 'zaychik_wrong_me') {
      zaychikFlags.value.triedMe = true;
      playerHp.value = Math.max(0, playerHp.value - 1);
      if (playerHp.value <= 0) {
        handleTransition('zaychik_death');
        return;
      }
      scenes['zaychik_wrong_feedback'].leftText = ['Зайчик плюет тебе в лицо и попадает в глаз -1хп'];
      handleTransition('zaychik_wrong_feedback');
  } else if (action === 'zaychik_wrong_sky') {
      zaychikFlags.value.triedSky = true;
      scenes['zaychik_wrong_feedback'].leftText = ['Нет!'];
      handleTransition('zaychik_wrong_feedback');
  } else if (action === 'zaychik_wrong_down') {
      zaychikFlags.value.triedDown = true;
      playerHp.value = Math.max(0, playerHp.value - 1);
      if (playerHp.value <= 0) {
        handleTransition('zaychik_death');
        return;
      }
      scenes['zaychik_wrong_feedback'].leftText = ['Зайчик пинает тебя ногой -1хп'];
      handleTransition('zaychik_wrong_feedback');
  } else if (action === 'zaychik_wrong_unknown') {
      zaychikFlags.value.triedUnknown = true;
      playerHp.value = Math.max(0, playerHp.value - 2);
      if (playerHp.value <= 0) {
        handleTransition('zaychik_death');
        return;
      }
      scenes['zaychik_wrong_feedback'].leftText = ['Зайчик кусает тебя за руку -2хп'];
      handleTransition('zaychik_wrong_feedback');
  } else if (action === 'take_armor') {
      const armorItem = {
          id: 'armor',
          name: 'Доспехи',
          description: 'Задницу прикрывает, уже хорошо.',
          icon: '/доспехи.jpg'
      };
      equipment.value.armor = armorItem;
      currentItem.value = armorItem;
      showItemModal.value = true;
      playerMaxHp.value += 15;
      playerHp.value += 15;
      handleTransition('zaychik_post_armor');
  } else if (action === 'artem_r1_wrong' || action === 'artem_r2_wrong' || action === 'artem_r3_wrong') {
      handleTransition('artem_club_offer');
  } else if (action === 'take_club') {
      const clubItem = {
          id: 'club',
          name: 'Дубинка',
          description: 'мда, похоже могло быть лучше...',
          icon: '/дубинка.png'
      };
      equipment.value.weapon = clubItem;
      currentItem.value = clubItem;
      showItemModal.value = true;
      handleTransition('artem_risk_intro');
  } else if (action === 'take_sword') {
      const swordItem = {
          id: 'sword',
          name: 'Меч',
          description: 'Пузорез',
          icon: '/меч.png'
      };
      equipment.value.weapon = swordItem;
      currentItem.value = swordItem;
      showItemModal.value = true;
      handleTransition('artem_risk_intro');
  } else if (action === 'artem_risk_wrong') {
      playerMaxHp.value = Math.max(1, playerMaxHp.value - 5);
      playerHp.value = Math.min(playerHp.value, playerMaxHp.value);
      handleTransition('artem_thrown_out');
  } else if (action === 'artem_wake_up') {
      playerMaxHp.value += 15;
      playerHp.value = Math.min(playerHp.value + 15, playerMaxHp.value);
      handleTransition('artem_woke_up');
  } else if (action === 'buy_potion') {
      // Remove Coin
      const coinIdx = inventory.value.findIndex(i => i?.id === 'coin');
      if (coinIdx !== -1) {
          inventory.value[coinIdx] = null;
      }
      
      // Add Potion
      addToInventory({
         id: 'potion',
         name: 'Зелье',
         description: 'Полностью восстанавливает здоровье',
         healAmount: 999,
         icon: '/зелье.jpg',
         tooltip: 'полное восстановление'
      });
      if (nextScene) {
          handleTransition(nextScene);
      }
  } else if (action === 'give_letter') {
      const letterIdx = inventory.value.findIndex(i => i?.id === 'letter');
      if (letterIdx !== -1) {
          inventory.value[letterIdx] = null;
      }
      handleTransition('guards_letter_success');
  } else if (action === 'merchant_take_potion') {
      addToInventory({
          id: 'potion',
          name: 'Зелье',
          description: 'Полностью восстанавливает здоровье',
          healAmount: 999,
          icon: '/зелье.jpg',
          tooltip: 'полное восстановление'
      });
      handleTransition('merchant_after_reward');
  } else if (action === 'restart_merchant') {
      if (merchantCheckpointInventory.value.length > 0) {
          inventory.value = JSON.parse(JSON.stringify(merchantCheckpointInventory.value));
      }
      const restoredEquipment = JSON.parse(JSON.stringify(merchantCheckpointEquipment.value));
      equipment.value = {
          weapon: null,
          armor: null,
          shield: null,
          scroll: null,
          ...restoredEquipment
      };
      playerMaxHp.value = 10 + (equipment.value.shield ? 5 : 0) + (equipment.value.armor ? 15 : 0);
      playerHp.value = Math.min(merchantCheckpointHp.value, playerMaxHp.value);
      handleTransition('merchant_lift_roll');
  }
};

// --- INIT ---
onMounted(() => {
  // Start prologue
  scheduleTimeout(showNextLine, 500);
});

// Helper to check visibility based on global index in currentLines
const isVisible = (index: number) => visibleCount.value > index;
</script>

<template>
  <div class="game-container" :style="{ backgroundImage: `url('${backgroundImage}')` }">
    <div class="background-overlay"></div>
    
    <!-- Dev Controls -->
    <div class="dev-controls" style="position:fixed; top:10px; right:10px; z-index:9999; display:flex; gap:5px;">
      <button @click="triggerDiceRoll('d4')">Roll D4</button>
      <button @click="triggerDiceRoll('d6')">Roll D6</button>
      <button @click="triggerDiceRoll('d20')">Roll D20</button>
      <button @click="showDebug = true">Debug Dice</button>
    </div>

    <!-- Debug Overlay -->
    <DiceDebug v-if="showDebug" @close="showDebug = false" />

    <!-- Dice Overlay -->
    <div class="dice-overlay" :class="{ visible: showDice }">
      <DiceRoller 
        ref="diceRollerRef" 
        :debug="false" 
        @roll-complete="onDiceRollComplete" 
      />
    </div>

    <!-- Item Modal -->
    <transition name="fade">
      <ItemModal 
        v-if="showItemModal && currentItem" 
        :item="currentItem" 
        @close="showItemModal = false" 
      />
    </transition>
    
    <div class="layout-wrapper">
      <!-- Character Panel (Left) -->
      <CharacterPanel 
        :hp="playerHp"
        :max-hp="playerMaxHp"
        :inventory="inventory"
        :equipment="equipment"
        class="char-panel-area"
        @use-item="handleUseItem"
      />

      <!-- Book (Center) -->
      <div class="book-container">
        <div class="book-spine"></div>
        
        <!-- Left Page -->
        <div class="page left-page">
        <div class="page-content">
          <!-- GENERIC SCENE RENDERER -->
          <transition name="fade">
            <div v-if="currentScene.speakerName" class="speaker-name">
              {{ currentScene.speakerName }}
            </div>
          </transition>

          <template v-for="(line, index) in currentLines" :key="'line-'+index">
             <transition name="fade-slide">
              <p 
                v-if="isVisible(index)" 
                class="prologue-line"
                :class="{ 
                  'keeper-line': currentSceneId !== 'prologue',
                  'highlight': line.includes('Белёв') || (currentSceneId === 'prologue' && line.includes('ты') && !line.includes('Его улицы'))
                }"
              >
                {{ line }}
              </p>
            </transition>
          </template>

          <transition name="fade">
            <!-- OPTIONS -->
            <div v-if="isComplete && availableOptions.length > 0" class="dialogue-options">
              <button 
                v-for="(opt, idx) in availableOptions" 
                :key="idx" 
                class="dialogue-btn"
                @click="handleOption(opt)"
              >
                {{ opt.text }}
              </button>
            </div>
            
            <!-- DICE ROLL BUTTON -->
            <div v-else-if="isComplete && showRollButton" class="actions" style="margin-top: 1rem; flex-direction: column; align-items: center; gap: 0.5rem;">
                <div v-if="currentScene.rollLabel" style="font-style: italic; color: #5a4a3a; margin-bottom: 0.5rem; font-weight: bold;">
                   {{ currentScene.rollLabel }}
                </div>
                <button class="action-btn" @click="triggerDiceRoll(currentScene.diceRoll!)">
                   {{ currentScene.rollButtonText || 'Бросить кубик' }}
                </button>
            </div>
            
            <!-- BUTTON NEXT -->
            <div v-else-if="isComplete && currentScene.buttonText && !showRollButton" class="actions" style="margin-top: 1rem;">
                <button class="action-btn" @click="nextStage">{{ currentScene.buttonText }}</button>
            </div>
          </transition>
        </div>
        <div class="page-number">{{ pageNumber }}</div>
      </div>

      <!-- Right Page -->
      <div class="page right-page">
        <div class="page-content center-content">
           <transition name="fade-slow">
              <div v-if="currentScene.rightText" class="right-text-container">
                <h1 class="death-text">{{ currentScene.rightText }}</h1>
              </div>
              <div v-else-if="currentScene.rightImage" class="image-wrapper">
                <img :src="currentScene.rightImage" alt="Illustration" class="book-illustration" />
              </div>
            </transition>
        </div>
        
        <!-- Enemy HP Bar (Moved above page number) -->
        <div v-if="shouldShowEnemyBars" class="enemies-container">
           <template v-if="shouldShowCossackMenInline">
             <div v-if="cossackEnemy" class="enemy-hp-wrapper">
               <div class="enemy-name">{{ cossackEnemy.name }}</div>
               <div class="enemy-hp-container" :class="{ 'shake': enemyDamaged }">
                 <div class="enemy-hp-fill" :style="{ width: `${(cossackEnemy.hp / cossackEnemy.maxHp) * 100}%` }"></div>
                 <div class="enemy-hp-text">{{ cossackEnemy.hp }} / {{ cossackEnemy.maxHp }}</div>
               </div>
             </div>
             <div class="enemy-hp-row">
               <div v-for="enemy in cossackMen" :key="enemy.name" class="enemy-hp-wrapper">
                 <div class="enemy-name">{{ enemy.name }}</div>
                 <div class="enemy-hp-container enemy-hp-container--compact" :class="{ 'shake': enemyDamaged }">
                   <div class="enemy-hp-fill" :style="{ width: `${(enemy.hp / enemy.maxHp) * 100}%` }"></div>
                   <div class="enemy-hp-text">{{ enemy.hp }} / {{ enemy.maxHp }}</div>
                 </div>
               </div>
             </div>
           </template>
           <template v-else>
             <div v-for="(enemy, idx) in activeEnemies" :key="idx" class="enemy-hp-wrapper">
               <div class="enemy-name">{{ enemy.name }}</div>
               <div class="enemy-hp-container" :class="{ 'shake': enemyDamaged }">
                  <div class="enemy-hp-fill" :style="{ width: `${(enemy.hp / enemy.maxHp) * 100}%` }"></div>
                  <div class="enemy-hp-text">{{ enemy.hp }} / {{ enemy.maxHp }}</div>
               </div>
             </div>
           </template>
        </div>

        <div class="page-number">{{ pageNumber + 1 }}</div>
      </div>
    </div>
    </div> <!-- Close layout-wrapper -->

  </div>
</template>

<style scoped>
.game-container {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background-color: #000;
  background-size: cover;
  background-position: center;
  display: flex;
  justify-content: center;
  align-items: center;
  font-family: var(--font-main);
  padding: 1rem;
}

.layout-wrapper {
  position: relative;
  z-index: 10;
  display: flex;
  width: 100%;
  max-width: 1400px; /* Increased for panel + book */
  height: 90vh;
  gap: 2rem;
  justify-content: center;
  align-items: center;
}

.char-panel-area {
  flex-shrink: 0;
  /* Ensure panel height matches book */
  height: 85vh; 
}

.background-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.7); /* Darken background */
  z-index: 1;
}

.dice-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0,0,0,0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 2000;
  pointer-events: none; /* Default hidden state interaction */
  opacity: 0;
  transition: opacity 0.5s ease-out; /* Slower fade out */
  visibility: hidden; /* Use visibility to fully hide when opacity is 0 */
}

.dice-overlay.visible {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

/* Re-enable pointer events for the dice if needed */
.dice-overlay > * {
  /* pointer-events: auto; Inherited from parent when visible */
  width: 100%;
  height: 100%;
}

/* Book Layout */
.book-container {
  position: relative;
  /* z-index: 10; removed as wrapper handles z-index */
  display: flex;
  flex: 1; /* Take remaining space */
  max-width: 1100px;
  height: 85vh;
  background: #1a1510;
  border-radius: 8px;
  box-shadow: 0 0 50px rgba(0,0,0,0.9);
  padding: 10px;
}

.page {
  flex: 1;
  background: #e3d5c0;
  background-image: 
    linear-gradient(to right, rgba(0,0,0,0.05) 0%, transparent 10%),
    linear-gradient(to left, rgba(0,0,0,0.05) 0%, transparent 10%);
  padding: 2.5rem 3rem;
  color: #2b2b2b;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 0 30px rgba(0,0,0,0.1);
}

.left-page {
  border-radius: 4px 0 0 4px;
  border-right: 1px solid #d0c0a0;
  background: linear-gradient(to right, #d9c8b0 0%, #e3d5c0 15%, #e3d5c0 100%);
}

.right-page {
  border-radius: 0 4px 4px 0;
  border-left: 1px solid #c0b090;
  background: linear-gradient(to left, #d9c8b0 0%, #e3d5c0 15%, #e3d5c0 100%);
}

.book-spine {
  position: absolute;
  left: 50%;
  top: 10px;
  bottom: 10px;
  width: 40px;
  margin-left: -20px;
  background: linear-gradient(to right, 
    rgba(0,0,0,0.2) 0%, 
    rgba(0,0,0,0) 40%, 
    rgba(0,0,0,0) 60%, 
    rgba(0,0,0,0.2) 100%
  );
  z-index: 20;
  pointer-events: none;
}

.page-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 0.2rem;
  font-size: 1.15rem;
  line-height: 1.3;
}

.center-content {
  /* Center images vertically if needed */
  justify-content: center;
}

.speaker-name {
  font-family: var(--font-title);
  font-size: 1.3rem;
  color: #8a2a2a;
  border-bottom: 2px solid #8a2a2a;
  display: inline-block;
  margin-bottom: 1rem;
  padding-bottom: 0.2rem;
  font-weight: bold;
}

.prologue-line, .keeper-line {
  margin: 0;
  font-weight: 500;
}

.keeper-line {
  font-size: 1.4rem;
  font-style: italic;
  color: #4a2a1a;
  margin-top: 1rem;
  margin-bottom: 1rem;
}

.dialogue-options {
  margin-top: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.dialogue-btn {
  background: none;
  border: none;
  text-align: left;
  font-family: var(--font-main);
  font-size: 1.1rem;
  color: #2b2b2b;
  cursor: pointer;
  padding: 8px 12px;
  transition: all 0.2s;
  border-radius: 4px;
}

.dialogue-btn:hover {
  color: #8a2a2a;
  background: rgba(138, 42, 42, 0.1);
}

.highlight {
  color: #8a2a2a;
  font-weight: bold;
}

.page-number {
  text-align: center;
  margin-top: 1rem;
  font-family: var(--font-title);
  color: #8a6d3b;
  font-size: 1.2rem;
}

.actions {
  margin-top: auto;
  display: flex;
  justify-content: center;
  padding-top: 2rem;
}

.action-btn {
  background: transparent;
  border: 2px solid #5a4a3a;
  color: #5a4a3a;
  padding: 0.8rem 2.5rem;
  font-size: 1.1rem;
  font-family: var(--font-main);
  text-transform: uppercase;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.3s;
}

.action-btn:hover {
  background: #5a4a3a;
  color: #e3d5c0;
}

.image-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 1rem;
  flex: 1;
  min-height: 0;
}

.book-illustration {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border: 4px double #8a6d3b;
  box-shadow: 2px 2px 10px rgba(0,0,0,0.2);
  filter: sepia(0.3) contrast(1.1); /* Old photo effect */
  transform: rotate(1deg); /* Slight imperfection */
}

/* Animations */
.fade-slide-enter-active {
  transition: all 1s ease;
}
.fade-slide-enter-from {
  opacity: 0;
  transform: translateY(5px);
}

.fade-enter-active {
  transition: opacity 1s ease;
}
.fade-enter-from {
  opacity: 0;
}

.fade-slow-enter-active {
  transition: opacity 2s ease;
}
.fade-slow-enter-from {
  opacity: 0;
}

@media (max-width: 900px) {
  .book-container {
    flex-direction: column;
    height: auto;
    max-height: 90vh;
    overflow-y: auto;
  }
  .left-page, .right-page {
    border-radius: 4px;
    border: none;
    min-height: 50vh;
  }
  .book-spine { display: none; }
  .page-number { display: none; }
}
/* Enemy HP Bar */
.enemies-container {
  width: 80%;
  margin: 0.5rem auto;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  flex-shrink: 0;
}

.enemy-hp-wrapper {
  width: 100%;
}

.enemy-hp-row {
  display: flex;
  gap: 0.5rem;
}

.enemy-hp-row .enemy-hp-wrapper {
  flex: 1;
  width: auto;
  min-width: 0;
}

.enemy-hp-container--compact {
  height: 18px;
}

.enemy-name {
  font-size: 0.9rem;
  color: #8a2a2a;
  font-weight: bold;
  margin-bottom: 2px;
  text-align: left;
  padding-left: 2px;
}

.enemy-hp-container {
  width: 100%;
  height: 20px;
  background: #2b2b2b;
  border: 1px solid #5a4a3a;
  border-radius: 4px;
  overflow: hidden;
  box-shadow: 0 0 5px rgba(0,0,0,0.5);
  position: relative; /* Ensure text is absolute relative to this */
}

.enemy-hp-fill {
  height: 100%;
  background: linear-gradient(90deg, #8a2a2a, #cc3333);
  transition: width 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

.enemy-hp-text {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: bold;
  color: #fff;
  text-shadow: 1px 1px 2px black;
  z-index: 1;
}

/* Shake Animation (Global or Shared) */
@keyframes shake {
  0% { transform: translate(1px, 1px) rotate(0deg); }
  10% { transform: translate(-1px, -2px) rotate(-1deg); }
  20% { transform: translate(-3px, 0px) rotate(1deg); }
  30% { transform: translate(3px, 2px) rotate(0deg); }
  40% { transform: translate(1px, -1px) rotate(1deg); }
  50% { transform: translate(-1px, 2px) rotate(-1deg); }
  60% { transform: translate(-3px, 1px) rotate(0deg); }
  70% { transform: translate(3px, 1px) rotate(-1deg); }
  80% { transform: translate(-1px, -1px) rotate(1deg); }
  90% { transform: translate(1px, 2px) rotate(0deg); }
  100% { transform: translate(1px, -2px) rotate(-1deg); }
}

.shake {
  animation: shake 0.5s;
  border-color: red !important;
  box-shadow: 0 0 10px red;
}
</style>
