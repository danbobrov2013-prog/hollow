import * as THREE from 'three';
import { AudioDirector } from './audio/audio';
import { MonsterAI } from './monster-ai/monster';
import { PlayerController } from './player/player';
import {
  loadProfile,
  readSharedProfile,
  recordNight,
  saveProfile,
  type HideSpot,
  type PlayerProfile,
} from './profile/profile';
import { HollowScene } from './scene/scene';
import { shareUrl, showEnding, showShareNotice, showStartScreen } from './ui/ui';

const NIGHT_SECONDS = 360;

export class HollowGame {
  private readonly world: HollowScene;
  private profile: PlayerProfile;
  private readonly importedProfile: boolean;
  private audio: AudioDirector | null = null;
  private player: PlayerController | null = null;
  private monster: MonsterAI | null = null;
  private running = false;
  private elapsed = 0;
  private stepTimer = 0;
  private lastDangerRun = 0;
  private previousDistance = Number.POSITIVE_INFINITY;
  private lastFrame = 0;
  private animationFrame = 0;

  constructor(canvas: HTMLCanvasElement) {
    const shared = readSharedProfile();
    this.importedProfile = shared !== null;
    this.profile = shared ?? loadProfile();
    if (shared) saveProfile(shared);
    this.world = new HollowScene(canvas);
    showStartScreen(() => void this.startNight(), this.profile, this.importedProfile);
  }

  private async startNight(): Promise<void> {
    const screen = document.querySelector<HTMLElement>('#screen')!;
    screen.classList.add('hidden');
    const hud = document.querySelector<HTMLElement>('#hud')!;
    hud.classList.remove('hidden');
    this.audio ??= new AudioDirector();
    this.player?.dispose();
    const night = this.profile.nightsPlayed + 1;
    this.monster = new MonsterAI(night, this.profile);
    this.world.setMonsterAt(this.monster.position);
    this.world.setDoppelganger(null);
    this.elapsed = 0;
    this.stepTimer = 0;
    this.previousDistance = Number.POSITIVE_INFINITY;
    this.lastDangerRun = 0;
    this.player = new PlayerController(this.world, {
      onFlashlightToggle: () => {
        this.profile.flashlightToggles += 1;
        saveProfile(this.profile);
      },
      onHide: (spot: HideSpot) => {
        if (spot !== 'none') {
          this.profile.hides[spot] += 1;
          saveProfile(this.profile);
          this.setHint('Ты затаил дыхание.');
        } else {
          this.setHint('Ты вышел из укрытия.');
        }
        document.querySelector('#hide-status')!.textContent = spot === 'none' ? '' : `В укрытии: ${spot === 'bed' ? 'под кроватью' : 'в шкафу'}`;
      },
    });
    await this.player.enableGyroscope();
    await this.audio.resume();
    this.audio.setBreathing(this.monster.position, 0.05);
    if (night >= 2) {
      try {
        await this.audio.playVoiceLure();
      } catch (error) {
        this.setHint(error instanceof Error ? `Шёпот не воспроизведён: ${error.message}` : 'Шёпот не воспроизведён.');
      }
    }
    const mic = document.querySelector<HTMLButtonElement>('#mic')!;
    mic.textContent = 'Записать шёпот';
    this.running = true;
    this.lastFrame = performance.now();
    this.animationFrame = requestAnimationFrame(this.frame);
  }

