import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Blurs the top and bottom of the picture, as in photographs of miniatures. */
const TiltShift = {
  uniforms: {
    tDiffuse: { value: null },
    /** One pixel, along the direction of this pass. */
    pixel: { value: new THREE.Vector2() },
    focus: { value: 0.5 },
    sharp: { value: 0.3 },
    reach: { value: 6 },
  },
  vertexShader: `varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 pixel;
    uniform float focus; uniform float sharp; uniform float reach; varying vec2 vUv;
    void main() {
      float blur = reach * smoothstep(sharp, 0.72, abs(vUv.y - focus));
      vec4 sum = texture2D(tDiffuse, vUv) * 0.2;
      for (int i = 1; i < 5; i++) {
        float n = float(i);
        float weight = 0.4 * exp(-n * n / 7.0) / 1.4;
        vec2 off = pixel * blur * n / 2.0;
        sum += (texture2D(tDiffuse, vUv + off) + texture2D(tDiffuse, vUv - off)) * weight;
      }
      gl_FragColor = sum / 1.234;
    }`,
};

/** Glow around bright things and the look of a miniature. The page works the same without. */
export class Effects {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly across = new ShaderPass(TiltShift);
  private readonly down = new ShaderPass(TiltShift);

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0, 0.55, 1.6);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.across);
    this.composer.addPass(this.down);
    this.composer.addPass(new OutputPass());
  }

  resize(width: number, height: number, ratio: number): void {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    // Glow is soft anyway, so half the detail will do.
    this.bloom.setSize((width * ratio) / 2, (height * ratio) / 2);
    this.across.uniforms['pixel'].value.set(1 / width, 0);
    this.down.uniforms['pixel'].value.set(0, 1 / height);
  }

  /** `near` is 1 when a single month fills the view: its days must stay readable. */
  render(night: number, near: number): void {
    // By day the sun alone makes white things bright enough to glow, which would only be haze.
    this.bloom.enabled = night > 0.02;
    this.bloom.strength = 0.4 * night;
    for (const pass of [this.across, this.down]) {
      pass.uniforms['sharp'].value = 0.4 + 0.1 * near;
      pass.uniforms['reach'].value = 2.2 - 0.8 * near;
    }
    this.composer.render();
  }

  dispose(): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
