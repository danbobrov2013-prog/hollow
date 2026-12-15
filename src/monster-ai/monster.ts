import * as THREE from 'three';
import type { HideSpot, PlayerProfile } from '../profile/profile';

export type MonsterStage = 'studying' | 'imitating' | 'replacing';

export interface MonsterUpdate {
  position: THREE.Vector3;
  distance: number;
  attack: boolean;
  echoSteps: boolean;
  doppelganger: boolean;
}

const HIDE_POSITIONS: Record<Exclude<HideSpot, 'none'>, THREE.Vector3> = {
  wardrobe: new THREE.Vector3(-2.2, 0, -3.4),
  bed: new THREE.Vector3(1.75, 0, -0.5),
};

export class MonsterAI {
  readonly position = new THREE.Vector3(0, 0, -19);
  readonly stage: MonsterStage;
  private readonly profile: PlayerProfile;
  private elapsed = 0;
  private routeTimer = 4;
  private target = new THREE.Vector3(0, 0, -12);
  private readonly favorite: Exclude<HideSpot, 'none'>;

  constructor(night: number, profile: PlayerProfile) {
    this.profile = profile;
    this.stage = night <= 1 ? 'studying' : night === 2 ? 'imitating' : 'replacing';
    this.favorite = profile.hides.wardrobe >= profile.hides.bed ? 'wardrobe' : 'bed';
  }

  update(delta: number, player: THREE.Vector3, hidden: HideSpot): MonsterUpdate {
    this.elapsed += delta;
    this.routeTimer -= delta;
    if (this.routeTimer <= 0) this.chooseRoute(player);

    const speed = this.stage === 'studying' ? 0.42 : this.stage === 'imitating' ? 0.58 : 0.68;
    const toTarget = this.target.clone().sub(this.position);
    if (toTarget.length() > 0.3) this.position.addScaledVector(toTarget.normalize(), speed * delta);
    this.position.y = 0;

    const distance = this.position.distanceTo(new THREE.Vector3(player.x, 0, player.z));
    const inHidingRange = hidden !== 'none' && this.position.distanceTo(HIDE_POSITIONS[hidden]) < 1.15;
    const attack = distance < 1.2 && hidden === 'none';
    const echoSteps = this.stage !== 'studying' && this.elapsed > 38 && Math.floor(this.elapsed / 16) !== Math.floor((this.elapsed - delta) / 16);
    const doppelganger = this.stage === 'replacing' && this.elapsed % 92 > 70 && this.elapsed % 92 < 82;
    if (inHidingRange) this.routeTimer = Math.min(this.routeTimer, 2.2);

    return { position: this.position, distance, attack, echoSteps, doppelganger };
  }

  private chooseRoute(player: THREE.Vector3): void {
    const favoritePos = HIDE_POSITIONS[this.favorite];
    const hasHideHabit = this.profile.hides.wardrobe + this.profile.hides.bed > 0;
    const towardPlayer = new THREE.Vector3(player.x, 0, player.z);
    if (this.stage === 'studying' && this.elapsed < 75) {
      this.target.set(Math.sin(this.elapsed * 0.24) * 0.8, 0, -13 - Math.cos(this.elapsed * 0.24) * 2);
    } else if (hasHideHabit && Math.random() < 0.72) {
      this.target.copy(favoritePos);
      this.target.x += (Math.random() - 0.5) * 1.1;
    } else {
      this.target.copy(towardPlayer);
      if (this.stage === 'replacing' && this.elapsed % 92 > 65) this.target.set(0, 0, -9);
    }
    this.routeTimer = 7 + Math.random() * 5;
  }
}
