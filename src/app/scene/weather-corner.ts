import * as THREE from 'three';
import type { Skies } from '../planner/forecast';
import type { World } from './world';

const DROPS = 90;
const TOP = 0;
const FALL = 3.4;

/** Today's real weather, as a small cloud or sun behind today's month. */
export class WeatherCorner {
  readonly object = new THREE.Group();
  private readonly cloud: THREE.Object3D;
  private readonly sun = new THREE.Group();
  private readonly flash = new THREE.PointLight('#dfe6ff', 0, 14, 1.2);
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly snow: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly seeds = Float32Array.from({ length: DROPS * 3 }, () => Math.random());
  private kind: Skies | null = null;

  constructor(world: World) {
    this.cloud = world.part('cloud');
    this.cloud.scale.setScalar(0.62);
    this.cloud.traverse((part) => (part.receiveShadow = part.castShadow = false));

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 32, 20),
      new THREE.MeshBasicMaterial({ color: '#ffc53d' }),
    );
    const ray = new THREE.CapsuleGeometry(0.075, 0.26, 4, 8);
    const gold = new THREE.MeshBasicMaterial({ color: '#ffb21f' });
    for (let i = 0; i < 10; i++) {
      const beam = new THREE.Mesh(ray, gold);
      const a = (i / 10) * Math.PI * 2;
      beam.position.set(Math.cos(a) * 1.02, Math.sin(a) * 1.02, 0);
      beam.rotation.z = a - Math.PI / 2;
      this.sun.add(beam);
    }
    this.sun.add(ball);

    const attribute = (points: number) =>
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(points * 3), 3),
      );
    this.rain = new THREE.LineSegments(
      attribute(DROPS * 2),
      new THREE.LineBasicMaterial({ color: '#4f9fe8', transparent: true, opacity: 0.85 }),
    );
    this.snow = new THREE.Points(
      attribute(DROPS),
      new THREE.PointsMaterial({ color: '#ffffff', size: 0.13, transparent: true }),
    );
    this.rain.frustumCulled = this.snow.frustumCulled = false;
    this.flash.position.y = -0.8;
    this.object.add(this.cloud, this.sun, this.rain, this.snow, this.flash);
    this.show(null);
  }

  get shown(): boolean {
    return this.kind !== null;
  }

  show(kind: Skies | null): void {
    this.kind = kind;
    this.object.visible = kind !== null;
    this.cloud.visible = kind !== 'clear';
    this.sun.visible = kind === 'clear' || kind === 'cloud';
    this.sun.position.set(kind === 'cloud' ? -0.9 : 0, kind === 'cloud' ? 0.7 : 0, -0.8);
    this.rain.visible = kind === 'rain' || kind === 'storm';
    this.snow.visible = kind === 'snow';
    this.flash.intensity = 0;
    const grey = { rain: '#b9c3d6', storm: '#7f8aa3', fog: '#d3d7de' }[kind as string];
    this.cloud.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      // The clouds in the sky share the original.
      part.userData['own'] ??= (part.material as THREE.MeshStandardMaterial).clone();
      part.material = part.userData['own'];
      part.material.color.set(grey ?? '#ffffff');
    });
  }

  drive(dt: number, time: number): void {
    if (!this.kind) return;
    this.cloud.position.x = Math.sin(time * 0.4) * 0.15;
    this.sun.rotation.z = time * 0.15;
    if (this.rain.visible) this.fall(this.rain.geometry, dt * 6.5, 0.26, time);
    if (this.snow.visible) this.fall(this.snow.geometry, dt * 0.9, 0, time);
    if (this.kind === 'storm') {
      // Two quick flashes now and then.
      const t = time % 7;
      this.flash.intensity = t < 0.09 || (t > 0.18 && t < 0.24) ? 60 : 0;
    }
  }

  /** Drops are points, or lines when they have a length. */
  private fall(geometry: THREE.BufferGeometry, by: number, length: number, time: number): void {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < DROPS; i++) {
      const y = (this.seeds[i * 3 + 1] = (this.seeds[i * 3 + 1] + by / FALL) % 1);
      const x = (this.seeds[i * 3] - 0.5) * 3 + (length ? 0 : Math.sin(time + i) * 0.12);
      const z = (this.seeds[i * 3 + 2] - 0.5) * 1.2;
      const top = TOP - 0.35 - y * FALL;
      if (length) {
        position.setXYZ(i * 2, x, top, z);
        position.setXYZ(i * 2 + 1, x, top - length, z);
      } else position.setXYZ(i, x, top, z);
    }
    position.needsUpdate = true;
  }
}
