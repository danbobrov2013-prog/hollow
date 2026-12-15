import * as THREE from 'three';

export class AudioDirector {
  private readonly context = new AudioContext();
  private readonly master = this.context.createGain();
  private readonly breathOscillator = this.context.createOscillator();
  private readonly breathGain = this.context.createGain();
  private readonly breathPanner = this.createPanner();
  private voiceRecorder: MediaRecorder | null = null;
  private voiceChunks: BlobPart[] = [];
  private voiceUrl: string | null = null;
  private voiceElement: HTMLAudioElement | null = null;
  private voiceSource: MediaElementAudioSourceNode | null = null;
  private voicePanner: PannerNode | null = null;
  private recording = false;

  constructor() {
    this.master.gain.value = 0.7;
    this.master.connect(this.context.destination);
    this.breathOscillator.type = 'sine';
    this.breathOscillator.frequency.value = 68;
    this.breathGain.gain.value = 0.025;
    this.breathOscillator.connect(this.breathGain);
    this.breathGain.connect(this.breathPanner);
    this.breathPanner.connect(this.master);
    this.breathOscillator.start();
  }

  private createPanner(): PannerNode {
    const panner = this.context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1;
    panner.maxDistance = 24;
    panner.rolloffFactor = 1.2;
    return panner;
  }

  async resume(): Promise<void> {
    if (this.context.state === 'suspended') await this.context.resume();
  }

  updateListener(camera: THREE.Camera): void {
    const position = camera.getWorldPosition(new THREE.Vector3());
    const direction = camera.getWorldDirection(new THREE.Vector3());
    const up = camera.up;
    const listener = this.context.listener;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(position.x, this.context.currentTime);
      listener.positionY.setValueAtTime(position.y, this.context.currentTime);
      listener.positionZ.setValueAtTime(position.z, this.context.currentTime);
      listener.forwardX.setValueAtTime(direction.x, this.context.currentTime);
      listener.forwardY.setValueAtTime(direction.y, this.context.currentTime);
      listener.forwardZ.setValueAtTime(direction.z, this.context.currentTime);
      listener.upX.setValueAtTime(up.x, this.context.currentTime);
      listener.upY.setValueAtTime(up.y, this.context.currentTime);
      listener.upZ.setValueAtTime(up.z, this.context.currentTime);
    }
  }

  private place(panner: PannerNode, position: THREE.Vector3): void {
    panner.positionX.setValueAtTime(position.x, this.context.currentTime);
    panner.positionY.setValueAtTime(position.y, this.context.currentTime);
    panner.positionZ.setValueAtTime(position.z, this.context.currentTime);
  }

  playStep(position: THREE.Vector3, muted = false): void {
    if (this.context.state !== 'running') return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const panner = this.createPanner();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(muted ? 105 : 72, this.context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(32, this.context.currentTime + 0.12);
    gain.gain.setValueAtTime(muted ? 0.025 : 0.11, this.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.context.currentTime + 0.17);
    this.place(panner, position);
    oscillator.connect(gain).connect(panner).connect(this.master);
    oscillator.start();
    oscillator.stop(this.context.currentTime + 0.18);
  }

  setBreathing(position: THREE.Vector3, intensity: number): void {
    this.place(this.breathPanner, position);
    this.breathGain.gain.setTargetAtTime(0.018 + intensity * 0.045, this.context.currentTime, 0.5);
  }

  async toggleVoiceRecording(): Promise<boolean> {
    if (this.recording && this.voiceRecorder) {
      this.voiceRecorder.stop();
      this.recording = false;
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('Запись голоса не поддерживается этим браузером.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.voiceChunks = [];
    this.voiceRecorder = new MediaRecorder(stream);
    this.voiceRecorder.ondataavailable = (event) => {
      if (event.data.size) this.voiceChunks.push(event.data);
    };
    this.voiceRecorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (!this.voiceChunks.length) return;
      if (this.voiceUrl) URL.revokeObjectURL(this.voiceUrl);
      this.voiceUrl = URL.createObjectURL(new Blob(this.voiceChunks, { type: this.voiceRecorder?.mimeType }));
      this.prepareVoice();
    };
    this.voiceRecorder.start();
    this.recording = true;
    return true;
  }

  private prepareVoice(): void {
    if (!this.voiceUrl) return;
    this.voiceElement?.pause();
    this.voiceElement = new Audio(this.voiceUrl);
    this.voiceElement.loop = true;
    this.voiceSource = this.context.createMediaElementSource(this.voiceElement);
    this.voicePanner = this.createPanner();
    this.voiceSource.connect(this.voicePanner).connect(this.master);
  }

  async playVoiceLure(): Promise<void> {
    if (!this.voiceElement || !this.voicePanner) return;
    this.place(this.voicePanner, new THREE.Vector3(-0.2, 1.4, -12));
    await this.voiceElement.play();
  }

  stopVoiceLure(): void {
    this.voiceElement?.pause();
  }

  dispose(): void {
    this.stopVoiceLure();
    if (this.voiceRecorder?.state === 'recording') this.voiceRecorder.stop();
    this.breathOscillator.stop();
    if (this.voiceUrl) URL.revokeObjectURL(this.voiceUrl);
    void this.context.close();
  }
}
