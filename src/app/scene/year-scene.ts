import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  daysInMonth,
  fromDayNumber,
  iso,
  IsoDate,
  parts,
  toDayNumber,
  weekday,
} from '../planner/dates';
import type { Skies } from '../planner/forecast';
import { categoryColor, CategoryId, Occurrence } from '../planner/plans';
import { Theme, THEMES } from '../planner/themes';
import type { Layout } from '../planner/planner.store';
import { Effects } from './effects';
import { Halos } from './halos';
import { NoticeBoard, Paper } from './notice-board';
import { SeasonTree } from './season-tree';
import { Sky } from './sky';
import { fontsReady, INK, numberAtlas, planLabel, weekdayTexture } from './textures';
import { MOST_BLOCKS, stackMonth } from './stack';
import { Ground, Place, ToyPhysics } from './toy-physics';
import { YearDial } from './year-dial';
import { WeatherCorner } from './weather-corner';
import { loadWorld, setGrade, World } from './world';

export interface HoverInfo {
  month: number;
  /** Set when a single day is under the pointer. */
  day: IsoDate | null;
  x: number;
  y: number;
}

export interface SceneEvents {
  progress(share: number): void;
  hover(info: HoverInfo | null): void;
  pickMonth(month: number): void;
  pickDay(day: IsoDate): void;
  pickNothing(): void;
  pickNotices(): void;
  /** The camera has left the place it was put, or is back there. */
  strayed(away: boolean): void;
  movePlan(occurrence: Occurrence, days: number): void;
  /** A toy has landed; the force is 0 to 1. */
  landed(force: number): void;
  /** Drawing with effects takes too long on this device. */
  slow(): void;
}

export interface CalendarState {
  year: number;
  weekStart: 0 | 1;
  today: IsoDate;
}

export interface ViewState {
  /** The month being looked at, or null for the whole year. */
  month: number | null;
  /** The month that faces the camera in the whole-year view. */
  homeMonth: number;
  layout: Layout;
  /** Pixels at each edge covered by interface. */
  insets: { top: number; right: number; bottom: number; left: number };
}

// Everything is measured in day cells. Local +z is the bottom of a month's page;
// its scenery stands behind the calendar, towards -z.
const FIRST_ROW_Z = -2;
const BOARD = { width: 7.5, height: 0.22, top: -3.15, margin: 0.72 };
const TILE_HEIGHT = 0.26;
const TILE_TOP = BOARD.height + TILE_HEIGHT;
const SLAB = { height: 0.1, step: 0.115, depth: 0.46, offsetZ: 0.2 };
const ISLAND = { halfWidth: 4.9, back: -7.2, front: 4.6 };

const WHEEL_RADIUS = 23.5;
const GRID = { x: 10.9, z: 13 };
const UP = new THREE.Vector3(0, 1, 0);
/** The block that stands for plans without one. */
const MORE_COLOR = '#5d6472';
const CLICK_SLOP = 6;
/** Room in the physics for a toy that was let go over nothing. */
const NOWHERE = 20;
/** More new plans than this at once just appear. */
const MOST_FALLING = 30;
const FLIGHT_SECONDS = 1.1;
/** How long something must be held over another month before the view goes there. */
const DWELL_MS = 550;
/** Scenery stops moving after this long without input, to spare the battery. */
const REST_MS = 90_000;
const SIGN_OPEN_TILT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.55);

interface MonthBoard {
  index: number;
  group: THREE.Group;
  base: THREE.Mesh;
  tiles: THREE.InstancedMesh;
  numbers: THREE.InstancedMesh;
  weekdays: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  sign: THREE.Object3D;
  signMaterial: THREE.MeshStandardMaterial;
  slabs: THREE.Group;
  /** What is on it, to tell when that changes. */
  content?: string;
  toys: THREE.Group;
  /** Invisible boxes that stand in for the detailed scenery when picking. */
  proxies: THREE.Mesh[];
  days: number;
  /** Empty cells before the 1st. */
  offset: number;
  rows: number;
  lift: Float32Array;
  targetPosition: THREE.Vector3;
  targetAngle: number;
  position: THREE.Vector3;
  hoverLift: number;
  /** 0 seen from afar, 1 when this is the open month. */
  open: number;
}

interface SlabData {
  /** None for a block that only counts. */
  occurrence?: Occurrence;
  /** Days of the month covered by this piece, 1-based. */
  first: number;
  last: number;
  baseY: number;
}

interface CameraPose {
  target: THREE.Vector3;
  spherical: THREE.Spherical;
  offsetX: number;
  offsetY: number;
}

interface PlanDrag {
  occurrence: Occurrence;
  grabbed: number;
  target: number;
  moved: boolean;
}

interface Hit {
  month: number;
  day: number | null;
  point: THREE.Vector3;
  slab?: SlabData;
}

