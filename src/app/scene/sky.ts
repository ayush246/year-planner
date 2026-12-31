import * as THREE from 'three';
import type { Theme } from '../planner/themes';
import type { World } from './world';

type Ease = (value: number, goal: number) => number;

/** Top and bottom of the daytime sky for each month. */
const SKIES: readonly [string, string][] = [
  ['#93afd0', '#e9eff6'],
  ['#9aaacf', '#ecedf6'],
  ['#8fbccb', '#edf4ee'],
  ['#8fb7d8', '#f5ecf0'],
  ['#83b3d3', '#edf4ea'],
  ['#78afd2', '#eaf3f3'],
  ['#74abcf', '#f6f0de'],
  ['#7da9c9', '#f6ead6'],
  ['#8aa9c2', '#f3e4cd'],
  ['#8f9cc0', '#f2dcc8'],
  ['#9896ad', '#ece0d6'],
  ['#8da6cb', '#e9eef6'],
];
const NIGHT = ['#0b101c', '#2a344e'] as const;
const SUNLIGHT = '#fff6e2';
const MOONLIGHT = '#3c4a6b';

type Weather = { color: string; night: string; size: number; fall: number; sway: number };
const SNOW: Weather = { color: '#ffffff', night: '#cfdcff', size: 0.22, fall: 1.1, sway: 0.5 };
const PETALS: Weather = { color: '#ff9cc4', night: '#e9a5cc', size: 0.24, fall: 0.7, sway: 1.1 };
const MOTES: Weather = { color: '#fffbe0', night: '#ffe873', size: 0.15, fall: -0.12, sway: 0.8 };
const LEAVES: Weather = { color: '#e2702a', night: '#c9764a', size: 0.32, fall: 0.9, sway: 1.4 };
const WEATHER = [
  SNOW,
  SNOW,
  PETALS,
  PETALS,
  MOTES,
  MOTES,
  MOTES,
  MOTES,
  LEAVES,
  LEAVES,
  LEAVES,
  SNOW,
];

const FLAKES = 260;
const CLOUDS = 11;

/** Everything around the islands: sky, stars, clouds and whatever is falling. */
export class Sky {
  readonly object = new THREE.Group();
  private readonly uniforms = {
    top: { value: new THREE.Color(SKIES[0][0]) },
    bottom: { value: new THREE.Color(SKIES[0][1]) },
    /** Light from the upper left, where the sun stands. */
    glow: { value: new THREE.Color(SUNLIGHT) },
    aspect: { value: 1 },
  };
  readonly haze = new THREE.Fog(SKIES[0][1], 60, 200);
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly flakes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly clouds = new THREE.Group();
  /** Each flake's place in a unit cube that is stretched over the view. */
  private readonly drift = Float32Array.from({ length: FLAKES * 3 }, () => Math.random());

  constructor(world: World) {
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `varying vec2 spot; void main() { spot = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 glow; uniform float aspect;
          varying vec2 spot;
          void main() {
            vec3 color = mix(bottom, top, smoothstep(0.0, 1.0, spot.y));
            float away = length((spot - vec2(0.16, 1.02)) * vec2(aspect, 1.0));
            // Adds light rather than mixing paint, which would turn grey on the way.
            color = 1.0 - (1.0 - color) * (1.0 - glow * (0.6 * exp(-away * away * 4.0) + 0.16 * exp(-away * 2.0)));
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
            // A little noise hides the steps between near-identical shades.
            gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
          }`,
      }),
    );
    backdrop.frustumCulled = false;
    backdrop.renderOrder = -10;

    const dot = dotTexture();
    const starPoints: number[] = [];
    for (let i = 0; i < 700; i++) {
      starPoints.push(...new THREE.Vector3().randomDirection().multiplyScalar(230).toArray());
    }
    this.stars = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(starPoints, 3),
      ),
      new THREE.PointsMaterial({
        map: dot,
        size: 3,
        sizeAttenuation: false,
        fog: false,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.flakes = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3),
      ),
      new THREE.PointsMaterial({ map: dot, size: 0.2, transparent: true, depthWrite: false }),
    );
    this.flakes.frustumCulled = false;

    for (let i = 0; i < CLOUDS; i++) {
      const cloud = world.part('cloud');
      const angle = i * 2.4;
      const reach = 8 + (i / CLOUDS) * 52;
      cloud.position.set(Math.cos(angle) * reach, -15 - (i % 4) * 2.4, Math.sin(angle) * reach);
      cloud.rotation.y = angle;
      cloud.scale.setScalar(1.5 + (i % 3) * 0.7);
      cloud.traverse((part) => (part.castShadow = part.receiveShadow = false));
      this.clouds.add(cloud);
    }
    this.object.add(backdrop, this.stars, this.clouds, this.flakes);
  }

  update(month: number, night: number, theme: Theme, ease: Ease): void {
    const [top, bottom] = theme.sky ?? SKIES[month];
    const [nightTop, nightBottom] = theme.nightSky ?? NIGHT;
    const blend = (color: THREE.Color, day: string, dark: string) => {
      const goal = new THREE.Color(day).lerp(new THREE.Color(dark), night);
      color.setRGB(ease(color.r, goal.r), ease(color.g, goal.g), ease(color.b, goal.b));
    };
    blend(this.uniforms.top.value, top, nightTop);
    blend(this.uniforms.bottom.value, bottom, nightBottom);
    blend(this.uniforms.glow.value, SUNLIGHT, theme.nightSky ? nightBottom : MOONLIGHT);
    this.haze.color.copy(this.uniforms.bottom.value);
    this.stars.visible = night > 0.02;
    this.stars.material.opacity = night;
    const weather = WEATHER[month];
    blend(this.flakes.material.color, weather.color, weather.night);
    this.flakes.material.size = ease(this.flakes.material.size, weather.size);
  }

  /** Distance softens things, however far away the camera is. */
  frame(distance: number, aspect: number): void {
    this.uniforms.aspect.value = aspect;
    this.haze.near = distance * 1.05;
    this.haze.far = distance * 2.9;
  }

  /** The endless part: drifting clouds and falling flakes around what the camera looks at. */
  drive(dt: number, time: number, month: number, center: THREE.Vector3, spread: number): void {
    this.clouds.rotation.y += dt * 0.012;
    const { fall, sway } = WEATHER[month];
    const height = 6 + spread * 0.35;
    const position = this.flakes.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < FLAKES; i++) {
      const y = (this.drift[i * 3 + 1] - (dt * fall) / height + 1) % 1;
      this.drift[i * 3 + 1] = y;
      const swing = Math.sin(time * 0.8 + i) * sway * 0.5;
      position.setXYZ(
        i,
        center.x + (this.drift[i * 3] - 0.5) * spread + swing,
        center.y + y * height - 0.5,
        center.z + (this.drift[i * 3 + 2] - 0.5) * spread + swing * 0.6,
      );
    }
    position.needsUpdate = true;
  }
}

function dotTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createRadialGradient(16, 16, 6, 16, 16, 15);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