  private readonly frame = (timestamp: number): void => {
    if (!this.running || !this.player || !this.monster || !this.audio) return;
    const delta = Math.min((timestamp - this.lastFrame) / 1000, 0.05);
    this.lastFrame = timestamp;
    this.elapsed += delta;
    const movement = this.player.update(delta);
    this.profile.stillSeconds += movement.moving ? 0 : delta;

    this.stepTimer -= delta;
    if (movement.moving && this.stepTimer <= 0) {
      this.audio.playStep(this.player.position);
      this.stepTimer = this.player.hidden === 'none' ? 0.47 : 0.9;
    }

    const update = this.monster.update(delta, this.player.position, this.player.hidden);
    this.world.setMonsterAt(update.position, !update.doppelganger);
    if (update.doppelganger) {
      this.world.setDoppelganger(new THREE.Vector3(0, 0, -9.5));
      if (!this.world.doppelganger.visible) this.setHint('В коридоре кто-то стоит. Он похож на тебя.');
    } else {
      this.world.setDoppelganger(null);
    }
    if (update.echoSteps && movement.moving && Math.floor(this.elapsed * 2) % 4 === 0) {
      this.audio.playStep(update.position, true);
    }
    if (update.distance < 7 && update.distance < this.previousDistance && this.elapsed - this.lastDangerRun > 6 && movement.moving) {
      this.profile.dangerRuns[movement.direction] += 1;
      this.lastDangerRun = this.elapsed;
      saveProfile(this.profile);
    }
    this.previousDistance = update.distance;
    this.audio.setBreathing(update.position, Math.max(0, 1 - update.distance / 9));
    this.audio.updateListener(this.world.camera);

    if (update.attack) {
      this.finish('death');
      return;
    }
    if (update.distance < 5 && update.distance > 1.2 && !this.player.hidden) this.setHint('Шаги приближаются.');
    this.updateHud();
    this.world.render(this.elapsed);

    if (this.elapsed >= NIGHT_SECONDS) {
      this.finish('dawn');
      return;
    }
    this.animationFrame = requestAnimationFrame(this.frame);
  };

  private updateHud(): void {
    const remaining = Math.max(0, NIGHT_SECONDS - this.elapsed);
    const minutes = Math.floor(remaining / 60).toString().padStart(2, '0');
    const seconds = Math.floor(remaining % 60).toString().padStart(2, '0');
    document.querySelector('#clock')!.textContent = `${minutes}:${seconds}`;
    document.querySelector('#night-label')!.textContent = `НОЧЬ ${this.profile.nightsPlayed + 1}`;
  }

  private setHint(message: string): void {
    const hint = document.querySelector<HTMLElement>('#hint')!;
    if (hint.textContent === message) return;
    hint.textContent = message;
    window.setTimeout(() => {
      const hint = document.querySelector('#hint');
      if (hint?.textContent === message) hint.textContent = '';
    }, 1900);
  }

  private finish(outcome: 'dawn' | 'death'): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.audio?.stopVoiceLure();
    this.player?.dispose();
    this.player = null;
    if (outcome === 'dawn') recordNight(this.profile, this.elapsed);
    else this.profile.totalSeconds += this.elapsed;
    saveProfile(this.profile);
    document.querySelector('#hud')!.classList.add('hidden');
    showEnding(outcome, this.profile, this.elapsed, {
      next: () => void this.startNight(),
      restart: () => showStartScreen(() => void this.startNight(), this.profile, false),
      share: () => void this.share(),
    });
  }

  private async share(): Promise<void> {
    const url = shareUrl(this.profile);
    try {
      if (navigator.share) await navigator.share({ title: 'Hollow', text: 'Попробуй пережить ночь с моими привычками.', url });
      else {
        await navigator.clipboard.writeText(url);
        showShareNotice('Ссылка скопирована.');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      showShareNotice(`Не удалось поделиться: ${error instanceof Error ? error.message : 'ошибка'}`);
    }
  }

  async toggleRecording(): Promise<void> {
    if (!this.audio) return;
    const button = document.querySelector<HTMLButtonElement>('#mic')!;
    try {
      const recording = await this.audio.toggleVoiceRecording();
      button.textContent = recording ? 'Остановить запись' : 'Записать шёпот';
      if (!recording) this.setHint('Запись останется только в этой вкладке.');
    } catch (error) {
      this.setHint(error instanceof Error ? error.message : 'Не удалось записать звук.');
    }
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrame);
    this.player?.dispose();
    this.audio?.dispose();
    this.world.dispose();
  }
}
