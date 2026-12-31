import * as THREE from 'three';
import { graded, sway, World } from './world';

type Ease = (value: number, goal: number) => number;

/** Leaf colour and fullness for each month. */
const SEASONS: readonly [string, number][] = [
  ['#f4f8ff', 0.84],
  ['#f4f8ff', 0.8],
  ['#f9b3cf', 0.86],
  ['#f58fb8', 1],
  ['#8fce5a', 1],
  ['#5fb84a', 1.05],
  ['#46a545', 1.08],
  ['#5aa23c', 1.08],
  ['#e0a92e', 1.04],
  ['#e8702a', 1],
  ['#b8452f', 0.84],
  ['#f4f8ff', 0.86],
];

/** Lights a clump of leaves as one soft ball, rather than every leaf by itself. */
function rounded(leaf: THREE.Mesh): THREE.BufferGeometry {
  const geometry = leaf.geometry.clone();
  const { position, normal } = geometry.attributes;
  const soft = new Float32Array(position.count * 3);
  const out = new THREE.Vector3();
  const own = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    out.fromBufferAttribute(position, i).applyMatrix4(leaf.matrix).normalize();
    own.fromBufferAttribute(normal, i);
    out
      .lerp(own, 0.22)
      .normalize()
      .toArray(soft, i * 3);
  }
  return geometry.setAttribute('normal', new THREE.BufferAttribute(soft, 3));
}

/** The tree in the middle of the wheel. Its leaves follow whichever month faces the camera. */
export class SeasonTree {
  readonly object = new THREE.Group();
  private readonly foliage: THREE.InstancedMesh;
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
  });
  private fullness = 0;
  private scale = 0;

  constructor(private readonly world: World) {
    const leaf = world.part('leaf').children[0] as THREE.Mesh;
    leaf.updateMatrix();
    graded(sway(this.material, world.time, 0.12), world.grade);
    this.foliage = new THREE.InstancedMesh(rounded(leaf), this.material, world.crown.length);
    this.foliage.userData['base'] = leaf.matrix.clone();
    this.foliage.castShadow = this.foliage.receiveShadow = true;
    this.foliage.frustumCulled = false;
    const shade = new THREE.Color();
    world.crown.forEach((_, i) =>
      this.foliage.setColorAt(i, shade.setScalar(0.86 + (i % 4) * 0.045)),
    );
    this.object.add(world.part('tree'), this.foliage);
  }

  update(month: number, visible: boolean, ease: Ease): void {
    const [color, amount] = SEASONS[month];
    const goal = new THREE.Color(color);
    const c = this.material.color;
    c.setRGB(ease(c.r, goal.r), ease(c.g, goal.g), ease(c.b, goal.b));

    this.scale = ease(this.scale, visible ? 1 : 0);
    this.object.visible = this.scale > 0;
    this.object.scale.setScalar(Math.max(this.scale, 0.001));

    const next = ease(this.fullness, amount);
    if (next === this.fullness) return;
    this.fullness = next;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const size = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    this.world.crown.forEach((spot, i) => {
      turn.setFromAxisAngle(up, i * 1.7);
      matrix.compose(spot.position, turn, size.setScalar(spot.size * next));
      this.foliage.setMatrixAt(i, matrix.multiply(this.foliage.userData['base']));
    });
    this.foliage.instanceMatrix.needsUpdate = true;
  }
}