/** Draws the year and turns pointer input into calendar events. Knows nothing about Angular. */
export class YearScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 500);
  private readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight('#fff1d6', 2.4);
  private readonly fill = new THREE.HemisphereLight('#ffffff', '#c9b8e0', 1);
  private readonly lantern = new THREE.PointLight('#ffb85c', 0, 12, 1.6);
  private readonly sky: Sky;
  private readonly halos = new Halos();
  private readonly tree: SeasonTree;
  private readonly notices: NoticeBoard;
  private readonly dial: YearDial;
  private readonly mixer = new THREE.AnimationMixer(this.scene);
  private readonly physics: ToyPhysics;
  private readonly weather: WeatherCorner;
  private readonly balloon: THREE.Object3D;
  private readonly windmill: THREE.Object3D;
  private readonly boards: MonthBoard[] = [];
  private readonly boardGeometries = new Map<number, THREE.BufferGeometry>();
  private readonly slabGeometries = new Map<number, THREE.BufferGeometry>();
  private readonly slabMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly abort = new AbortController();

  private calendar: CalendarState | null = null;
  private occurrences: readonly Occurrence[] = [];
  private view: ViewState | null = null;
  private selected: IsoDate | null = null;
  private holidays: ReadonlyMap<IsoDate, string> = new Map();
  private away = false;
  private theme: Theme = THEMES[0];
  private effects: Effects | null = null;
  /** How long recent frames took, to notice when effects are too much. */
  private pace = { frames: 0, time: 0 };
  /** The plans of last time, so that the toys of new ones can fall into place. */
  private known: Set<string> | null = null;
  /** The day where a toy from the tray has just landed, until it becomes a plan or not. */
  private loose: { object: THREE.Object3D; month: number; day: number } | null = null;
  private wags: THREE.Object3D[] = [];
  private highlight: { from: number; to: number } | null = null;
  private night = { goal: 0, value: 0 };
  private pose: CameraPose = {
    target: new THREE.Vector3(),
    spherical: new THREE.Spherical(120, 0.6, 0),
    offsetX: 0,
    offsetY: 0,
  };
  private flight: { from: CameraPose; to: CameraPose; t: number } | null = null;
  private hovered: { month: number; day: number | null } | null = null;
  private press: { x: number; y: number; id: number; dragged: boolean } | null = null;
  private pointer = { x: 0, y: 0 };
  private planDrag: PlanDrag | null = null;
  private heldToy: { object: THREE.Object3D; day: number | null } | null = null;
  private dwell: { month: number; since: number } | null = null;
  private startTime: number | null = null;
  private lastTime = 0;
  /** When the scenery last moved on. Not every frame that is drawn does that. */
  private lastStep = 0;
  private lastInput = 0;
  private dirty = true;
  private placed = false;

  static async create(host: HTMLElement, events: SceneEvents): Promise<YearScene> {
    const [world] = await Promise.all([loadWorld(events.progress), fontsReady()]);
    return new YearScene(host, events, world);
  }

  private constructor(
    private readonly host: HTMLElement,
    private readonly events: SceneEvents,
    private readonly world: World,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.renderer.domElement);

    const generator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    generator.dispose();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 3;
    this.sun.shadow.normalBias = 0.05;
    this.sky = new Sky(world);
    this.tree = new SeasonTree(world);
    this.notices = new NoticeBoard(world, this.halos.around(world.halos(13)));
    this.dial = new YearDial(world, this.renderer.capabilities.getMaxAnisotropy());
    this.tree.object.add(this.notices.object, this.dial.object, this.halos.around(world.halos(12)));
    this.scene.fog = this.sky.haze;
    this.weather = new WeatherCorner(world);
    this.physics = new ToyPhysics((force) => this.events.landed(force));
    // Not needed for the first picture, so it comes later.
    this.physics.load().catch(() => undefined);
    this.balloon = world.part('balloon');
    this.windmill = world.part('hub');
    this.scene.add(
      this.fill,
      this.sun,
      this.sun.target,
      this.lantern,
      this.sky.object,
      this.tree.object,
      this.balloon,
      this.weather.object,
    );
    this.buildBoards();
    for (const clip of world.clips) this.mixer.clipAction(clip).play();
    this.mixer.setTime(0.5);
    this.boards[2].group.add(this.windmill);

    // Registered before OrbitControls, so grabbing a plan can switch the camera controls off first.
    this.listen();
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 220;
    this.controls.minPolarAngle = 0.05;
    this.controls.maxPolarAngle = 1.4;
    this.controls.addEventListener('change', () => (this.dirty = true));

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  setCalendar(state: CalendarState): void {
    this.calendar = state;
    this.dial.mark(state.today, state.year);
    this.hovered = null;
    this.known = null;
    this.physics.clear();
    this.dropLoose();
    for (const board of this.boards) {
      const { year, weekStart } = state;
      board.days = daysInMonth(year, board.index);
      board.offset = (weekday(iso(year, board.index, 1)) - weekStart + 7) % 7;
      board.rows = Math.ceil((board.offset + board.days) / 7);
      board.base.geometry = this.boardGeometry(board.rows);
      board.tiles.count = board.numbers.count = board.days;
      board.lift.fill(0);
      this.nameWeekdays(board);
      this.placeTiles(board);
    }
    this.paintTiles();
    this.rebuildSlabs();
    this.wake();
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    setGrade(this.world.grade, theme.grade);
    this.dial.paint(theme.months);
    for (const board of this.boards) {
      (board.base.material as THREE.MeshStandardMaterial).color.set(theme.months[board.index]);
      if (this.calendar) this.nameWeekdays(board);
    }
    this.paintTiles();
    this.wake();
  }

  /** Extra passes over the picture: glow, and the blur of a miniature. */
  setEffects(on: boolean): void {
    if (on === !!this.effects) return;
    this.effects?.dispose();
    this.effects = on ? new Effects(this.renderer, this.scene, this.camera) : null;
    this.halos.linear = on;
    this.pace = { frames: 0, time: 0 };
    this.resizeEffects();
    this.wake();
  }

  /** Real weather for today's island; null hides it. */
  setWeather(skies: Skies | null): void {
    this.weather.show(skies);
    this.wake();
  }

  setOccurrences(occurrences: readonly Occurrence[]): void {
    this.occurrences = occurrences;
    this.rebuildSlabs();
    this.wake();
  }

  setSelected(day: IsoDate | null): void {
    this.selected = day;
    if (!day) this.dropLoose();
    this.paintTiles();
    this.wake();
  }

  /** Raises a run of days, to show where a plan being typed would go. */
  setHighlight(range: { from: IsoDate; to: IsoDate } | null): void {
    this.highlight = range && { from: toDayNumber(range.from), to: toDayNumber(range.to) };
    this.wake();
  }

  setHolidays(holidays: ReadonlyMap<IsoDate, string>): void {
    this.holidays = holidays;
    this.paintTiles();
    this.wake();
  }

  setNotices(papers: readonly Paper[]): void {
    this.notices.show(papers);
    this.wake();
  }

  /** Puts the camera back where the current view has it. */
  resetView(): void {
    this.fly();
    this.wake();
  }

  /** Less than 1 comes closer. */
  zoom(factor: number): void {
    const to = this.flight?.to ?? this.currentPose();
    const { minDistance, maxDistance } = this.controls;
    const spherical = to.spherical.clone();
    spherical.radius = THREE.MathUtils.clamp(spherical.radius * factor, minDistance, maxDistance);
    this.flyTo({ ...to, spherical });
    this.stray(true);
    this.wake();
  }

  /** Stops drawing while something else covers the scene. */
  setPaused(paused: boolean): void {
    this.lastTime = 0;
    this.renderer.setAnimationLoop(paused ? null : (time) => this.frame(time));
    this.wake();
  }

  setNight(night: boolean): void {
    this.night.goal = night ? 1 : 0;
    if (!this.placed) this.night.value = this.night.goal;
    this.wake();
  }

  setView(view: ViewState): void {
    const monthChanged = this.view?.month !== view.month;
    this.view = view;
    this.arrangeBoards();
    if (monthChanged) this.rebuildSlabs();
    this.fly(!this.placed);
    this.placed = true;
    this.wake();
  }

  // A toy being dragged in from the tray. Coordinates are those of pointer events.

  holdToy(category: CategoryId, x: number, y: number): void {
    this.dropToy();
    const object = this.world.toy(category);
    this.scene.add(object);
    this.heldToy = { object, day: null };
    this.moveToy(x, y);
  }

  moveToy(x: number, y: number): void {
    this.pointer = { x, y };
    this.wake();
  }

  /** Lets go, and tells which day it landed on. */
  dropToy(): IsoDate | null {
    const held = this.heldToy;
    if (!held) return null;
    this.trackToy(performance.now());
    this.heldToy = null;
    this.letGo(held);
    this.dwell = null;
    this.events.hover(null);
    this.wake();
    return held.day === null ? null : fromDayNumber(held.day);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.effects?.dispose();
    this.physics.dispose();
    this.abort.abort();
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
      object.geometry.dispose();
      const material = object.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private wake(): void {
    this.lastInput = performance.now();
    this.dirty = true;
  }

  // Building

  private boardGeometry(rows: number): THREE.BufferGeometry {
    let geometry = this.boardGeometries.get(rows);
    if (!geometry) {
      const depth = this.boardBottom(rows) - BOARD.top;
      geometry = new RoundedBoxGeometry(BOARD.width, BOARD.height * 2, depth, 3, 0.16);
      geometry.translate(0, 0, BOARD.top + depth / 2);
      this.boardGeometries.set(rows, geometry);
    }
    return geometry;
  }

  private boardBottom(rows: number): number {
    return FIRST_ROW_Z + rows - 1 + BOARD.margin;
  }

  private buildBoards(): void {
    const tileGeometry = new RoundedBoxGeometry(0.92, TILE_HEIGHT, 0.92, 3, 0.09);
    const tileMaterial = new THREE.MeshStandardMaterial({ roughness: 0.42 });
    const weekdayGeometry = new THREE.PlaneGeometry(7, 0.5).rotateX(-Math.PI / 2);
    const atlas = numberAtlas(this.renderer.capabilities.getMaxAnisotropy());
    const { halfWidth, back, front } = ISLAND;
    const unseen = new THREE.MeshBasicMaterial();
    const groundProxy = new THREE.BoxGeometry(halfWidth * 2, 1, front - back);
    groundProxy.translate(0, -0.5, (front + back) / 2);
    const sceneryProxy = new THREE.BoxGeometry(halfWidth * 1.7, 2, 2.2).translate(0, 1, -5.7);

    for (let index = 0; index < 12; index++) {
      const group = new THREE.Group();
      const base = new THREE.Mesh(
        this.boardGeometry(5),
        new THREE.MeshStandardMaterial({ color: this.theme.months[index], roughness: 0.6 }),
      );
      base.castShadow = base.receiveShadow = true;

      const tiles = new THREE.InstancedMesh(tileGeometry, tileMaterial, 31);
      tiles.castShadow = tiles.receiveShadow = true;

      const numberGeometry = new THREE.PlaneGeometry(0.44, 0.44).rotateX(-Math.PI / 2);
      const cells = new Float32Array(62);
      for (let i = 0; i < 31; i++) cells.set(atlas.cell(i + 1), i * 2);
      numberGeometry.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2));
      const numbers = new THREE.InstancedMesh(numberGeometry, atlas.material, 31);

      // Tiles move, so give culling and picking a fixed bound that always holds them.
      tiles.boundingSphere = numbers.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);

      const weekdays = new THREE.Mesh(
        weekdayGeometry,
        new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false }),
      );
      weekdays.position.set(0, BOARD.height + 0.01, FIRST_ROW_Z - 0.76);

      const sign = this.world.part(`sign_${index}`);
      const signMaterial = new THREE.MeshStandardMaterial({ roughness: 0.45 });
      sign.traverse((part) => {
        if (part instanceof THREE.Mesh) part.material = signMaterial;
      });

      const proxies = [groundProxy, sceneryProxy].map((g) => new THREE.Mesh(g, unseen));
      for (const proxy of proxies) proxy.visible = false;

      const slabs = new THREE.Group();
      const toys = new THREE.Group();
      group.add(this.world.part(`month_${index}`), base, tiles, numbers, weekdays);
      group.add(
        sign,
        slabs,
        toys,
        ...this.world.pets(index),
        ...proxies,
        this.halos.around(this.world.halos(index)),
      );
      group.scale.setScalar(this.motion.matches ? 1 : 0.001);
      this.scene.add(group);
      this.boards.push({
        index,
        group,
        base,
        tiles,
        numbers,
        weekdays,
        sign,
        signMaterial,
        slabs,
        toys,
        proxies,
        days: 0,
        offset: 0,
        rows: 5,
        lift: new Float32Array(32),
        targetPosition: new THREE.Vector3(),
        targetAngle: 0,
        position: new THREE.Vector3(),
        hoverLift: 0,
        open: 0,
      });
    }
  }

  private nameWeekdays({ index, weekdays: { material } }: MonthBoard): void {
    material.map?.dispose();
    material.map = weekdayTexture(
      this.theme.months[index],
      this.calendar!.weekStart,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    material.needsUpdate = true;
  }

  private cellPosition(board: MonthBoard, day: number): { x: number; z: number } {
    const cell = board.offset + day - 1;
    return { x: (cell % 7) - 3, z: FIRST_ROW_Z + Math.floor(cell / 7) };
  }

  private placeTiles(board: MonthBoard): void {
    const matrix = new THREE.Matrix4();
    for (let day = 1; day <= board.days; day++) {
      const { x, z } = this.cellPosition(board, day);
      const lift = board.lift[day];
      board.tiles.setMatrixAt(
        day - 1,
        matrix.makeTranslation(x, TILE_TOP - TILE_HEIGHT / 2 + lift, z),
      );
      board.numbers.setMatrixAt(
        day - 1,
        matrix.makeTranslation(x - 0.21, TILE_TOP + 0.008 + lift, z - 0.22),
      );
    }
    board.tiles.instanceMatrix.needsUpdate = true;
    board.numbers.instanceMatrix.needsUpdate = true;
    for (const slab of board.slabs.children) {
      const data = slab.userData as SlabData;
      let lift = 0;
      for (let day = data.first; day <= data.last; day++) lift = Math.max(lift, board.lift[day]);
      slab.position.y = data.baseY + lift;
    }
    this.placeToys(board);
    this.dirty = true;
  }

  /** Toys are landmarks from afar, and step aside into the tile's corner up close. */
  private placeToys(board: MonthBoard): void {
    for (const toy of board.toys.children) {
      if (this.physics.has(toy.userData['key'])) continue;
      const { position, scale } = this.toyPlace(board, toy.userData['day']);
      toy.position.copy(position);
      toy.quaternion.identity();
      toy.scale.setScalar(scale);
    }
  }

  private toyPlace(board: MonthBoard, day: number): Place {
    const near = board.open;
    const { x, z } = this.cellPosition(board, day);
    return {
      position: new THREE.Vector3(
        x + 0.24 * near,
        TILE_TOP + board.lift[day],
        z + 0.1 - 0.32 * near,
      ),
      scale: 2.1 - 1.4 * near,
    };
  }

  // Falling toys. All of this is left out for people who prefer less movement.

  private get bouncy(): boolean {
    return this.physics.ready && !this.motion.matches;
  }

  private ground(board: MonthBoard): Ground {
    const depth = (this.boardBottom(board.rows) - BOARD.top) / 2;
    const { halfWidth, back, front } = ISLAND;
    return {
      boxes: [
        {
          center: [0, TILE_TOP / 2, BOARD.top + depth],
          half: [BOARD.width / 2, TILE_TOP / 2, depth],
        },
        { center: [0, -0.5, (front + back) / 2], half: [halfWidth, 0.5, (front - back) / 2] },
      ],
    };
  }

  /** Drops a toy that is already in its place on the board from `height` above it. */
  private fall(board: MonthBoard, toy: THREE.Object3D, height: number, up = 0): void {
    const { key, day } = toy.userData as { key: string; day: number };
    const from = this.toyPlace(board, day);
    from.position.y += height;
    const push = { up, spin: up ? 5 : 3 };
    const home = () => this.toyPlace(board, day);
    this.physics.launch(key, toy, board.index, from, push, home, this.ground(board));
  }

  private letGo({ object, day }: { object: THREE.Object3D; day: number | null }): void {
    if (!this.bouncy) return void object.removeFromParent();
    if (day === null) {
      const from = { position: object.position.clone(), scale: object.scale.x };
      const push = { up: 5, spin: 9 };
      this.physics.launch(`gone ${this.clock}`, object, NOWHERE, from, push, null, null);
      return;
    }
    const { month, day: date } = parts(fromDayNumber(day));
    const board = this.boards[month];
    this.dropLoose();
    object.userData = { key: 'loose', day: date };
    board.toys.add(object);
    this.loose = { object, month, day: date };
    this.fall(board, object, 0.9);
  }

  private dropLoose(): void {
    if (!this.loose) return;
    this.physics.stop('loose');
    this.loose.object.removeFromParent();
    this.loose = null;
  }

  /** The toys of a day jump when it is pressed. */
  private poke(month: number, day: number): void {
    if (!this.bouncy) return;
    const board = this.boards[month];
    for (const toy of board.toys.children) {
      if (toy.userData['day'] === day && !this.physics.has(toy.userData['key'])) {
        this.fall(board, toy, 0.02, 5);
      }
    }
  }

  private paintTiles(): void {
    if (!this.calendar) return;
    const { year, today } = this.calendar;
    const tile = new THREE.Color();
    const white = new THREE.Color('#ffffff');
    for (const board of this.boards) {
      const weekend = new THREE.Color(this.theme.months[board.index]).lerp(white, 0.68);
      for (let day = 1; day <= board.days; day++) {
        const date = iso(year, board.index, day);
        const wd = weekday(date);
        tile.copy(wd === 0 || wd === 6 ? weekend : white);
        let ink = date < today ? '#5d6475' : INK;
        if (this.holidays.has(date)) ink = '#c01f3a';
        if (date === today) {
          tile.set('#d92d3a');
          ink = '#ffffff';
        }
        if (date === this.selected) {
          tile.set(INK);
          ink = '#ffffff';
        }
        board.tiles.setColorAt(day - 1, tile);
        board.numbers.setColorAt(day - 1, tile.set(ink));
      }
      board.tiles.instanceColor!.needsUpdate = true;
      board.numbers.instanceColor!.needsUpdate = true;
    }
    this.dirty = true;
  }

  private rebuildSlabs(): void {
    if (!this.calendar) return;
    const { year } = this.calendar;
    const shown = this.withDragPreview();
    const firstDays = this.boards.map((board) => toDayNumber(iso(year, board.index, 1)));
    const byMonth: Occurrence[][] = this.boards.map(() => []);
    for (const occurrence of shown) {
      this.boards.forEach(({ days }, i) => {
        if (occurrence.from < firstDays[i] + days && occurrence.to >= firstDays[i]) {
          byMonth[i].push(occurrence);
        }
      });
    }
    const fresh: [MonthBoard, THREE.Object3D][] = [];
    this.boards.forEach((board, i) => {
      const labelled = this.view?.month === board.index;
      // Most changes concern one month, and the others can stay as they are.
      const content = `${year}|${labelled}|${board.offset}|${byMonth[i].map(looks).join()}`;
      if (content === board.content) return;
      board.content = content;
      this.fillBoard(board, byMonth[i], firstDays[i], fresh);
    });
    const toys = this.boards.flatMap((board) => board.toys.children);
    this.wags = toys.flatMap((toy) => toy.getObjectByName('wag') ?? []);
    const { loose } = this;
    // A plan being dragged or typed is not there yet.
    if (this.planDrag?.moved || shown.some((o) => o.plan.id === 'preview')) return;
    this.known = new Set(shown.map(keyOf));
    if (loose) this.dropLoose();
    if (!this.bouncy || fresh.length > MOST_FALLING) return;
    fresh.forEach(([board, toy], i) => {
      const landed = loose?.month === board.index && loose.day === toy.userData['day'];
      if (!landed) this.fall(board, toy, 2.2 + i * 0.5);
    });
  }

  /** Puts a month's plans on its board. Toys that weren't there before are added to `fresh`. */
  private fillBoard(
    board: MonthBoard,
    occurrences: readonly Occurrence[],
    firstDay: number,
    fresh: [MonthBoard, THREE.Object3D][],
  ): void {
    this.clearSlabs(board);
    const dragged = this.planDrag?.moved ? this.planDrag.occurrence : null;
    const { blocks, more } = stackMonth(
      occurrences,
      firstDay,
      board.days,
      (o) => o.plan.id === 'preview' || (!!dragged && same(o, dragged)),
    );
    const withToy = new Set<number>();
    for (const { occurrence, first: from, last: to, level } of blocks) {
      // One toy per day keeps a busy day readable; the blocks show the rest.
      if (!withToy.has(from)) {
        withToy.add(from);
        const toy = this.world.toy(occurrence.plan.category);
        const key = `${occurrence.plan.id}|${occurrence.start}|${board.index}`;
        toy.userData = { key, day: from };
        board.toys.add(toy);
        this.physics.replace(key, toy);
        // Others may only have come into sight because a crowded day has changed.
        if (this.known && !this.known.has(keyOf(occurrence))) fresh.push([board, toy]);
      }
      for (let first = from; first <= to;) {
        const column = (board.offset + first - 1) % 7;
        const last = Math.min(to, first + 6 - column);
        const strong = categoryColor(occurrence.plan.category);
        // Done plans fade, but keep their hue.
        const color = occurrence.done
          ? `#${new THREE.Color(strong).lerp(new THREE.Color('#ffffff'), 0.6).getHexString()}`
          : strong;
        this.addSlab(board, first, last, level, color, this.labelText(occurrence), occurrence);
        first = last + 1;
      }
    }
    for (const { day, count } of more) {
      this.addSlab(board, day, day, MOST_BLOCKS - 1, MORE_COLOR, `+${count} more`);
    }
    this.placeTiles(board);
  }

  /** While a plan is being dragged, shows it where it would land, on top of what is there. */
  private withDragPreview(): readonly Occurrence[] {
    const drag = this.planDrag;
    if (!drag?.moved) return this.occurrences;
    const days = drag.target - drag.grabbed;
    const from = drag.occurrence.from + days;
    const to = drag.occurrence.to + days;
    const others = this.occurrences.filter((o) => !same(o, drag.occurrence));
    const below = others.filter((o) => o.from <= to && o.to >= from).map((o) => o.lane + 1);
    return [...others, { ...drag.occurrence, from, to, lane: Math.max(0, ...below) }];
  }

  private addSlab(
    board: MonthBoard,
    first: number,
    last: number,
    level: number,
    color: string,
    text: string,
    occurrence?: Occurrence,
  ): void {
    const length = last - first + 1;
    const width = length - 0.16;
    let geometry = this.slabGeometries.get(length);
    if (!geometry) {
      geometry = new RoundedBoxGeometry(width, SLAB.height, SLAB.depth, 2, 0.04);
      this.slabGeometries.set(length, geometry);
    }
    let material = this.slabMaterials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
      this.slabMaterials.set(color, material);
    }
    const slab = new THREE.Mesh(geometry, material);
    slab.castShadow = slab.receiveShadow = true;
    const { x, z } = this.cellPosition(board, first);
    const data: SlabData = {
      occurrence,
      first,
      last,
      baseY: TILE_TOP + SLAB.height / 2 + level * SLAB.step,
    };
    slab.userData = data;
    slab.position.set(x + (length - 1) / 2, data.baseY, z + SLAB.offsetZ);

    // Titles are only legible up close, so only the open month gets them.
    if (this.view?.month === board.index) {
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(width - 0.06, SLAB.depth - 0.04).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          map: planLabel(text, color, (width - 0.06) / (SLAB.depth - 0.04)),
          transparent: true,
          toneMapped: false,
        }),
      );
      label.position.y = SLAB.height / 2 + 0.006;
      slab.add(label);
    }
    board.slabs.add(slab);
  }

  private labelText({ plan, done }: Occurrence): string {
    return [done && '✓', plan.time, plan.title].filter(Boolean).join(' ');
  }

  private clearSlabs(board: MonthBoard): void {
    for (const slab of board.slabs.children) {
      for (const child of slab.children) {
        const label = child as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
        label.geometry.dispose();
        label.material.map?.dispose();
        label.material.dispose();
      }
    }
    board.slabs.clear();
    // Toys share their geometry with the originals, so there is nothing to free.
    board.toys.clear();
  }

  // Layout and camera

  private get gridColumns(): number {
    const { width, height } = this.freeArea();
    return width / height > 0.95 ? 4 : 3;
  }

  private arrangeBoards(): void {
    if (!this.view) return;
    const wheel = this.view.layout === 'wheel';
    const columns = this.gridColumns;
    const rows = 12 / columns;
    for (const board of this.boards) {
      if (wheel) {
        const angle = (board.index * Math.PI) / 6;
        board.targetPosition.set(Math.sin(angle) * WHEEL_RADIUS, 0, Math.cos(angle) * WHEEL_RADIUS);
        board.targetAngle = angle;
      } else {
        const column = board.index % columns;
        const row = Math.floor(board.index / columns);
        board.targetPosition.set(
          (column - (columns - 1) / 2) * GRID.x,
          0,
          (row - (rows - 1) / 2) * GRID.z + 1.3,
        );
        board.targetAngle = 0;
      }
      if (!this.placed || this.motion.matches) {
        board.position.copy(board.targetPosition);
        board.group.rotation.y = board.targetAngle;
      }
    }
    this.dirty = true;
  }

  private freeArea(): { width: number; height: number; fullWidth: number; fullHeight: number } {
    const fullWidth = Math.max(1, this.host.clientWidth);
    const fullHeight = Math.max(1, this.host.clientHeight);
    const insets = this.view?.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
    return {
      fullWidth,
      fullHeight,
      width: Math.max(120, fullWidth - insets.left - insets.right),
      height: Math.max(120, fullHeight - insets.top - insets.bottom),
    };
  }

  /** The camera pose that fits the current view exactly inside the uncovered part of the canvas. */
  private framing(): CameraPose {
    const view = this.view!;
    const { width, height, fullHeight } = this.freeArea();
    const target = new THREE.Vector3();
    let polar: number;
    let azimuth = 0;
    let framed = this.boards;
    // Local points that must be in view, for each framed month.
    let outline: [number, number, number][];
    if (view.month !== null) {
      const board = this.boards[view.month];
      const bottom = this.boardBottom(board.rows);
      framed = [board];
      polar = 0.62;
      azimuth = board.targetAngle;
      target.set(0, 0.4, -0.6).applyAxisAngle(UP, azimuth).add(board.targetPosition);
      const edge = BOARD.width / 2 + 0.1;
      outline = [
        [-edge, 0.3, bottom],
        [edge, 0.3, bottom],
        [-edge, 0.3, BOARD.top],
        [edge, 0.3, BOARD.top],
        [0, 2, -6],
      ];
    } else {
      const { halfWidth, back, front } = ISLAND;
      if (view.layout === 'wheel') {
        polar = 0.9;
        azimuth = (view.homeMonth * Math.PI) / 6;
        target.set(0, 1, 0);
      } else {
        polar = 0.5;
      }
      outline = [
        [-halfWidth, 0, front],
        [halfWidth, 0, front],
        [-4, 2, back],
        [4, 2, back],
      ];
    }
    const corners = framed.flatMap((board) =>
      outline.map((point) =>
        new THREE.Vector3(...point).applyAxisAngle(UP, board.targetAngle).add(board.targetPosition),
      ),
    );

    const pixels = fullHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const probe = new THREE.Object3D();
    const point = new THREE.Vector3();
    // Pixel bounds of the corners, relative to the middle of the screen, from a given distance.
    const project = (distance: number) => {
      probe.position.setFromSphericalCoords(distance, polar, azimuth);
      // Object3D.lookAt points +z at its goal; a camera's +z points away from what it sees.
      probe.lookAt(point.copy(probe.position).multiplyScalar(2));
      probe.position.add(target);
      probe.updateMatrixWorld();
      const box = new THREE.Box2();
      for (const corner of corners) {
        probe.worldToLocal(point.copy(corner));
        const depth = -point.z;
        if (depth < 1) return null;
        box.expandByPoint(
          new THREE.Vector2((point.x / depth) * pixels, (-point.y / depth) * pixels),
        );
      }
      return box;
    };

    let near = this.controls.minDistance;
    let far = this.controls.maxDistance;
    const size = new THREE.Vector2();
    for (let i = 0; i < 24; i++) {
      const middle = (near + far) / 2;
      const box = project(middle);
      box?.getSize(size);
      if (box && size.x <= width * 0.96 && size.y <= height * 0.96) far = middle;
      else near = middle;
    }
    const center = project(far)?.getCenter(new THREE.Vector2()) ?? new THREE.Vector2();
    return {
      target,
      spherical: new THREE.Spherical(far, polar, azimuth),
      offsetX: center.x + (view.insets.right - view.insets.left) / 2,
      offsetY: center.y + (view.insets.bottom - view.insets.top) / 2,
    };
  }

  private fly(instant = false): void {
    this.stray(false);
    this.flyTo(this.framing(), instant);
  }

  private stray(away: boolean): void {
    if (this.away === away) return;
    this.away = away;
    this.events.strayed(away);
  }

  private currentPose(): CameraPose {
    return {
      ...this.pose,
      target: this.controls.target.clone(),
      spherical: new THREE.Spherical().setFromVector3(
        this.camera.position.clone().sub(this.controls.target),
      ),
    };
  }

  private flyTo(to: CameraPose, instant = false): void {
    if (instant || this.motion.matches) {
      this.flight = null;
      this.applyPose(to);
      return;
    }
    const from = this.currentPose();
    // Turn the short way round.
    const turn = to.spherical.theta - from.spherical.theta;
    to.spherical.theta = from.spherical.theta + Math.atan2(Math.sin(turn), Math.cos(turn));
    this.flight = { from, to, t: 0 };
  }

  private applyPose(pose: CameraPose): void {
    this.pose = pose;
    this.controls.target.copy(pose.target);
    this.camera.position.setFromSpherical(pose.spherical).add(pose.target);
    this.camera.lookAt(pose.target);
    const { fullWidth, fullHeight } = this.freeArea();
    this.camera.setViewOffset(
      fullWidth,
      fullHeight,
      pose.offsetX,
      pose.offsetY,
      fullWidth,
      fullHeight,
    );
    this.dirty = true;
  }

  private resize(): void {
    const { fullWidth, fullHeight } = this.freeArea();
    this.renderer.setSize(fullWidth, fullHeight);
    this.resizeEffects();
    this.camera.aspect = fullWidth / fullHeight;
    this.camera.updateProjectionMatrix();
    if (this.view) {
      this.arrangeBoards();
      this.fly(true);
    }
    this.dirty = true;
  }

  private resizeEffects(): void {
    const { fullWidth, fullHeight } = this.freeArea();
    this.effects?.resize(fullWidth, fullHeight, this.renderer.getPixelRatio());
  }

  // Frame loop

  private frame(time: number): void {
    const dt = Math.min(0.05, (time - this.lastTime) / 1000);
    this.lastTime = time;
    if (!this.view || !this.calendar) return;
    this.startTime ??= time;

    if (this.flight) {
      const { from, to } = this.flight;
      const t = (this.flight.t = Math.min(1, this.flight.t + dt / FLIGHT_SECONDS));
      const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const mix = (a: number, b: number) => a + (b - a) * k;
      this.applyPose({
        target: from.target.clone().lerp(to.target, k),
        spherical: new THREE.Spherical(
          mix(from.spherical.radius, to.spherical.radius),
          mix(from.spherical.phi, to.spherical.phi),
          mix(from.spherical.theta, to.spherical.theta),
        ),
        offsetX: mix(from.offsetX, to.offsetX),
        offsetY: mix(from.offsetY, to.offsetY),
      });
      if (t === 1) this.flight = null;
    } else {
      this.controls.update();
    }

    if (this.heldToy) this.trackToy(time);
    else if (this.planDrag?.moved) this.trackPlan(time);

    // While only the scenery is moving, half the frames are enough.
    const lively = !this.motion.matches && time - this.lastInput < REST_MS;
    const due = lively && (this.dirty || this.moving || time - this.lastStep >= 30);
    this.animate(time, dt, due);
    if (!due && !this.dirty && !this.moving) return;
    this.dirty = false;
    this.aimSun();
    if (this.effects) {
      const open = this.view.month === null ? 0 : this.boards[this.view.month].open;
      this.effects.render(this.night.value, open);
      this.watchPace(dt);
    } else this.renderer.render(this.scene, this.camera);
  }

  /** Counts only stretches where every frame is drawn; at rest half of them are left out. */
  private watchPace(dt: number): void {
    if (!this.moving || document.hidden) return;
    this.pace.frames++;
    this.pace.time += dt;
    if (this.pace.frames < 90) return;
    if (this.pace.time / this.pace.frames > 1 / 32) this.events.slow();
    this.pace = { frames: 0, time: 0 };
  }

  private get moving(): boolean {
    return !!(this.flight || this.heldToy || this.planDrag || this.physics.busy);
  }

  private clock = 0;

  private animate(time: number, dt: number, lively: boolean): void {
    const month = this.facingMonth();
    const ease = (value: number, goal: number) => this.ease(value, goal, 4, dt);

    this.night.value = this.ease(this.night.value, this.night.goal, 3, dt);
    const night = this.night.value;
    this.sun.color.set('#fff1d6').lerp(new THREE.Color('#9db4ff'), night);
    this.sun.intensity = 2 - 1.1 * night;
    this.fill.intensity = 0.8 - 0.25 * night;
    this.scene.environmentIntensity = 0.5 - 0.25 * night;

    if (lively) {
      const step = Math.min(0.1, (time - this.lastStep) / 1000);
      this.lastStep = time;
      this.clock += step;
      this.world.time.value = this.clock;
      const overview = this.view!.month === null;
      this.sky.drive(step, this.clock, month, this.controls.target, overview ? 62 : 22);
      this.windmill.children[0].rotation.z -= step * 0.8;
      this.mixer.update(step);
      this.weather.drive(step, this.clock);
      // The puppies wag their tails in bursts.
      const wag = Math.sin(this.clock * 17) * 0.6 * Math.max(0, Math.sin(this.clock * 1.3));
      for (const tail of this.wags) tail.rotation.y = wag;
    }
    if (!this.motion.matches) this.physics.step(dt);
    this.sky.update(month, night, this.theme, ease);
    this.sky.frame(this.controls.getDistance(), this.camera.aspect);
    this.halos.update(night, this.camera, this.renderer.domElement.height);
    this.tree.update(month, this.view!.layout === 'wheel', ease);
    this.animateBoards(time, dt);
    this.placeBalloon(dt);
    this.placeWeather();
    this.notices.face(this.controls.getAzimuthalAngle());
    this.dial.face(this.controls.getAzimuthalAngle());

    const open = this.view!.month;
    this.lantern.intensity = this.ease(
      this.lantern.intensity,
      open === null ? 0 : night * 13,
      4,
      dt,
    );
    if (open !== null) {
      this.boards[open].group.localToWorld(this.lantern.position.set(0.4, 2.6, -3.6));
    }
  }

  /** The month whose season sets the mood. */
  private facingMonth(): number {
    const view = this.view!;
    if (view.month !== null || view.layout !== 'wheel') return view.month ?? view.homeMonth;
    const angle = this.controls.getAzimuthalAngle();
    return ((Math.round((angle * 6) / Math.PI) % 12) + 12) % 12;
  }

  /** Eases towards a goal and reports when it has arrived, so that idle frames cost little. */
  private ease(value: number, goal: number, rate: number, dt: number): number {
    if (value === goal) return value;
    this.dirty = true;
    if (this.motion.matches || Math.abs(goal - value) < 0.0015) return goal;
    return value + (goal - value) * (1 - Math.exp(-rate * dt));
  }

  private animateBoards(time: number, dt: number): void {
    const openMonth = this.view!.month;
    const night = this.night.value;
    const toCamera = new THREE.Quaternion();
    for (const board of this.boards) {
      const { group, position, targetPosition: goal } = board;
      const appear = time - this.startTime! > 150 + board.index * 60 ? 1 : group.scale.x;
      group.scale.setScalar(this.ease(group.scale.x, appear, 6, dt));

      const hovered = this.hovered?.month === board.index;
      const isOpen = openMonth === board.index;
      position.set(this.ease(position.x, goal.x, 6, dt), 0, this.ease(position.z, goal.z, 6, dt));
      board.hoverLift = this.ease(board.hoverLift, hovered && !isOpen ? 0.9 : 0, 10, dt);
      const opened = this.ease(board.open, isOpen ? 1 : 0, 5, dt);
      const openChanged = opened !== board.open;
      board.open = opened;
      const bob = Math.sin(this.clock * 0.7 + board.index * 1.9) * 0.1 * (1 - opened);
      group.position.set(position.x, board.hoverLift + bob, position.z);

      const turn = board.targetAngle - group.rotation.y;
      const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(shortest) > 1e-6) {
        const start = board.targetAngle - shortest;
        group.rotation.y = this.ease(start, board.targetAngle, 6, dt);
      }

      // From afar the name floats over the island and faces you; up close it stands on the page.
      toCamera.copy(group.quaternion).invert().multiply(this.camera.quaternion);
      board.sign.quaternion.slerpQuaternions(toCamera, SIGN_OPEN_TILT, opened);
      board.sign.position.set(0, 5 - 4.85 * opened, -5 + 1.45 * opened);
      board.sign.scale.setScalar(1 - 0.22 * opened);
      const color = board.signMaterial.color.set(this.theme.months[board.index]);
      color
        .lerp(new THREE.Color('#1b2333'), 0.92 * (1 - night))
        .lerp(new THREE.Color('#fff'), 0.5 * night);
      board.signMaterial.emissive.copy(color).multiplyScalar(0.55 * night);

      if (this.easeTiles(board, dt)) this.placeTiles(board);
      else if (openChanged) this.placeToys(board);
    }
  }

  private easeTiles(board: MonthBoard, dt: number): boolean {
    const hoveredDay =
      this.hovered?.month === board.index && this.view!.month === board.index
        ? this.hovered.day
        : null;
    const raised = this.raisedRange();
    const firstDay = toDayNumber(iso(this.calendar!.year, board.index, 1));
    const selected = this.selected ? toDayNumber(this.selected) : null;
    let moved = false;
    for (let day = 1; day <= board.days; day++) {
      const date = firstDay + day - 1;
      let lift = hoveredDay === day ? 0.14 : 0;
      if (selected === date) lift = 0.2;
      if (raised && date >= raised.from && date <= raised.to) lift = 0.34;
      // Float32 storage: compare stored values, or rounding would look like endless movement.
      const before = board.lift[day];
      if (Math.abs(before - lift) < 1e-6) continue;
      board.lift[day] = this.ease(before, lift, 14, dt);
      if (board.lift[day] !== before) moved = true;
    }
    return moved;
  }

  /** The days that something being dragged or typed would take. */
  private raisedRange(): { from: number; to: number } | null {
    if (this.heldToy) {
      const { day } = this.heldToy;
      return day === null ? null : { from: day, to: day };
    }
    if (this.planDrag?.moved) {
      const { occurrence, target, grabbed } = this.planDrag;
      const from = toDayNumber(occurrence.start) + target - grabbed;
      return { from, to: from + toDayNumber(occurrence.end) - toDayNumber(occurrence.start) };
    }
    return this.highlight;
  }

  /** The balloon hangs over today, and drifts back over the scenery when you come close. */
  private placeBalloon(dt: number): void {
    const { today, year } = this.calendar!;
    const now = parts(today);
    const shown = now.year === year;
    this.balloon.scale.setScalar(
      Math.max(0.001, this.ease(this.balloon.scale.x, shown ? 1 : 0.001, 5, dt)),
    );
    this.balloon.visible = this.balloon.scale.x > 0.002;
    if (!shown) return;
    const board = this.boards[now.month];
    const { x, z } = this.cellPosition(board, now.day);
    const float = 0.18 * Math.sin(this.clock * 1.1);
    this.balloon.position
      .set(x, 1.9 + float, z)
      .lerp(new THREE.Vector3(-3.6, 1.7 + float, -7), board.open);
    board.group.localToWorld(this.balloon.position);
    this.balloon.rotation.y = this.clock * 0.12;
  }

  private placeWeather(): void {
    const now = parts(this.calendar!.today);
    this.weather.object.visible = this.weather.shown && now.year === this.calendar!.year;
    if (!this.weather.object.visible) return;
    const board = this.boards[now.month];
    // High over the island from afar, and beside the month's name from close by.
    const { open } = board;
    this.weather.object.position.set(2.7 + 1.1 * open, 7 - 4.8 * open, -6 + 1.3 * open);
    board.group.localToWorld(this.weather.object.position);
    this.weather.object.quaternion.copy(board.group.quaternion);
    this.weather.object.scale.setScalar(1.7 - 1.1 * open);
  }

  /** Follows the view, so shadows are crisp up close and cover everything from afar. */
  private aimSun(): void {
    const { target } = this.controls;
    const distance = this.camera.position.distanceTo(target);
    const reach = THREE.MathUtils.clamp(distance * 0.5, 11, 40);
    this.sun.target.position.copy(target);
    // The light keeps to the viewer's left, so scenery never throws its shadow over the days.
    const offset = new THREE.Vector3(-26, 46, 16).applyAxisAngle(
      UP,
      this.controls.getAzimuthalAngle(),
    );
    this.sun.position.copy(target).add(offset);
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -reach;
    box.right = box.top = reach;
    box.near = 1;
    box.far = 130;
    box.updateProjectionMatrix();
  }

  // Pointer input

  private listen(): void {
    const canvas = this.renderer.domElement;
    const { signal } = this.abort;
    canvas.addEventListener('pointerdown', (e) => this.pointerDown(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.pointerMove(e), { signal });
    canvas.addEventListener('pointerup', (e) => this.pointerUp(e), { signal });
    canvas.addEventListener('pointercancel', () => this.cancelPress(), { signal });
    canvas.addEventListener('pointerleave', () => this.press || this.setHover(null), { signal });
    canvas.addEventListener(
      'wheel',
      () => {
        this.flight = null;
        this.stray(true);
        this.wake();
      },
      { signal, passive: true },
    );
  }

  private aimRay(x: number, y: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((x - rect.left) / rect.width) * 2 - 1,
      1 - ((y - rect.top) / rect.height) * 2,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
  }

  private pick(x: number, y: number): Hit | null {
    this.aimRay(x, y);
    let best: { board: MonthBoard; hit: THREE.Intersection } | null = null;
    for (const board of this.boards) {
      const parts = [...board.proxies, board.base, board.tiles, ...board.slabs.children];
      const [hit] = this.raycaster.intersectObjects(parts, false);
      if (hit && (!best || hit.distance < best.hit.distance)) best = { board, hit };
    }
    // From afar, the ring of months in the middle stands for the months themselves.
    if (this.view?.layout === 'wheel' && this.view.month === null) {
      const stone = this.dial.pick(this.raycaster);
      if (stone && (!best || stone.distance < best.hit.distance)) {
        return { month: stone.month, day: null, point: stone.point };
      }
    }
    if (!best) return null;
    const { board, hit } = best;
    const local = board.group.worldToLocal(hit.point.clone());
    const column = Math.round(local.x + 3);
    const row = Math.round(local.z - FIRST_ROW_Z);
    const day = row * 7 + column - board.offset + 1;
    const inside = column >= 0 && column < 7 && row >= 0 && day >= 1 && day <= board.days;
    return {
      month: board.index,
      day: inside ? day : null,
      point: hit.point,
      slab: hit.object.parent === board.slabs ? (hit.object.userData as SlabData) : undefined,
    };
  }

  /** Whether the ray of the last pick meets the notice board before anything else. */
  private overNotices(hit: Hit | null): boolean {
    if (this.view?.layout !== 'wheel') return false;
    const distance = this.notices.distanceAlong(this.raycaster);
    return distance !== null && (!hit || distance < this.camera.position.distanceTo(hit.point));
  }

  private dayNumber(hit: Hit): number | null {
    return hit.day && toDayNumber(iso(this.calendar!.year, hit.month, hit.day));
  }

  private pointerDown(event: PointerEvent): void {
    this.wake();
    if (this.press) {
      // A second finger means pinch or rotate, not a click.
      this.press.dragged = true;
      return;
    }
    if (event.button !== 0) return;
    this.press = { x: event.clientX, y: event.clientY, id: event.pointerId, dragged: false };
    const hit = this.pick(event.clientX, event.clientY);
    if (hit?.slab?.occurrence && hit.day && hit.month === this.view?.month) {
      const grabbed = this.dayNumber(hit)!;
      this.planDrag = { occurrence: hit.slab.occurrence, grabbed, target: grabbed, moved: false };
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(event.pointerId);
    }
  }

  private pointerMove(event: PointerEvent): void {
    this.lastInput = performance.now();
    this.pointer = { x: event.clientX, y: event.clientY };
    const { press, planDrag } = this;
    if (press && press.id === event.pointerId && !press.dragged) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_SLOP) {
        press.dragged = true;
        if (!planDrag) {
          this.flight = null;
          this.stray(true);
        }
      }
    }
    if (planDrag) {
      if (!press?.dragged) return;
      this.trackPlan(performance.now());
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }
    if (press || event.pointerType === 'touch') return;
    const hit = this.pick(event.clientX, event.clientY);
    if (this.overNotices(hit)) {
      this.setHover(null);
      this.renderer.domElement.style.cursor = 'pointer';
      return;
    }
    this.setHover(hit);
    this.reportHover(hit);
    const open = hit && hit.month === this.view?.month;
    this.renderer.domElement.style.cursor =
      open && hit.slab ? 'grab' : hit && (!open || hit.day) ? 'pointer' : '';
  }

  private pointerUp(event: PointerEvent): void {
    const { press, planDrag } = this;
    if (!press || press.id !== event.pointerId) return;
    this.cancelPress();
    if (planDrag?.moved) {
      const days = planDrag.target - planDrag.grabbed;
      if (days) this.events.movePlan(planDrag.occurrence, days);
      return;
    }
    if (press.dragged) return;
    const hit = this.pick(event.clientX, event.clientY);
    if (this.overNotices(hit)) return this.events.pickNotices();
    if (!hit) this.events.pickNothing();
    else if (hit.month !== this.view?.month) this.events.pickMonth(hit.month);
    else if (hit.day) {
      this.poke(hit.month, hit.day);
      this.events.pickDay(iso(this.calendar!.year, hit.month, hit.day));
    }
  }

  private cancelPress(): void {
    const preview = this.planDrag?.moved;
    this.press = null;
    this.planDrag = null;
    this.dwell = null;
    if (preview) this.rebuildSlabs();
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = '';
    this.setHover(null);
  }

  private trackPlan(time: number): void {
    const drag = this.planDrag!;
    const hit = this.pick(this.pointer.x, this.pointer.y);
    this.flyIfHeldOver(hit, time);
    const target = hit && this.dayNumber(hit);
    if (!target || target === drag.target) return;
    drag.target = target;
    drag.moved = true;
    this.rebuildSlabs();
    this.reportHover(hit);
  }

  private trackToy(time: number): void {
    const held = this.heldToy!;
    const hit = this.pick(this.pointer.x, this.pointer.y);
    this.flyIfHeldOver(hit, time);
    held.day = hit && this.dayNumber(hit);
    const distance = this.camera.position.distanceTo(this.controls.target);
    if (hit) held.object.position.copy(hit.point);
    else this.raycaster.ray.at(distance * 0.8, held.object.position);
    // About the same size on screen however far away the camera is.
    held.object.scale.setScalar(Math.max(1, distance * 0.055));
    held.object.position.y += 0.35;
    held.object.quaternion.setFromAxisAngle(UP, this.controls.getAzimuthalAngle());
    this.reportHover(hit);
    this.dirty = true;
  }

  private flyIfHeldOver(hit: Hit | null, time: number): void {
    if (!hit || hit.month === this.view!.month || this.flight) {
      this.dwell = null;
    } else if (this.dwell?.month !== hit.month) {
      this.dwell = { month: hit.month, since: time };
    } else if (time - this.dwell.since > DWELL_MS) {
      this.dwell = null;
      this.events.pickMonth(hit.month);
    }
  }

  private setHover(hit: Hit | null): void {
    this.hovered = hit;
    if (!hit) this.events.hover(null);
  }

  private reportHover(hit: Hit | null): void {
    if (!hit) return this.events.hover(null);
    const exact = this.view?.month === hit.month || this.planDrag || this.heldToy;
    this.events.hover({
      month: hit.month,
      day: exact && hit.day ? iso(this.calendar!.year, hit.month, hit.day) : null,
      ...this.pointer,
    });
  }
}

/** Everything about an occurrence that can be seen on a board. */
const looks = ({ plan, start, from, to, lane, done }: Occurrence) =>
  [plan.id, start, from, to, lane, done, plan.category, plan.time, plan.title].join('\t');

const keyOf = ({ plan, start }: Occurrence) => `${plan.id}|${start}`;
const same = (a: Occurrence, b: Occurrence) => keyOf(a) === keyOf(b);
