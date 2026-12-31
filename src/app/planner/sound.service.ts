import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import type { Howl } from 'howler';
import { PlannerStore } from './planner.store';

export type Sound = 'pick' | 'drop' | 'add' | 'done' | 'remove' | 'alert' | 'fly' | 'paper';
export type Mood = 'winter' | 'spring' | 'summer' | 'autumn' | 'night' | 'rain';

const FADE_MS = 1800;
/** Several toys can land at once. */
const APART_MS = 50;

/** Small noises for what happens, and the sounds of the season underneath. */
@Injectable({ providedIn: 'root' })
export class SoundService {
  private readonly store = inject(PlannerStore);
  private readonly loaded = new Map<string, Promise<Howl | null>>();
  private last = 0;
  private playing: { mood: Mood; sound: Howl } | null = null;

  /** What the scene should sound like. */
  readonly mood = signal<Mood>('winter');
  private readonly away = signal(document.hidden);

  constructor() {
    const onHide = () => this.away.set(document.hidden);
    document.addEventListener('visibilitychange', onHide);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onHide));
    effect(() => void this.surround(this.mood(), this.away() ? 0 : this.store.background()));
  }

  async play(name: Sound, volume = 0.6): Promise<void> {
    if (!this.store.sounds() || performance.now() - this.last < APART_MS) return;
    this.last = performance.now();
    const sound = await this.load(name, false);
    sound?.volume(volume);
    sound?.play();
  }

  private async surround(mood: Mood, volume: number): Promise<void> {
    if (volume && this.playing?.mood === mood) {
      this.playing.sound.fade(this.playing.sound.volume(), volume, FADE_MS / 3);
      return;
    }
    const old = this.playing?.sound;
    this.playing = null;
    if (old) {
      old.off('fade');
      old.once('fade', () => old.stop());
      old.fade(old.volume(), 0, FADE_MS);
    }
    if (!volume) return;
    const sound = await this.load(mood, true);
    // Things may have changed again while it loaded.
    if (!sound || this.mood() !== mood || this.away() || !this.store.background()) return;
    this.playing = { mood, sound };
    sound.off('fade');
    if (!sound.playing()) sound.play();
    sound.fade(0, this.store.background(), FADE_MS);
  }

  private load(name: string, loop: boolean): Promise<Howl | null> {
    let sound = this.loaded.get(name);
    if (!sound) {
      const kinds = loop ? ['webm', 'mp3'] : ['mp3'];
      sound = import('howler')
        .then(({ Howl }) => new Howl({ src: kinds.map((kind) => `sounds/${name}.${kind}`), loop }))
        // The planner is just as good in silence.
        .catch(() => null);
      this.loaded.set(name, sound);
    }
    return sound;
  }
}
