import type RapierModule from '@dimforge/rapier3d-compat';
import type { RigidBody, World as RapierWorld } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface Place {
  position: THREE.Vector3;
  scale: number;
}

export interface Ground {
  /** Each is a box: its middle, and half its size. */
  boxes: readonly { center: [number, number, number]; half: [number, number, number] }[];
}

interface Flight {
  toy: THREE.Object3D;
  body: RigidBody;
  room: number;
  scale: number;
  /** Where it belongs; null for one that was let go over nothing. */
  home: (() => Place) | null;
  age: number;
  falling: boolean;
  /** Set once it has come to rest and is being straightened. */
  settling: { t: number; position: THREE.Vector3; turn: THREE.Quaternion } | null;
}

const STEP = 1 / 60;
/** Months fall in rooms of their own, far apart, so that they can't touch. */
const ROOM_WIDTH = 200;
const SETTLE_SECONDS = 0.35;
const LONGEST = 2.4;

/** Lets toys fall, bounce and knock into each other before they stand where they belong. */
export class ToyPhysics {
  private world: RapierWorld | null = null;
  private rapier: typeof RapierModule | null = null;
  private readonly rooms = new Map<number, RigidBody>();
  private readonly flights = new Map<string, Flight>();
  private late = 0;

  /** `hit` is told how hard something landed, from 0 to 1. */
  constructor(private readonly hit: (force: number) => void) {}

  async load(): Promise<void> {
    const { default: rapier } = await import('@dimforge/rapier3d-compat');
    await rapier.init();
    this.world = new rapier.World({ x: 0, y: -24, z: 0 });
    this.rapier = rapier;
  }

  get ready(): boolean {
    return !!this.world;
  }

  get busy(): boolean {
    return this.flights.size > 0;
  }

  has(key: string): boolean {
    return this.flights.has(key);
  }

  /** The scene has drawn a new copy of a toy that is still in the air. */
  replace(key: string, toy: THREE.Object3D): void {
    const flight = this.flights.get(key);
    if (flight) flight.toy = toy;
  }

  launch(
    key: string,
    toy: THREE.Object3D,
    room: number,
    from: Place,
    push: { up: number; spin: number },
    home: Flight['home'],
    ground: Ground | null,
  ): void {
    const { world, rapier } = this;
    if (!world || !rapier) return;
    this.stop(key);
    if (ground && ![...this.flights.values()].some((f) => f.room === room)) {
      this.build(room, ground);
    }
    const { position: p, scale } = from;
    const random = (size: number) => (Math.random() - 0.5) * 2 * size;
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(p.x + room * ROOM_WIDTH, p.y, p.z)
        .setLinvel(random(0.5), push.up, random(0.4))
        .setAngvel({ x: random(push.spin), y: random(push.spin), z: random(push.spin) })
        .setAngularDamping(0.6)
        .setCcdEnabled(true),
    );
    world.createCollider(
      rapier.ColliderDesc.roundCuboid(0.17 * scale, 0.2 * scale, 0.14 * scale, 0.06 * scale)
        .setTranslation(0, 0.27 * scale, 0)
        .setRestitution(0.42)
        .setFriction(0.8),
      body,
    );
    toy.position.copy(p);
    toy.scale.setScalar(scale);
    this.flights.set(key, {
      toy,
      body,
      room,
      scale,
      home,
      age: 0,
      falling: true,
      settling: null,
    });
  }

  step(dt: number): void {
    if (!this.world || !this.flights.size) return;
    this.late = Math.min(this.late + dt, 0.1);
    while (this.late >= STEP) {
      this.world.step();
      this.late -= STEP;
      for (const flight of this.flights.values()) this.listen(flight);
    }
    for (const [key, flight] of this.flights) this.move(key, flight, dt);
  }

  stop(key: string): void {
    const flight = this.flights.get(key);
    if (!flight) return;
    this.world?.removeRigidBody(flight.body);
    this.flights.delete(key);
  }

  clear(): void {
    for (const key of [...this.flights.keys()]) this.stop(key);
  }

  dispose(): void {
    this.clear();
    this.world?.free();
    this.world = null;
  }

  private build(room: number, ground: Ground): void {
    const { world, rapier } = this;
    const old = this.rooms.get(room);
    if (old) world!.removeRigidBody(old);
    const body = world!.createRigidBody(
      rapier!.RigidBodyDesc.fixed().setTranslation(room * ROOM_WIDTH, 0, 0),
    );
    for (const { center, half } of ground.boxes) {
      world!.createCollider(
        rapier!.ColliderDesc.cuboid(...half)
          .setTranslation(...center)
          .setFriction(0.8),
        body,
      );
    }
    this.rooms.set(room, body);
  }

  /** It hits something at the moment when it stops falling. */
  private listen(flight: Flight): void {
    const { y } = flight.body.linvel();
    if (flight.falling && y > -0.2 && flight.age > 0.05) this.hit(Math.min(1, flight.scale / 2));
    flight.falling = y < -1.6;
  }

  private move(key: string, flight: Flight, dt: number): void {
    const { toy, body, home } = flight;
    flight.age += dt;
    if (flight.settling) {
      const goal = home!();
      const t = (flight.settling.t = Math.min(1, flight.settling.t + dt / SETTLE_SECONDS));
      const k = t * t * (3 - 2 * t);
      toy.position.copy(flight.settling.position).lerp(goal.position, k);
      toy.position.y += Math.sin(Math.PI * t) * 0.12 * goal.scale;
      toy.quaternion.copy(flight.settling.turn).slerp(UPRIGHT, k);
      toy.scale.setScalar(flight.scale + (goal.scale - flight.scale) * k);
      if (t === 1) this.stop(key);
      return;
    }
    const at = body.translation();
    const turn = body.rotation();
    toy.position.set(at.x - flight.room * ROOM_WIDTH, at.y, at.z);
    toy.quaternion.set(turn.x, turn.y, turn.z, turn.w);
    if (!home) {
      toy.scale.setScalar(flight.scale * Math.max(0.001, 1 - flight.age / 1.3));
      if (flight.age > 1.3) {
        toy.removeFromParent();
        this.stop(key);
      }
      return;
    }
    // The month may be opening meanwhile, which makes toys smaller.
    flight.scale += (home().scale - flight.scale) * Math.min(1, dt * 5);
    toy.scale.setScalar(flight.scale);
    const speed = body.linvel();
    const still = Math.hypot(speed.x, speed.y, speed.z) < 0.25 && flight.age > 0.4;
    if (still || flight.age > LONGEST) {
      flight.settling = { t: 0, position: toy.position.clone(), turn: toy.quaternion.clone() };
    }
  }
}

const UPRIGHT = new THREE.Quaternion();
