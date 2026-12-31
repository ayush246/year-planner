import * as THREE from 'three';
import { daysInMonth, IsoDate, parts } from '../planner/dates';
import { monthAtlas, textOn } from './textures';
import type { World } from './world';

const RING = { inner: 7.85, outer: 9.7, height: 0.2 };
const RIM = 10.2;
const MONTH = Math.PI / 6;
const UP = new THREE.Vector3(0, 1, 0);

/** Twelve stones around the garden, each towards its month, and a small sun where today is. */
export class YearDial {
  readonly object = new THREE.Group();
  private readonly stones: THREE.InstancedMesh;
  private readonly names: THREE.InstancedMesh;
  private readonly sun: THREE.Object3D;
  private azimuth: number | null = null;

  constructor(world: World, anisotropy: number) {
    this.stones = new THREE.InstancedMesh(
      stone(),
      new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      12,
    );
    this.stones.receiveShadow = true;
    const turn = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) this.stones.setMatrixAt(i, turn.makeRotationY(i * MONTH));

    const atlas = monthAtlas(anisotropy);
    const plane = new THREE.PlaneGeometry(2.3, 1.15).rotateX(-Math.PI / 2);
    const cells = Array.from({ length: 12 }, (_, i) => atlas.cell(i)).flat();
    plane.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 2));
    this.names = new THREE.InstancedMesh(plane, atlas.material, 12);
    this.names.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RIM + 1);

    this.sun = world.part('today');
    this.object.add(this.stones, this.names, this.sun);
  }

  paint(months: readonly string[]): void {
    const color = new THREE.Color();
    months.forEach((month, i) => {
      this.stones.setColorAt(i, color.set(month));
      this.names.setColorAt(i, color.set(textOn(month)));
    });
    this.stones.instanceColor!.needsUpdate = true;
    this.names.instanceColor!.needsUpdate = true;
  }

  /** Other years have no today. */
  mark(today: IsoDate, year: number): void {
    const date = parts(today);
    this.sun.visible = date.year === year;
    const share = (date.day - 0.5) / daysInMonth(date.year, date.month);
    const angle = (date.month + share - 0.5) * MONTH;
    this.sun.position.set(Math.sin(angle) * RIM, 0, Math.cos(angle) * RIM);
  }

  /** Turns the names and the sun to the viewer. */
  face(azimuth: number): void {
    if (azimuth === this.azimuth) return;
    this.azimuth = azimuth;
    this.sun.rotation.y = azimuth;
    const matrix = new THREE.Matrix4();
    const place = new THREE.Vector3();
    const middle = (RING.inner + RING.outer) / 2;
    for (let i = 0; i < 12; i++) {
      matrix.makeRotationAxis(UP, azimuth);
      matrix.setPosition(
        place.set(Math.sin(i * MONTH) * middle, RING.height + 0.015, Math.cos(i * MONTH) * middle),
      );
      this.names.setMatrixAt(i, matrix);
    }
    this.names.instanceMatrix.needsUpdate = true;
  }

  pick(
    raycaster: THREE.Raycaster,
  ): { month: number; point: THREE.Vector3; distance: number } | null {
    const [hit] = raycaster.intersectObject(this.stones, false);
    return hit ? { month: hit.instanceId!, point: hit.point, distance: hit.distance } : null;
  }
}

/** A piece of the ring, in the middle of January. */
function stone(): THREE.BufferGeometry {
  const bevel = 0.07;
  const inner = RING.inner + bevel;
  const outer = RING.outer - bevel;
  // The same gap between stones all the way out.
  const edge = (radius: number) => MONTH / 2 - (0.05 + bevel) / radius;
  const middle = -Math.PI / 2;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, middle - edge(outer), middle + edge(outer), false);
  shape.absarc(0, 0, inner, middle + edge(inner), middle - edge(inner), true);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: RING.height - bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 14,
  }).rotateX(-Math.PI / 2);
}
