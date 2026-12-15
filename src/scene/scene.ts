import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time;
    varying vec2 vUv;
    float noise(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453);
    }
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float grain = (noise(vUv * vec2(1100.0, 700.0)) - 0.5) * 0.095;
      float vignette = smoothstep(0.82, 0.18, length((vUv - 0.5) * vec2(1.0, 1.35)));
      gl_FragColor = vec4(color.rgb * (0.72 + vignette * 0.28) + grain, color.a);
    }
  `,
};

function material(color: number, roughness = 1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
}

export class HollowScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 1, 0.1, 60);
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer;
  readonly torch: THREE.SpotLight;
  readonly monster: THREE.Group;
  readonly doppelganger: THREE.Group;
  private readonly grainPass: ShaderPass;
  private readonly resizeObserver: ResizeObserver;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene.background = new THREE.Color(0x07080b);
    this.scene.fog = new THREE.FogExp2(0x07080b, 0.048);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.8;
    this.camera.position.set(0, 1.62, 2.5);
    this.scene.add(this.camera);
    this.buildRoom();

    this.torch = new THREE.SpotLight(0xffe6bd, 72, 15, Math.PI / 7, 0.55, 1.6);
    this.torch.position.set(0, 0, 0);
    this.torch.target.position.set(0, 0, -1);
    this.camera.add(this.torch, this.torch.target);
    this.torch.castShadow = false;

    this.monster = this.createMonster();
    this.scene.add(this.monster);
    this.monster.visible = false;
    this.doppelganger = this.createPlayerCopy();
    this.scene.add(this.doppelganger);
    this.doppelganger.visible = false;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.grainPass = new ShaderPass(GrainShader);
    this.composer.addPass(this.grainPass);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  private buildRoom(): void {
    const floor = material(0x302a27);
    const wall = material(0x292a2b);
    const trim = material(0x171719);
    const bed = material(0x39322f);
    const mattress = material(0x5b5750);

    const box = (size: [number, number, number], position: [number, number, number], mat: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
      mesh.position.set(...position);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.scene.add(mesh);
      return mesh;
    };

    box([8, 0.25, 12], [0, -0.15, -1], floor);
    box([0.18, 3.2, 12], [-4, 1.5, -1], wall);
    box([0.18, 3.2, 12], [4, 1.5, -1], wall);
    box([8, 3.2, 0.18], [0, 1.5, 5], wall);
    box([2.5, 3.2, 0.18], [-2.75, 1.5, -7], wall);
    box([2.5, 3.2, 0.18], [2.75, 1.5, -7], wall);
    box([8, 0.2, 12], [0, 3.15, -1], trim);

    box([3.1, 0.2, 18], [0, -0.16, -16], floor);
    box([0.18, 3.1, 18], [-1.65, 1.45, -16], wall);
    box([0.18, 3.1, 18], [1.65, 1.45, -16], wall);
    box([3.1, 0.2, 18], [0, 3.05, -16], trim);
    box([0.2, 3, 11], [-4, 1.4, -15], wall);
    box([0.2, 3, 11], [4, 1.4, -15], wall);

    // Bed and wardrobe are deliberately large, readable silhouettes in the flashlight beam.
    box([2.5, 0.55, 3.2], [1.75, 0.45, 0.8], bed);
    box([2.35, 0.22, 3.05], [1.75, 0.83, 0.8], mattress);
    box([2.5, 1.3, 0.18], [1.75, 1.1, 2.35], bed);
    box([1.25, 2.8, 1.3], [-2.85, 1.35, -3.8], trim);
    box([1.08, 2.55, 0.06], [-2.85, 1.35, -3.1], wall);
    box([0.04, 2.45, 0.06], [-2.85, 1.35, -3.055], trim);

    // A few broken floorboards keep the room legible without adding extra light sources.
    for (let i = 0; i < 7; i += 1) {
      const plank = box([0.08, 0.025, 1.8], [-3.35 + i * 0.75, 0.015, -1.5 + (i % 3) * 1.8], trim);
      plank.rotation.y = (i % 2 ? 1 : -1) * 0.035;
    }
  }

  private createMonster(): THREE.Group {
    const group = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x080809, roughness: 1, flatShading: true });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 5), dark);
    body.position.y = 1.05;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), dark);
    head.position.y = 2.1;
    group.add(body, head);
    const eyes = material(0x5b211d);
    for (const x of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), eyes);
      eye.position.set(x, 2.14, -0.29);
      group.add(eye);
    }
    return group;
  }

  private createPlayerCopy(): THREE.Group {
    const group = new THREE.Group();
    const clothes = material(0x171719);
    const skin = material(0x393431);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.05, 0.3), clothes);
    torso.position.y = 1.05;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), skin);
    head.position.y = 1.78;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.74, 0.28), clothes);
    legs.position.y = 0.3;
    group.add(torso, head, legs);
    return group;
  }

  setMonsterAt(position: THREE.Vector3 | null, visible = true): void {
    this.monster.visible = Boolean(position && visible);
    if (position) this.monster.position.copy(position);
  }

  setDoppelganger(position: THREE.Vector3 | null): void {
    this.doppelganger.visible = Boolean(position);
    if (position) this.doppelganger.position.copy(position);
  }

  render(elapsed: number): void {
    this.grainPass.uniforms.time.value = elapsed;
    this.composer.render();
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
