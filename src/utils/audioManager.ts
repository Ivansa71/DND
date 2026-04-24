import { loadSettings } from './settings';

class AudioManager {
  private music: HTMLAudioElement;
  private sfx: HTMLAudioElement | null = null;
  private currentTrackPath: string;

  constructor() {
    this.currentTrackPath = '/audio/tavern_music.mp3';
    this.music = new Audio(this.currentTrackPath);
    this.music.loop = true;
    this.music.volume = 0.25;
  }

  /**
   * Attempts to play music.
   * Returns a promise that resolves if successful, or rejects if blocked/error.
   */
  async playMusic(): Promise<void> {
    try {
      await this.music.play();
    } catch (error) {
      console.warn('Audio playback failed (autoplay blocked or file missing):', error);
      throw error;
    }
  }

  async setMusic(path: string): Promise<void> {
    // Avoid reloading if same track
    if (this.currentTrackPath === path) return;

    this.music.pause();
    this.music.src = path;
    this.currentTrackPath = path;
    this.music.load();
    return this.playMusic();
  }

  pauseMusic(): void {
    this.music.pause();
  }

  /**
   * Plays a simple sound effect without stopping music
   */
  playSimpleSfx(path: string): void {
    const sfx = new Audio(path);
    sfx.volume = 0.5;
    sfx.play().catch(e => console.warn('Simple SFX failed', e));
  }

  /**
   * Plays a sound effect, pausing music during playback and resuming after.
   */
  async playSFX(path: string): Promise<void> {
    // Pause music
    this.music.pause();

    return new Promise((resolve) => {
      // Use existing audio object or create new one
      const sfx = new Audio(path);
      sfx.volume = 0.6;
      
      sfx.onended = () => {
        // Resume music when SFX finishes
        this.playMusic().catch(() => {});
        resolve();
      };
      
      sfx.onerror = () => {
        console.warn(`SFX missing or error: ${path}`);
        // Resume music anyway
        this.playMusic().catch(() => {});
        resolve();
      };

      sfx.play().catch(e => {
        console.warn("SFX play blocked", e);
        this.playMusic().catch(() => {});
        resolve();
      });
    });
  }
  
  toggleMusic(enable: boolean): Promise<void> {
    if (enable) {
      return this.playMusic();
    } else {
      this.pauseMusic();
      return Promise.resolve();
    }
  }
}

export const audioManager = new AudioManager();
