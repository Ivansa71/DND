export interface GameSettings {
  musicEnabled: boolean;
}

const STORAGE_KEY = 'dndgame:settings:v2';

const defaultSettings: GameSettings = {
  musicEnabled: true,
};

export function loadSettings(): GameSettings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return { ...defaultSettings, ...JSON.parse(saved) };
    }
  } catch (e) {
    console.warn('Failed to load settings', e);
  }
  return { ...defaultSettings };
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('Failed to save settings', e);
  }
}
