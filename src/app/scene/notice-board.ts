import * as THREE from 'three';
import { paperTexture } from './textures';
import type { World } from './world';

export interface Paper {
  text: string;
  color: string;
}

const COLUMNS = 3;
const ROOM = 6;
const PAPER = 1.62;
/** How far from the trunk the wagon goes round, how high its board hangs and how it leans. */
const WALK = 6.55;
const HINGE = 1.32;
const LEAN = -0.13;
const WHEEL = { radius: 0.72, x: 2.25, z: 0.72 };
const INVITATION: Paper = { text: 'Pin your first note here', color: '#fffaf0' };

/** The wagon in the garden, with the first few notices pinned to its board. */
export class NoticeBoard {
  readonly object = new THREE.Group();
  private readonly papers = new THREE.Group();
  private readonly wheels: THREE.Object3D[];
  private readonly pin = new THREE.SphereGeometry(0.1, 16, 12);
  private readonly pinMaterial = new THREE.MeshStandardMaterial({
    color: '#e2574c',
    roughness: 0.3,
  });
  private readonly sheet = curledSheet();
  private readonly proxy: THREE.Mesh;

  constructor(world: World, lights: THREE.Object3D) {
    this.proxy = new THREE.Mesh(
      new THREE.BoxGeometry(7, 7, 1.2).translate(0, 3.5, 0),
      new THREE.MeshBasicMaterial(),
    );
    this.proxy.visible = false;
    const board = new THREE.Group().add(world.part('board'), this.papers, lights);
    board.position.y = HINGE;
    board.rotation.x = LEAN;
    this.wheels = [-1, 1].flatMap((side) =>
      [-1, 1].map((end) => {
        const wheel = world.part('wheel');
        wheel.position.set(side * WHEEL.x, WHEEL.radius + 0.06, end * WHEEL.z - 0.1);
        return wheel;
      }),
    );
    this.object.add(board, world.part('wagon'), ...this.wheels, this.proxy);
  }

  show(notices: readonly Paper[]): void {
    for (const paper of this.papers.children) {
      const { material } = paper as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
      material.map?.dispose();
      material.dispose();
    }
    this.papers.clear();
    const shown = notices.length ? notices.slice(0, ROOM) : [INVITATION];
    if (notices.length > ROOM) {
      shown[ROOM - 1] = { text: `+${notices.length - ROOM + 1} more`, color: '#fffaf0' };
    }
    shown.forEach(({ text, color }, i) => {
      const map = paperTexture(text, color);
      const paper = new THREE.Mesh(
        this.sheet,
        // A little light of its own keeps the writing legible in the shade of the tree.
        new THREE.MeshStandardMaterial({
          map,
          roughness: 0.9,
          emissive: '#ffffff',
          emissiveMap: map,
          emissiveIntensity: 0.18,
        }),
      );
      const row = Math.floor(i / COLUMNS);
      const column = notices.length ? (i % COLUMNS) - 1 : 0;
      paper.position.set(column * 1.88, 2.98 - row * 1.76, 0.1 + i * 0.002);
      // Nobody pins paper quite straight.
      paper.rotation.z = Math.sin(i * 2.3 + 1) * 0.05;
      paper.castShadow = paper.receiveShadow = true;
      const pin = new THREE.Mesh(this.pin, this.pinMaterial);
      pin.position.set(0, PAPER / 2 - 0.16, 0.06);
      paper.add(pin);
      this.papers.add(paper);
    });
  }

  /** Rolls round the walk, so that it always stands in front of the tree. */
  face(azimuth: number): void {
    this.object.position.set(Math.sin(azimuth) * WALK, 0.06, Math.cos(azimuth) * WALK);
    this.object.rotation.y = azimuth;
    for (const wheel of this.wheels) wheel.rotation.z = (-azimuth * WALK) / WHEEL.radius;
  }

  distanceAlong(raycaster: THREE.Raycaster): number | null {
    return raycaster.intersectObject(this.proxy, false)[0]?.distance ?? null;
  }
}

/** Paper that hangs from its pin: the lower corners come away from the board. */
function curledSheet(): THREE.BufferGeometry {
  const sheet = new THREE.PlaneGeometry(PAPER, PAPER, 8, 8);
  const { position } = sheet.attributes;
  for (let i = 0; i < position.count; i++) {
    const down = 0.5 - position.getY(i) / PAPER;
    const aside = Math.abs(position.getX(i) / PAPER) * 2;
    position.setZ(i, 0.02 + 0.16 * down ** 3 * (0.35 + 0.65 * aside ** 2));
  }
  sheet.computeVertexNormals();
  return sheet;
}
