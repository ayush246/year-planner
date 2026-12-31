import * as THREE from 'three';
import type { Spot } from './world';

/** Soft light around lamps, windows and fires after dark. */
export class Halos {
  private readonly night = { value: 0 };
  /** Pixels that something of size 1 covers at distance 1. */
  private readonly scale = { value: 1 };
  private readonly strength = { value: 0.3 };
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      night: this.night,
      scale: this.scale,
      strength: this.strength,
      color: { value: new THREE.Color('#ffa63f') },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute float size; uniform float scale;
      void main() {
        vec4 seen = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * 1.4 * scale / -seen.z;
        // A little closer, so that the lamp itself does not cut into its glow.
        seen.xyz *= 1.0 - 0.2 * size / -seen.z;
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `uniform float night; uniform float strength; uniform vec3 color;
      void main() {
        float r = min(1.0, length(gl_PointCoord - 0.5) * 2.0);
        gl_FragColor = vec4(color * night * strength * (1.0 - r) * (1.0 - r), 1.0);
        #include <colorspace_fragment>
      }`,
  });

  around(spots: readonly Spot[]): THREE.Points {
    const geometry = new THREE.BufferGeometry();
    geometry.setFromPoints(spots.map((spot) => spot.position));
    const sizes = spots.map((spot) => spot.size);
    geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
    return new THREE.Points(geometry, this.material);
  }

  /** With effects, light is added up before it is turned into colours, which takes more of it. */
  set linear(on: boolean) {
    this.strength.value = on ? 0.95 : 0.3;
  }

  update(night: number, camera: THREE.PerspectiveCamera, pixels: number): void {
    this.night.value = night;
    this.material.visible = night > 0.01;
    this.scale.value = pixels / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  }
}
