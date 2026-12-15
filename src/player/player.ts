import * as THREE from 'three';
import type { HideSpot, RunDirection } from '../profile/profile';
import type { HollowScene } from '../scene/scene';

export interface PlayerEvents {
  onFlashlightToggle: (enabled: boolean) => void;
  onHide: (spot: HideSpot) => void;
}

export class PlayerController {
  readonly position = new THREE.Vector3(0, 1.62, 2.5);
  hidden: HideSpot = 'none';
  flashlightOn = true;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly torch: THREE.SpotLight;
  private readonly events: PlayerEvents;
  private readonly joystick: HTMLElement;
  private readonly lookPad: HTMLElement;
  private readonly torchButton: HTMLButtonElement;
  private readonly hideButtons: HTMLButtonElement[];
  private readonly runButton: HTMLButtonElement;
  private readonly inputEvents = new AbortController();
  private input = new THREE.Vector2();
  private yaw = 0;
  private pitch = 0;
  private lastDirection: RunDirection = 'unknown';
  private lookPointer: number | null = null;
  private previousLookX = 0;
  private gyroBaseline: number | null = null;
  private gyroEnabled = false;
  private sprinting = false;
  private readonly keys = new Set<string>();

  constructor(
    world: HollowScene,
    events: PlayerEvents,
  ) {
    this.camera = world.camera;
    this.torch = world.torch;
    this.events = events;
    this.joystick = document.querySelector('#joystick')!;
    this.lookPad = document.querySelector('#look-pad')!;
    this.torchButton = document.querySelector('#torch')!;
    this.hideButtons = [
      document.querySelector('#hide-wardrobe')!,
      document.querySelector('#hide-bed')!,
    ];
    this.runButton = document.querySelector('#run')!;
    this.torchButton.classList.toggle('active', this.flashlightOn);
    this.bindInput();
    this.syncCamera();
  }

  private bindInput(): void {
    const { signal } = this.inputEvents;
    let joystickPointer: number | null = null;
    this.joystick.addEventListener('pointerdown', (event) => {
      joystickPointer = event.pointerId;
      this.joystick.setPointerCapture(event.pointerId);
      this.updateJoystick(event);
    }, { signal });
    this.joystick.addEventListener('pointermove', (event) => {
      if (event.pointerId === joystickPointer) this.updateJoystick(event);
    }, { signal });
    const releaseStick = (event: PointerEvent) => {
      if (event.pointerId === joystickPointer) {
        joystickPointer = null;
        this.input.set(0, 0);
        this.joystick.querySelector('span')!.setAttribute('style', '');
      }
    };
    this.joystick.addEventListener('pointerup', releaseStick, { signal });
    this.joystick.addEventListener('pointercancel', releaseStick, { signal });

    this.lookPad.addEventListener('pointerdown', (event) => {
      this.lookPointer = event.pointerId;
      this.previousLookX = event.clientX;
      this.lookPad.setPointerCapture(event.pointerId);
    }, { signal });
    this.lookPad.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.lookPointer || this.gyroEnabled) return;
      const deltaX = event.clientX - this.previousLookX;
      this.previousLookX = event.clientX;
      this.yaw -= deltaX * 0.006;
    }, { signal });
    const releaseLook = (event: PointerEvent) => {
      if (event.pointerId === this.lookPointer) this.lookPointer = null;
    };
    this.lookPad.addEventListener('pointerup', releaseLook, { signal });
    this.lookPad.addEventListener('pointercancel', releaseLook, { signal });

    window.addEventListener('keydown', (event) => {
      this.keys.add(event.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    }, { signal });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), { signal });
    this.torchButton.addEventListener('click', () => this.toggleFlashlight(), { signal });
    this.runButton.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.sprinting = true;
      this.runButton.classList.add('active');
      this.runButton.setPointerCapture(event.pointerId);
    }, { signal });
    const stopRunning = () => {
      this.sprinting = false;
      this.runButton.classList.remove('active');
    };
    this.runButton.addEventListener('pointerup', stopRunning, { signal });
    this.runButton.addEventListener('pointercancel', stopRunning, { signal });
    this.hideButtons[0].addEventListener('click', () => this.toggleHide('wardrobe'), { signal });
    this.hideButtons[1].addEventListener('click', () => this.toggleHide('bed'), { signal });
  }

  private updateJoystick(event: PointerEvent): void {
    const bounds = this.joystick.getBoundingClientRect();
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    const radius = bounds.width * 0.37;
    const distance = Math.min(radius, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    this.input.set(Math.cos(angle) * distance / radius, -Math.sin(angle) * distance / radius);
    const knob = this.joystick.querySelector('span') as HTMLElement;
    knob.style.transform = `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px)`;
  }

  async enableGyroscope(): Promise<boolean> {
    const orientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (!('DeviceOrientationEvent' in window)) return false;
    try {
      if (orientation.requestPermission && await orientation.requestPermission() !== 'granted') return false;
      window.addEventListener('deviceorientation', this.onOrientation);
      this.gyroEnabled = true;
      return true;
    } catch {
      return false;
    }
  }

  private readonly onOrientation = (event: DeviceOrientationEvent): void => {
    if (event.gamma === null) return;
    this.gyroBaseline ??= event.gamma;
    this.yaw = -(event.gamma - this.gyroBaseline) * 0.018;
  };

  private toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    this.torch.visible = this.flashlightOn;
    this.torchButton.classList.toggle('active', this.flashlightOn);
    this.events.onFlashlightToggle(this.flashlightOn);
  }

  private toggleHide(spot: Exclude<HideSpot, 'none'>): void {
    if (this.hidden === spot) {
      this.hidden = 'none';
      this.events.onHide('none');
      return;
    }
    const target = spot === 'wardrobe' ? new THREE.Vector3(-2.85, 1.62, -2.25) : new THREE.Vector3(1.75, 0.7, 0.7);
    const distance = this.position.distanceTo(target);
    if (distance > 2.8) return;
    this.hidden = spot;
    this.position.copy(target);
    if (spot === 'bed') this.position.y = 0.7;
    this.events.onHide(spot);
    this.syncCamera();
  }

  update(delta: number): { moving: boolean; direction: RunDirection } {
    const keyboardX = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
    const keyboardY = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
    const moveX = this.input.x || keyboardX;
    const moveY = this.input.y || keyboardY;
    const length = Math.hypot(moveX, moveY);
    const moving = length > 0.12 && this.hidden === 'none';

    if (moving) {
      const forwardX = Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = Math.sin(this.yaw);
      const speed = this.sprinting || this.keys.has('ShiftLeft') ? 4.1 : 2.15;
      const scale = Math.min(1, length) * speed * delta;
      this.position.x += (rightX * moveX / length + forwardX * moveY / length) * scale;
      this.position.z += (rightZ * moveX / length + forwardZ * moveY / length) * scale;
      this.position.x = this.position.z < -7 ? THREE.MathUtils.clamp(this.position.x, -1.35, 1.35) : THREE.MathUtils.clamp(this.position.x, -3.7, 3.7);
      this.position.z = THREE.MathUtils.clamp(this.position.z, -23, 4.5);
      this.lastDirection = this.position.z < -7 ? 'hallway' : this.position.x < -0.5 ? 'wardrobe' : 'bedroom';
    }
    this.syncCamera();
    return { moving, direction: this.lastDirection };
  }

  private syncCamera(): void {
    this.camera.position.copy(this.position);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  setLook(yaw: number): void {
    this.yaw = yaw;
    this.syncCamera();
  }

  dispose(): void {
    this.inputEvents.abort();
    window.removeEventListener('deviceorientation', this.onOrientation);
  }
}
