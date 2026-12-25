import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { IDEA_IDS, IDEAS, type GiftId, type IdeaId } from "@/lib/landing-ideas";
import { C, Kit, heartGeometry, puffyHeart } from "./kit";
import { buildBooth, buildPalm, buildPerson, buildTree, placeBuilders, type BuiltPlace } from "./places";
import { mix, Sky, smooth } from "./sky";

// The island behind the landing page. React owns the words and the choices;
// this owns one canvas, one camera and the clock. The two meet in `readScroll`
// (which section, how far through) and a few verbs below.

export const SECTIONS = ["build", "reflect", "ask", "night", "booth", "gift", "close"] as const;
export type SectionId = (typeof SECTIONS)[number];

/** Between two sections `t` runs 0 to 1; inside one, `local` does. */
export type ScrollState = { index: number; t: number; local: number };

type Shot = {
  target: THREE.Vector3;
  theta: number;
  phi: number;
  /** Half the width of what must fit on screen, in world units. */
  r: number;
  vx: number;
  vy: number;
  tod: number;
};

const TAU = Math.PI * 2;
const RING = 3.95;
const PATH = 5.4;
const BOOTH = IDEA_IDS.length;
const SLOTS = BOOTH + 1;
const GIFT_Y = 60;
const GIFT_GAP = 3.4;
const GIFT_ORDER: GiftId[] = ["magnet", "locket", "globe"];
const FOV = 34;

const slotAngle = (slot: number) => (slot / SLOTS) * TAU;
const near = (from: number, angle: number) => from + Math.atan2(Math.sin(angle - from), Math.cos(angle - from));
const onRing = (angle: number, radius: number, y = 0) => new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
const damp = (from: number, to: number, rate: number, dt: number) => mix(from, to, 1 - Math.exp(-rate * dt));

type Breathe = () => Promise<void>;
/** Hands the page its turn once 8 ms have gone, so a finger on a card never waits for the building work. */
function breather(): Breathe {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < 8) return;
    await new Promise((next) => setTimeout(next));
    since = performance.now();
  };
}

function textureOf(source: HTMLCanvasElement, width: number, height: number) {
  source.width = width;
  source.height = height;
  const texture = new THREE.CanvasTexture(source);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

type Slot = { place?: BuiltPlace; bush: THREE.Object3D; wanted: boolean; bornAt: number; leftAt: number; hopAt: number };
type Puff = { life: number; span: number; p: THREE.Vector3; v: THREE.Vector3; size: number; spin: number };
type Pose = { slot: number; tod: number; r: number; pose: number };

export class World {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 260);
  private readonly sky = new Sky();
  private readonly hemi = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly lantern = new THREE.PointLight("#ffc98a", 0, 7, 1.6);
  private readonly treeLight = new THREE.PointLight("#ffd9a0", 0, 9, 1.4);
  private readonly clay = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  private readonly light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly materials = { clay: this.clay, light: this.light };
  private readonly island = new THREE.Group();
  private readonly gifts = new THREE.Group();
  private readonly globeInside = new THREE.Group();
  private readonly slots: Slot[] = [];
  private booth!: BuiltPlace;
  private readonly couple = new THREE.Group();
  private people: ReturnType<typeof buildPerson>[] = [];
  private dust!: THREE.InstancedMesh;
  private hearts!: THREE.InstancedMesh;
  private readonly dustPool: Puff[] = [];
  private readonly heartPool: Puff[] = [];
  private readonly lanterns: { mesh: THREE.Object3D; born: number; sway: number }[] = [];
  private clouds!: THREE.InstancedMesh;
  private readonly engraving = document.createElement("canvas");
  private readonly engravingTexture = textureOf(this.engraving, 1024, 1024);
  private readonly polaroid = document.createElement("canvas");
  private readonly polaroidTexture = textureOf(this.polaroid, 820, 980);
  private readonly plate = document.createElement("canvas");
  private readonly plateTexture = textureOf(this.plate, 768, 160);
  private environment!: THREE.Texture;

  private frame = 0;
  private last = 0;
  private time = 0;
  private width = 1;
  private height = 1;
  /** How much of the height shows while a phone's browser bars do. Everything is framed for this part. */
  private showing = 1;
  private dpr = 1;
  private slowFrames = 0;
  private watched = 0;
  private began = 0;
  /** What this device could not keep up with: 0 is everything on. */
  private eased = 0;
  private sharpest = 1;
  private frames = 0;
  /** The scroll position the picture was last drawn for. Emptied when anything else in it changes. */
  private spot = "";
  private moving = false;

  private focus = 0;
  private stops: number[] = [4, 0, 1];
  private coupleAngle = -0.25;
  private walk = 0;
  private stride = 0;
  private facing = 0;
  private coupleReady = false;
  private shot: Shot | null = null;
  private giftIndex = 1;
  private giftX = GIFT_GAP;
  private giftSpin = 0;
  private words = "";
  private photo: HTMLCanvasElement | null = null;
  private globeStale = true;
  private waveUntil = 0;
  private spun = 0;
  private readonly warm = new THREE.Color("#fff0e2");
  private boothHopAt = -10;

  /** `view` is as tall as the screen with its browser bars on. The canvas runs on behind them. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly view: HTMLElement,
    private readonly readScroll: () => ScrollState,
    private reduced: boolean,
    private readonly fontFamily: string,
    private readonly skyless = false,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: skyless, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, skyless ? 0 : 1);
    this.sky.mesh.visible = !skyless;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.autoClear = false;

    this.scene.add(this.sky.mesh, this.hemi, this.sun, this.sun.target, this.lantern, this.treeLight, this.island, this.gifts);
    this.sun.castShadow = true;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.radius = 5;
    this.treeLight.position.set(0, 2.1, 0);
  }

  /** The slow part, a few milliseconds at a time. Call it once and wait for it before anything below. */
  async build() {
    const breathe = breather();
    await this.buildGround(breathe);
    this.booth = buildBooth(this.materials);
    this.placeOnRing(this.booth.group, BOOTH);
    this.island.add(this.booth.group);
    await breathe();
    for (let i = 0; i < IDEA_IDS.length; i += 1) {
      this.slots.push(this.emptySlot(i));
      await breathe();
    }

    this.people = [
      buildPerson(this.materials, { outfit: C.pink, trim: C.white, hair: "#5a3436", skin: "#f3bd9c", bun: true }),
      buildPerson(this.materials, { outfit: C.blue, trim: C.sun, hair: "#2f2430", skin: "#a96f4f", bun: false }),
    ];
    this.people.forEach(({ group }, i) => {
      group.position.x = i ? 0.3 : -0.3;
      this.couple.add(group);
    });
    this.couple.scale.setScalar(0.95);
    this.island.add(this.couple);
    await breathe();

    const puffMaterial = new THREE.MeshStandardMaterial({ color: "#fff6ee", roughness: 1 });
    this.dust = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8), puffMaterial, 24);
    const heartMaterial = new THREE.MeshStandardMaterial({ color: C.rose, roughness: 0.5, emissive: C.pink, emissiveIntensity: 0.35 });
    this.hearts = new THREE.InstancedMesh(heartGeometry(0.3, 0.09, 8), heartMaterial, 48);
    for (const mesh of [this.dust, this.hearts]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
    }

    const cloudMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, emissive: "#ffffff", emissiveIntensity: 0.12 });
    this.clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), cloudMaterial, 90);
    this.clouds.frustumCulled = false;
    this.clouds.visible = !this.skyless;
    this.scene.add(this.clouds);
    this.layClouds();
    await breathe();

    // Last, because it is the longest single step and only the keepsakes reflect it.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();
    await breathe();
    this.buildGifts();
    this.setEngraving("");

    this.resize();
    await breathe();
    // The graphics chip gets its programs ready on the side instead of during the first picture.
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  // ——— Verbs for React ———

  start() {
    this.last = performance.now();
    this.began = this.last;
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      // With Reduce Motion on, nothing moves unless the visitor moves it, so a
      // finished picture is left alone. Once a second is in case the browser lost it.
      const { index, t, local } = this.readScroll();
      const spot = [index, t, local, this.spun].join();
      const moved = !this.reduced || spot !== this.spot;
      const steady = moved && this.moving;
      this.moving = moved;
      if (now - this.last <= (moved ? (this.eased < 5 ? 0 : 125) : 1000)) return;
      this.spot = spot;
      this.tick(now, steady);
    };
    this.frame = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      for (const one of Array.isArray(material) ? material : material ? [material] : []) one.dispose();
    });
    this.environment.dispose();
    for (const one of [this.engravingTexture, this.polaroidTexture, this.plateTexture]) one.dispose();
    this.renderer.dispose();
  }

  setReduced(reduced: boolean) {
    this.reduced = reduced;
    this.spot = "";
  }

  resize() {
    const { clientWidth, clientHeight } = this.canvas;
    this.width = Math.max(1, clientWidth);
    this.height = Math.max(1, clientHeight);
    this.showing = Math.min(this.height, this.view.clientHeight || this.height);
    this.spot = "";
    const phone = this.width < 760;
    this.sharpest = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.75);
    this.dpr = this.sharpness();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    const shadow = phone ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== shadow) {
      this.sun.shadow.mapSize.set(shadow, shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.settleIn();
  }

  /** Which ideas stand on the island. `focus` is walked to. */
  setPlaces(ids: readonly IdeaId[], focus?: IdeaId) {
    this.spot = "";
    IDEA_IDS.forEach((id, i) => {
      const slot = this.slots[i];
      const wanted = ids.includes(id);
      if (wanted === slot.wanted) return;
      slot.wanted = wanted;
      this.globeStale = true;
      if (wanted) {
        slot.bornAt = this.time;
        slot.leftAt = 0;
        if (!slot.place) {
          slot.place = placeBuilders[id](this.materials);
          this.placeOnRing(slot.place.group, i);
          this.island.add(slot.place.group);
        }
        slot.place.group.visible = true;
        this.puffAt(onRing(slotAngle(i), RING, 0.1), 0.42);
      } else {
        slot.leftAt = this.time;
      }
    });
    if (focus) {
      this.focus = near(this.focus, slotAngle(IDEA_IDS.indexOf(focus)));
      this.waveUntil = this.time + 2.4;
    }
  }

  setStops(ids: readonly IdeaId[]) {
    this.stops = ids.map((id) => IDEA_IDS.indexOf(id));
    this.spot = "";
  }

  /** Hearts from wherever the couple is standing. */
  celebrate() {
    if (this.reduced) return;
    const at = this.couple.getWorldPosition(new THREE.Vector3());
    this.waveUntil = this.time + 3.5;
    for (let i = 0; i < 40; i += 1) {
      this.spawn(this.heartPool, 48, {
        life: 0,
        span: 1.6 + Math.random() * 1.4,
        p: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8)),
        v: new THREE.Vector3((Math.random() - 0.5) * 2.6, 2 + Math.random() * 2.6, (Math.random() - 0.5) * 2.6),
        size: 0.5 + Math.random() * 0.8,
        spin: (Math.random() - 0.5) * 6,
      });
    }
  }

  /** One paper lantern lifts off for each thing they remember. */
  releaseLantern() {
    const kit = new Kit();
    kit.pill(0.26, 0.24, C.lamp, {}, true);
    kit.tube(0.2, 0.2, 0.05, C.orange, { p: [0, -0.36, 0] }, true);
    const mesh = kit.build(this.clay, this.light);
    const a = this.coupleAngle + (Math.random() - 0.5);
    mesh.position.copy(onRing(a, PATH - 0.6, 1));
    this.island.add(mesh);
    this.lanterns.push({ mesh, born: this.time, sway: Math.random() * TAU });
    this.spot = "";
  }

  /** Dragging sideways turns the island, in radians. */
  spin(by: number) {
    this.spun += by;
  }

  /** A tap at a spot on the canvas. Buildings hop; the couple gets hearts. */
  tap(x: number, y: number): IdeaId | "couple" | "booth" | null {
    if (!this.island.visible) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera);
    const targets: [IdeaId | "couple" | "booth", THREE.Object3D][] = [["couple", this.couple], ["booth", this.booth.group]];
    this.slots.forEach((slot, i) => {
      if (slot.wanted && slot.place) targets.push([IDEA_IDS[i], slot.place.group]);
    });
    let best: { id: IdeaId | "couple" | "booth"; distance: number } | null = null;
    for (const [id, object] of targets) {
      const hit = ray.intersectObject(object, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { id, distance: hit.distance };
    }
    if (!best) return null;
    if (best.id === "couple") this.celebrate();
    else if (best.id === "booth") this.boothHopAt = this.time;
    else this.slots[IDEA_IDS.indexOf(best.id)].hopAt = this.time;
    return best.id;
  }

  setGift(id: GiftId) {
    this.giftIndex = GIFT_ORDER.indexOf(id);
    this.giftSpin = this.time;
    this.spot = "";
  }

  setEngraving(words: string) {
    this.words = words;
    this.drawEngraving();
  }

  /** The frame that goes on the magnet. */
  setPhoto(photo: HTMLCanvasElement | null) {
    this.photo = photo;
    this.drawEngraving();
  }

  /** Four square frames from the night this visitor planned. */
  takePhotos(size = 420): HTMLCanvasElement[] {
    const poses: Pose[] = [
      { slot: this.stops[0], tod: 0.3, r: 1.42, pose: 0 },
      { slot: this.stops[1], tod: 0.46, r: 1.2, pose: 1 },
      { slot: this.stops[2], tod: 0.7, r: 1.42, pose: 2 },
      { slot: BOOTH, tod: 0.74, r: 0.98, pose: 3 },
    ];
    const kept = this.keep();
    this.settle();
    const shots = poses.map((pose) => {
      const angle = slotAngle(pose.slot);
      this.posePeople(pose.pose);
      this.placeCouple(angle, PATH - 0.5, angle);
      const target = onRing(angle, PATH - 0.7, pose.pose === 3 ? 0.72 : 0.92);
      return this.capture({ target, theta: angle + [0.16, -0.14, 0.12, 0][pose.pose], phi: 0.1, r: pose.r, vx: 0, vy: 0, tod: pose.tod }, size);
    });
    this.restore(kept);
    return shots;
  }

  /** The finished island, for sharing. */
  takeIsland(size = 1080): HTMLCanvasElement {
    const kept = this.keep();
    this.settle();
    this.placeCouple(this.focus, PATH, this.focus);
    const picture = this.capture({ target: new THREE.Vector3(0, 0.6, 0), theta: this.focus, phi: 0.46, r: 8.1, vx: 0, vy: 0.04, tod: 0.3 }, size);
    this.restore(kept);
    return picture;
  }

  // ——— Building ———

  private placeOnRing(object: THREE.Object3D, slot: number) {
    const a = slotAngle(slot);
    object.position.copy(onRing(a, RING));
    object.rotation.y = a;
  }

  private emptySlot(slot: number): Slot {
    const kit = new Kit();
    const wobble = (n: number) => Math.sin(slot * 12.9 + n * 78.2) * 0.5 + 0.5;
    for (let i = 0; i < 3; i += 1) {
      const x = -0.55 + i * 0.52;
      const r = 0.24 + wobble(i) * 0.14;
      kit.add(new THREE.IcosahedronGeometry(r, 2), i % 2 ? C.leaf : C.leafDeep, { p: [x, r * 0.6, wobble(i + 3) * 0.5 - 0.3], s: [1, 0.85, 1] });
    }
    for (let i = 0; i < 6; i += 1) {
      const color = [C.pink, C.sun, C.white][i % 3];
      kit.ball(0.055, color, { p: [-0.8 + wobble(i + 9) * 1.6, 0.13, 0.15 + wobble(i + 19) * 0.6] });
      kit.tube(0.01, 0.01, 0.12, C.leafDeep, { p: [-0.8 + wobble(i + 9) * 1.6, 0.06, 0.15 + wobble(i + 19) * 0.6] }, false, 5);
    }
    const bush = kit.build(this.clay, this.light);
    this.placeOnRing(bush, slot);
    this.island.add(bush);
    return { bush, wanted: false, bornAt: 0, leftAt: 0, hopAt: -10 };
  }

  private async buildGround(breathe: Breathe) {
    const kit = new Kit();
    const profile = [[0, 0], [5.6, 0], [6.35, -0.06], [6.72, -0.24], [6.84, -0.52], [6.7, -0.82], [6.2, -1.0]].map(([x, y]) => new THREE.Vector2(x, y));
    kit.add(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(30).reverse(), 72), C.grass);
    await breathe();
    const rock = new THREE.SphereGeometry(6.5, 56, 26, 0, TAU, Math.PI / 2, Math.PI / 2);
    const position = rock.attributes.position;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const a = Math.atan2(x, z);
      const depth = -y / 6.5;
      const lump = 1 + depth * (0.13 * Math.sin(a * 5 + depth * 5) + 0.09 * Math.sin(a * 9 - depth * 9) + 0.05 * Math.sin(a * 17));
      const taper = 1 - depth * 0.34;
      position.setXYZ(i, x * lump * taper, y * 0.72 * (1 + 0.08 * Math.sin(a * 3)), z * lump * taper);
    }
    rock.computeVertexNormals();
    kit.add(rock, C.rock, { p: [0, -0.7, 0] });
    await breathe();
    // The path everyone walks, with stepping stones in to the tree
    kit.add(new THREE.TorusGeometry(PATH, 0.44, 10, 90), C.path, { r: [Math.PI / 2, 0, 0], s: [1, 1, 0.1] });
    kit.tube(1.9, 1.95, 0.05, C.path, { p: [0, 0.02, 0] }, false, 48);
    for (let i = 0; i < SLOTS; i += 1) {
      const a = slotAngle(i + 0.5);
      for (const r of [2.35, 3.05, 3.75, 4.45]) kit.tube(0.19, 0.21, 0.05, C.path, { p: [Math.sin(a) * r + Math.sin(r * 9) * 0.07, 0.025, Math.cos(a) * r] }, false, 14);
      await breathe();
    }
    // Edge flowers and pebbles
    for (let i = 0; i < 70; i += 1) {
      const a = i * 2.39996;
      const r = 6.02 + Math.sin(i * 7.3) * 0.2;
      const p: [number, number, number] = [Math.sin(a) * r, 0.05, Math.cos(a) * r];
      if (i % 4 === 0) kit.ball(0.13 + (i % 3) * 0.04, C.leaf, { p, s: [1, 0.8, 1] });
      else if (i % 7 === 0) kit.ball(0.11, C.cream, { p, s: [1.2, 0.6, 1] });
      else kit.ball(0.055, [C.pink, C.white, C.sun, C.lavender][i % 4], { p: [p[0], 0.1, p[2]] });
      await breathe();
    }
    // Bench under the tree
    kit.box(1.0, 0.07, 0.34, C.wood, { p: [0, 0.36, 1.25] }, 0.03);
    kit.box(1.0, 0.24, 0.06, C.wood, { p: [0, 0.6, 1.08], r: [-0.12, 0, 0] }, 0.03);
    for (const x of [-0.38, 0.38]) kit.box(0.07, 0.34, 0.28, C.ink, { p: [x, 0.17, 1.25] }, 0.02);
    // Lamp posts around the plaza, strung together
    const posts = 6;
    for (let i = 0; i < posts; i += 1) {
      const a = (i / posts) * TAU + 0.3;
      const b = ((i + 1) / posts) * TAU + 0.3;
      const from = onRing(a, 2.3, 1.78);
      const to = onRing(b, 2.3, 1.78);
      kit.tube(0.035, 0.05, 1.8, C.woodDeep, { p: [from.x, 0.9, from.z] }, false, 8);
      kit.ball(0.12, C.lamp, { p: [from.x, 1.86, from.z] }, true);
      for (let j = 1; j < 7; j += 1) {
        const p = from.clone().lerp(to, j / 7);
        p.y -= Math.sin((j / 7) * Math.PI) * 0.34;
        kit.ball(0.05, [C.lamp, C.neon, C.aqua][j % 3], { p: [p.x, p.y, p.z] }, true);
      }
      await breathe();
    }
    this.island.add(kit.build(this.clay, this.light));
    await breathe();
    this.island.add(buildTree(this.materials));
    await breathe();
    for (const [at, height, lean] of [[0.5, 3.3, 0.5], [2.5, 2.7, -0.4], [4.5, 3.6, 0.45], [6.5, 2.9, -0.5], [7.5, 2.4, 0.3]]) {
      const palm = buildPalm(this.materials, height, lean);
      palm.position.copy(onRing(slotAngle(at), 2.95));
      palm.rotation.y = slotAngle(at);
      this.island.add(palm);
      await breathe();
    }
  }

  private layClouds() {
    const node = new THREE.Object3D();
    let n = 0;
    // x, y, size: a big puff in the middle, smaller ones slumping to a flat base
    const puffs = [[0, 0.34, 1.08], [-0.98, 0.1, 0.78], [0.94, 0.16, 0.84], [-1.72, -0.1, 0.48], [1.72, -0.06, 0.56], [0.42, 0.62, 0.66]];
    const cloud = (x: number, y: number, z: number, size: number, seed: number) => {
      // Lies along the ring, so it is always seen side on.
      const turn = Math.atan2(x, z);
      const flip = seed % 2 ? 1 : -1;
      for (const [across, up, r] of puffs) {
        const jitter = Math.sin(seed * 31.7 + across * 12.3) * 0.12;
        const along = across * size * flip;
        node.position.set(x + Math.cos(turn) * along, y + (up + jitter * 0.4) * size, z - Math.sin(turn) * along);
        node.scale.set(1, 0.82, 0.9).multiplyScalar(size * (r + jitter));
        node.rotation.y = turn;
        node.updateMatrix();
        this.clouds.setMatrixAt(n, node.matrix);
        n += 1;
      }
    };
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU + 0.35;
      const r = 9.5 + (i % 3) * 2.2;
      cloud(Math.sin(a) * r, -4.8 - (i % 3) * 1.3, Math.cos(a) * r, 0.92 + (i % 2) * 0.34, i);
    }
    // A thin layer to rise through on the way up to the keepsake.
    for (let i = 0; i < 7; i += 1) cloud(Math.sin(i * 2.1) * 9, 24 + i * 1.6, Math.cos(i * 2.1) * 7, 1.5, i + 20);
    this.clouds.count = n;
    this.clouds.instanceMatrix.needsUpdate = true;
  }

  private buildGifts() {
    this.gifts.position.y = GIFT_Y;
    const metal = (color: string, roughness = 0.2) =>
      new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, envMap: this.environment, envMapIntensity: 1.25, clearcoat: 0.4, clearcoatRoughness: 0.2 });

    // Magnet: one instant photo, thick and glossy
    const magnet = new THREE.Group();
    const cardMaterial = new THREE.MeshPhysicalMaterial({ color: "#fffdfa", roughness: 0.38, clearcoat: 0.6, envMap: this.environment, envMapIntensity: 0.5 });
    const card = new THREE.Mesh(new RoundedBoxGeometry(1.46, 1.74, 0.11, 4, 0.05), cardMaterial);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.673),
      new THREE.MeshPhysicalMaterial({ map: this.polaroidTexture, roughness: 0.3, clearcoat: 0.7, envMap: this.environment, envMapIntensity: 0.35 }),
    );
    face.position.z = 0.0565;
    magnet.add(card, face);

    // Heart: engraved on the front, on a chain that runs off the top
    const locket = new THREE.Group();
    const heart = puffyHeart(1.86, 0.27);
    const gold = metal("#f2bd6a", 0.2);
    gold.map = this.engravingTexture;
    gold.bumpMap = this.engravingTexture;
    gold.bumpScale = 5;
    const plain = metal("#f0bd70", 0.2);
    locket.add(new THREE.Mesh(heart, gold));
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 12, 28), plain);
    bail.position.set(0, 0.56, 0);
    bail.rotation.y = Math.PI / 2;
    locket.add(bail);
    const links = 34;
    const chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.052, 0.015, 8, 16), plain, links * 2);
    const node = new THREE.Object3D();
    for (let i = 0; i < links; i += 1) {
      for (const side of [-1, 1]) {
        const s = i / links;
        node.position.set(side * (0.03 + s * 1.05 + Math.sin(s * 2) * 0.12), 0.64 + s * 2.6, 0);
        node.rotation.set(i % 2 ? Math.PI / 2 : 0, 0, side * -0.42);
        node.scale.set(0.8, 1.25, 1);
        node.updateMatrix();
        chain.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), node.matrix);
      }
    }
    chain.frustumCulled = false;
    locket.add(chain);

    // Globe: the visitor's own island under glass
    const globe = new THREE.Group();
    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(0.98, 48, 32),
      new THREE.MeshPhysicalMaterial({ color: "#ffffff", transparent: true, opacity: 0.16, roughness: 0.02, envMap: this.environment, envMapIntensity: 1.6, specularIntensity: 1, clearcoat: 1, depthWrite: false }),
    );
    glass.position.y = 0.3;
    glass.renderOrder = 5;
    const base = new Kit();
    base.tube(0.74, 0.92, 0.42, C.rose, { p: [0, -0.73, 0] }, false, 56);
    base.tube(0.96, 0.98, 0.09, "#cf3b72", { p: [0, -0.95, 0] }, false, 56);
    const baseMesh = base.build(this.clay, this.light);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.045, 14, 64), plain);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.51;
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.83, 0.9, 0.22, 40, 1, true, -0.62, 1.24),
      new THREE.MeshPhysicalMaterial({ map: this.plateTexture, metalness: 0.9, roughness: 0.3, envMap: this.environment, envMapIntensity: 1.3 }),
    );
    plate.position.y = -0.74;
    this.globeInside.scale.setScalar(0.104);
    this.globeInside.position.y = -0.06;
    const flakes = new Float32Array(150 * 3);
    for (let i = 0; i < 150; i += 1) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(0.9 * Math.cbrt(Math.random()));
      flakes.set([v.x, v.y + 0.3, v.z], i * 3);
    }
    const flakeGeometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(flakes, 3));
    const snow = new THREE.Points(flakeGeometry, new THREE.PointsMaterial({ color: "#ffffff", size: 0.026, transparent: true, opacity: 0.95 }));
    snow.name = "snow";
    globe.add(baseMesh, collar, plate, this.globeInside, snow, glass);

    [magnet, locket, globe].forEach((gift, i) => {
      gift.position.x = i * GIFT_GAP;
      this.gifts.add(gift);
    });
  }

  private fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight = 800) {
    let px = size;
    do {
      ctx.font = `${weight} ${px}px ${this.fontFamily}`;
      px -= 4;
    } while (ctx.measureText(text).width > maxWidth && px > 24);
  }

  private drawEngraving() {
    this.spot = "";
    const words = this.words.trim() || "you + me";
    const e = this.engraving.getContext("2d")!;
    e.fillStyle = "#ffffff";
    e.fillRect(0, 0, 1024, 1024);
    e.fillStyle = "#6b3f1d";
    e.textAlign = "center";
    e.textBaseline = "middle";
    this.fitText(e, words, 600, 150);
    e.fillText(words, 512, 455);
    e.lineWidth = 7;
    e.lineCap = "round";
    e.strokeStyle = "#8a5a2c";
    e.beginPath();
    e.moveTo(430, 575);
    e.quadraticCurveTo(512, 615, 594, 575);
    e.stroke();
    this.engravingTexture.needsUpdate = true;

    const p = this.polaroid.getContext("2d")!;
    p.fillStyle = "#fffdfa";
    p.fillRect(0, 0, 820, 980);
    if (this.photo) p.drawImage(this.photo, 50, 50, 720, 720);
    else {
      p.fillStyle = "#ffd6e8";
      p.fillRect(50, 50, 720, 720);
    }
    p.fillStyle = C.ink;
    p.textAlign = "center";
    p.textBaseline = "middle";
    this.fitText(p, words, 700, 92);
    p.fillText(words, 410, 876);
    this.polaroidTexture.needsUpdate = true;

    const n = this.plate.getContext("2d")!;
    n.fillStyle = "#f4c97f";
    n.fillRect(0, 0, 768, 160);
    n.fillStyle = "#5b3416";
    n.textAlign = "center";
    n.textBaseline = "middle";
    this.fitText(n, words, 690, 96);
    n.fillText(words, 384, 86);
    this.plateTexture.needsUpdate = true;
  }

  // ——— Each frame ———

  /** `steady` is false after a rest, when the time since the last picture says nothing about speed. */
  private tick(now: number, steady: boolean) {
    const dt = Math.min(this.reduced ? 1 : 0.1, (now - this.last) / 1000);
    if (steady) this.adapt(now - this.last);
    this.last = now;
    this.time += dt;

    const scroll = this.readScroll();
    const goal = this.direct(scroll, dt);
    if (this.reduced) this.shot = goal;
    else {
      // The first look: down from the clouds, turning in to the island.
      this.shot ??= { ...goal, r: goal.r * 1.9, phi: goal.phi + 0.5, theta: goal.theta - 1.5 };
      const s = this.shot;
      const settled = smooth(0.4, 2.2, this.time);
      const k = mix(1.5, scroll.index === 3 && scroll.t === 0 ? 7 : 5.5, settled);
      s.target.lerp(goal.target, 1 - Math.exp(-k * dt));
      s.theta = damp(s.theta, goal.theta, k * 0.8, dt);
      s.phi = damp(s.phi, goal.phi, k, dt);
      s.r = damp(s.r, goal.r, k, dt);
      s.vx = damp(s.vx, goal.vx, k, dt);
      s.vy = damp(s.vy, goal.vy, k, dt);
      s.tod = damp(s.tod, goal.tod, k, dt);
    }

    this.animatePlaces();
    this.animatePeople(dt);
    this.animatePuffs(dt);
    this.animateLanterns();
    this.animateGifts(dt);
    this.aim(this.shot, this.width, this.showing, this.height);
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
  }

  /** Where the couple and the camera want to be for this scroll position. */
  private direct({ index, t, local }: ScrollState, dt: number): Shot {
    const wide = this.width >= 1024;
    // Small phones: less sky to spare, so the island moves out from under the words.
    const short = !wide && this.showing < 700;
    const stop = this.stops;
    const askAngle = near(this.focus, slotAngle(stop[0]) - 0.42);
    const s0 = near(askAngle, slotAngle(stop[0]));
    const s1 = near(s0, slotAngle(stop[1]));
    const s2 = near(s1, slotAngle(stop[2]));
    const boothAngle = near(s2, slotAngle(BOOTH));
    // The way to a scene ends at its start, however far down this one goes.
    const inside = (id: SectionId) => (SECTIONS[index] === id ? local : 0);
    const read = inside("reflect");
    const passed = inside("night");
    const legOne = smooth(0.2, 0.4, passed);
    const legTwo = smooth(0.6, 0.8, passed);
    const nightAngle = legTwo > 0 ? mix(s1, s2, legTwo) : mix(s0, s1, legOne);
    const moving = Math.sin(legOne * Math.PI) + Math.sin(legTwo * Math.PI);
    const idle = this.reduced ? 0 : Math.sin(this.time * 0.16) * 0.1;
    // Close up, the couple has to face the camera, so the turn unwinds.
    const free = index < 2 || index === SECTIONS.length - 1;
    if (!free) this.spun = this.reduced ? 0 : damp(this.spun, 0, 3, dt);
    const spun = this.spun;

    const couple = [this.focus, this.focus, askAngle, nightAngle, boothAngle, boothAngle, boothAngle];
    const shotFor = (i: number): Shot => {
      switch (SECTIONS[i]) {
        case "build":
          return { target: new THREE.Vector3(0, 0.7, 0), theta: this.focus + idle + spun, phi: 0.4, r: wide ? 8.2 : short ? 9.4 : 7.35, vx: wide ? 0.2 : 0, vy: wide ? 0.05 : short ? -0.07 : -0.03, tod: 0.02 };
        case "reflect":
          return { target: new THREE.Vector3(0, 0.6, 0), theta: this.focus + 0.75 + (this.reduced ? 0 : read * 1.3) + idle * 2 + spun, phi: 0.62, r: wide ? 9.2 : mix(8.6, 10.4, read), vx: wide ? -0.22 : 0, vy: wide ? 0.02 : mix(-0.27, -0.33, read), tod: 0.24 };
        case "ask":
          return { target: onRing(askAngle, PATH - 0.35, 0.72), theta: askAngle + 0.12 + idle, phi: 0.12, r: wide ? 2.7 : short ? 2.2 : 1.75, vx: wide ? 0.2 : 0, vy: wide ? 0.12 : short ? -0.345 : -0.31, tod: 0.4 };
        case "night": {
          const far = moving * 1.5;
          return { target: onRing(nightAngle, PATH - 0.95 - moving * 0.4, 1.12), theta: nightAngle + 0.1 + idle * 0.6, phi: 0.17 + moving * 0.07, r: (wide ? 3.5 : short ? 2.7 : 2.35) + far, vx: wide ? 0.17 : 0, vy: wide ? 0.08 : short ? -0.15 : -0.06, tod: mix(0.42, 0.76, smooth(0.12, 0.92, passed)) };
        }
        case "booth":
          return { target: onRing(boothAngle, RING + 0.3, 1.0), theta: boothAngle - 0.14 + idle * 0.5, phi: 0.12, r: wide ? 3.2 : 2.35, vx: wide ? 0.24 : 0, vy: wide ? 0.1 : -0.19, tod: 0.8 };
        case "gift":
          return { target: new THREE.Vector3(this.giftX, GIFT_Y - 0.05, 0), theta: near(boothAngle, 0), phi: 0.05, r: wide ? 2.4 : 2.1, vx: wide ? 0.2 : 0, vy: wide ? 0.02 : -0.19, tod: 0.82 };
        default:
          return { target: new THREE.Vector3(0, 0.7, 0), theta: boothAngle - 0.6 + idle * 2 + spun, phi: 0.36, r: wide ? 8.6 : 7.7, vx: wide ? 0.2 : 0, vy: wide ? 0.05 : short ? 0.29 : 0.17, tod: 1 };
      }
    };

    this.giftX = this.reduced ? this.giftIndex * GIFT_GAP : damp(this.giftX, this.giftIndex * GIFT_GAP, 6, dt);
    const next = Math.min(index + 1, SECTIONS.length - 1);
    const e = this.reduced ? (t > 0.5 ? 1 : 0) : smooth(0, 1, t);

    // The couple walks; it never teleports.
    const wanted = mix(couple[index], couple[next], e);
    const before = this.coupleAngle;
    if (!this.coupleReady || this.reduced) {
      this.coupleAngle = wanted;
      this.coupleReady = true;
    } else {
      const step = damp(before, wanted, 4.5, dt) - before;
      this.coupleAngle = before + THREE.MathUtils.clamp(step, -2.8 * dt, 2.8 * dt);
    }
    const speed = dt > 0 ? (this.coupleAngle - before) / dt : 0;
    this.walk = this.reduced ? 0 : damp(this.walk, Math.min(1, Math.abs(speed) * 3.4), 9, dt);
    this.stride += Math.abs(this.coupleAngle - before) * PATH * 4.6;
    const forward = Math.abs(speed) > 0.05 ? Math.sign(speed) * 1.25 : 0;
    this.facing = this.reduced ? 0 : damp(this.facing, forward, 7, dt);

    const a = shotFor(index);
    if (e === 0) return a;
    const b = shotFor(next);
    const climb = SECTIONS[index] === "booth" || SECTIONS[index] === "gift";
    return {
      target: a.target.clone().lerp(b.target, climb ? e * e * (3 - 2 * e) : e),
      theta: mix(a.theta, b.theta, e),
      phi: mix(a.phi, b.phi, e),
      r: Math.exp(mix(Math.log(a.r), Math.log(b.r), e)) + (climb ? Math.sin(e * Math.PI) * 3 : 0),
      vx: mix(a.vx, b.vx, e),
      vy: mix(a.vy, b.vy, e),
      tod: mix(a.tod, b.tod, e),
    };
  }

  /** Frames the shot in `width` by `height`. A canvas that is taller, `full`, just shows more below. */
  private aim(shot: Shot, width: number, height: number, full = height) {
    const aspect = width / height;
    const halfV = (FOV * Math.PI) / 360;
    const half = Math.atan(Math.tan(halfV) * Math.min(aspect, 1));
    const distance = shot.r / Math.tan(half);
    const flat = Math.cos(shot.phi) * distance;
    const camera = this.camera;
    camera.aspect = aspect;
    camera.position.set(shot.target.x + Math.sin(shot.theta) * flat, shot.target.y + Math.sin(shot.phi) * distance, shot.target.z + Math.cos(shot.theta) * flat);
    camera.lookAt(shot.target);
    camera.setViewOffset(width, height, -shot.vx * width, -shot.vy * height, width, full);
    camera.near = Math.max(0.3, distance - 40);
    camera.far = distance + 90;
    camera.updateProjectionMatrix();

    this.sky.set(shot.tod, this.reduced ? 0 : this.time, width / full, shot.theta * 0.35, shot.target.y * 0.02);
    const night = this.sky.night;
    this.hemi.color.copy(this.sky.ambientColor);
    this.hemi.groundColor.copy(this.sky.groundColor);
    this.hemi.intensity = this.sky.fill;
    this.sun.color.copy(this.sky.lightColor);
    this.sun.intensity = this.sky.power;
    // Up with the keepsakes it's a shop window: brighter and warmer than the night below.
    const shop = smooth(24, 52, shot.target.y);
    this.hemi.intensity *= 1 + shop * 1.5;
    this.hemi.color.lerp(this.warm, shop * 0.8);
    this.sun.intensity += shop * 1.7;
    this.sun.color.lerp(this.warm, shop * 0.8);
    const a = shot.theta + 0.75;
    const high = shot.target.y > 30;
    const centre = high ? shot.target : new THREE.Vector3(0, 0, 0);
    this.sun.target.position.copy(centre);
    this.sun.position.set(centre.x + Math.sin(a) * 16, centre.y + 15, centre.z + Math.cos(a) * 16);
    const reach = 8.6;
    const box = this.sun.shadow.camera;
    if (box.right !== reach) {
      Object.assign(box, { left: -reach, right: reach, top: reach, bottom: -reach, near: 4, far: 46 });
      box.updateProjectionMatrix();
    }
    // Low and in front, so faces stay lit after dark.
    this.lantern.intensity = night * 6.5;
    this.lantern.position.copy(this.couple.position).multiplyScalar(1.34).setY(0.8);
    this.treeLight.intensity = night * 12;
    this.light.color.setScalar(mix(0.96, 1.18, night));
    this.gifts.visible = shot.target.y > 20;
    this.island.visible = shot.target.y < 45;
  }

  private animatePlaces() {
    const hop = (at: number) => {
      const u = this.time - at;
      return this.reduced || u > 1.2 ? 0 : 0.2 * Math.exp(-4.5 * u) * Math.sin(14 * u);
    };
    const b = hop(this.boothHopAt);
    this.booth.group.scale.set(1 - b * 0.5, 1 + b, 1 - b * 0.5);
    this.slots.forEach((slot) => {
      const { place, bush } = slot;
      let room = 0;
      if (place?.group.visible) {
        const age = this.time - slot.bornAt;
        if (slot.wanted) {
          const fall = Math.min(1, age / 0.42);
          const u = Math.max(0, age - 0.42);
          const landed = this.reduced ? 0 : 0.24 * Math.exp(-5.5 * u) * Math.cos(15 * u) * (age > 0.42 ? 1 : 0);
          const squash = landed - hop(slot.hopAt);
          place.group.position.y = this.reduced ? 0 : 7 * (1 - fall * fall);
          place.group.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
          room = this.reduced ? 1 : fall;
        } else {
          const gone = this.reduced ? 1 : Math.min(1, (this.time - slot.leftAt) / 0.3);
          place.group.scale.setScalar(Math.max(0.001, 1 - gone));
          room = 1 - gone;
          if (gone >= 1) place.group.visible = false;
        }
        place.tick?.(this.reduced ? 0 : this.time, this.sky.night);
      }
      bush.scale.setScalar(Math.max(0.001, 1 - room));
    });
  }

  private placeCouple(angle: number, radius: number, facing: number) {
    this.couple.position.copy(onRing(angle, radius, 0.05));
    this.couple.rotation.y = facing;
  }

  private animatePeople(dt: number) {
    void dt;
    this.placeCouple(this.coupleAngle, PATH, this.coupleAngle + this.facing);
    const waving = this.time < this.waveUntil && !this.reduced;
    this.people.forEach((person, i) => {
      const phase = this.stride + i * 0.9;
      const swing = Math.sin(phase) * 0.75 * this.walk;
      person.legs[0].rotation.x = swing;
      person.legs[1].rotation.x = -swing;
      const breathe = this.reduced ? 0 : Math.sin(this.time * 2.1 + i * 1.7) * 0.012;
      const hop = waving ? Math.abs(Math.sin(this.time * 7 + i)) * 0.12 : 0;
      person.group.position.set(i ? 0.29 : -0.29, Math.abs(Math.cos(phase)) * 0.05 * this.walk + hop, 0);
      person.group.rotation.set(0, i ? -0.12 : 0.12, Math.sin(phase) * 0.045 * this.walk + (i ? 0.05 : -0.05) * (1 - this.walk));
      person.body.scale.y = 1 + breathe;
      const side = [-1, 1];
      person.arms.forEach((arm, j) => {
        const inner = j !== i;
        const up = waving && !inner ? 2.5 + Math.sin(this.time * 11) * 0.3 : inner ? 0.62 : 0.3;
        arm.rotation.z = this.reduced ? side[j] * up : damp(arm.rotation.z, side[j] * up, 12, Math.max(dt, 0.001));
        arm.rotation.x = inner ? 0 : -swing * 0.8;
      });
    });
  }

  /** Fixed poses for the photo booth. */
  private posePeople(pose: number) {
    const set = (i: number, lean: number, turn: number, outer: number, inner: number, lift = 0) => {
      const person = this.people[i];
      person.group.position.set((i ? 1 : -1) * (pose === 3 ? 0.225 : 0.25), lift, 0);
      person.group.rotation.set(0, turn, lean);
      person.legs.forEach((leg) => (leg.rotation.x = 0));
      person.body.scale.y = 1;
      person.arms.forEach((arm, j) => {
        arm.rotation.x = 0;
        arm.rotation.z = (j ? 1 : -1) * (j !== i ? inner : outer);
      });
    };
    if (pose === 0) { set(0, -0.08, 0.1, 2.6, 0.8); set(1, 0.08, -0.1, 0.5, 0.8); }
    if (pose === 1) { set(0, 0, 0, 2.8, 2.7, 0.14); set(1, 0, 0, 2.8, 2.7, 0.2); }
    if (pose === 2) { set(0, -0.1, 0.95, 0.4, 0.9); set(1, 0.05, 0.1, 0.4, 0.9); }
    if (pose === 3) { set(0, -0.14, 0.1, 2.3, 0.7); set(1, 0.14, -0.1, 2.3, 0.7); }
  }

  private spawn(pool: Puff[], max: number, puff: Puff) {
    if (pool.length >= max) pool.shift();
    pool.push(puff);
  }

  private puffAt(at: THREE.Vector3, delay: number) {
    if (this.reduced) return;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * TAU;
      this.spawn(this.dustPool, 24, { life: -delay, span: 0.7, p: at.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9)), v: new THREE.Vector3(Math.cos(a) * 1.5, 0.7, Math.sin(a) * 1.5), size: 1 + (i % 3) * 0.4, spin: 0 });
    }
  }

  private readonly node = new THREE.Object3D();
  private animatePuffs(dt: number) {
    const run = (pool: Puff[], mesh: THREE.InstancedMesh, gravity: number) => {
      let n = 0;
      for (let i = pool.length - 1; i >= 0; i -= 1) {
        const puff = pool[i];
        puff.life += dt;
        if (puff.life > puff.span) {
          pool.splice(i, 1);
          continue;
        }
        if (puff.life < 0) continue;
        puff.v.y -= gravity * dt;
        puff.v.multiplyScalar(1 - 1.2 * dt);
        puff.p.addScaledVector(puff.v, dt);
        const k = puff.life / puff.span;
        this.node.position.copy(puff.p);
        this.node.rotation.set(0, puff.spin * puff.life + (this.shot?.theta ?? 0), puff.spin * 0.2);
        this.node.scale.setScalar(puff.size * Math.sin(Math.min(1, k * 1.4 + 0.12) * Math.PI));
        this.node.updateMatrix();
        mesh.setMatrixAt(n, this.node.matrix);
        n += 1;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    };
    run(this.dustPool, this.dust, 0.6);
    run(this.heartPool, this.hearts, 2.2);
  }

  private animateLanterns() {
    for (let i = this.lanterns.length - 1; i >= 0; i -= 1) {
      const { mesh, born, sway } = this.lanterns[i];
      const age = this.time - born;
      // With Reduce Motion on, it hangs in the air for a while instead of floating off.
      const up = this.reduced ? 3 : age;
      mesh.position.y = 1 + up * 0.75 + up * up * 0.03;
      mesh.scale.setScalar(Math.min(1, up * 3));
      if (!this.reduced) {
        mesh.position.x += Math.sin(this.time * 0.9 + sway) * 0.004;
        mesh.rotation.z = Math.sin(this.time * 1.2 + sway) * 0.1;
      }
      if (age > 16) {
        this.island.remove(mesh);
        mesh.traverse((node) => (node as THREE.Mesh).geometry?.dispose());
        this.lanterns.splice(i, 1);
      }
    }
  }

  private animateGifts(dt: number) {
    if (!this.gifts.visible) return;
    if (this.globeStale) this.fillGlobe();
    this.gifts.children.forEach((gift, i) => {
      if (this.reduced) {
        gift.rotation.y = 0.2;
        return;
      }
      const since = this.time - this.giftSpin;
      const twirl = i === this.giftIndex && since < 1.4 ? (1 - smooth(0, 1.4, since)) * TAU : 0;
      gift.rotation.y = Math.sin(this.time * 0.75 + i) * (i === 2 ? 0.7 : 0.34) - twirl;
      gift.rotation.z = i === 1 ? Math.sin(this.time * 1.1) * 0.035 : 0;
      gift.position.y = (i === 2 ? 0.1 : 0) + Math.sin(this.time * 1.2 + i) * 0.03;
    });
    // One at a time: the others shrink away as they slide off.
    this.gifts.children.forEach((gift, i) => {
      gift.scale.setScalar(Math.max(0.001, 1 - smooth(GIFT_GAP * 0.45, GIFT_GAP * 0.85, Math.abs(i * GIFT_GAP - this.giftX))));
    });
    const snow = this.gifts.getObjectByName("snow") as THREE.Points;
    const flakes = snow.geometry.attributes.position;
    if (!this.reduced) {
      for (let i = 0; i < flakes.count; i += 1) {
        let y = flakes.getY(i) - dt * (0.07 + (i % 5) * 0.015);
        const r2 = flakes.getX(i) ** 2 + flakes.getZ(i) ** 2;
        const span = Math.sqrt(Math.max(0, 0.86 - r2));
        if (y < Math.max(-0.05, 0.3 - span)) y = 0.3 + span;
        flakes.setY(i, y);
      }
      flakes.needsUpdate = true;
    }
  }

  private fillGlobe() {
    this.globeStale = false;
    this.globeInside.clear();
    this.settle();
    const copy = this.island.clone();
    copy.visible = true;
    copy.traverse((node) => {
      node.castShadow = false;
      node.receiveShadow = false;
      if ((node as THREE.PointLight).isLight) node.visible = false;
    });
    this.globeInside.add(copy);
  }

  /** Finishes every drop so a still picture never catches a building mid-air. */
  private settle() {
    for (const slot of this.slots) if (slot.wanted) slot.bornAt = Math.min(slot.bornAt, this.time - 5);
    this.animatePlaces();
  }

  // ——— Still pictures ———

  private keep() {
    return { position: this.couple.position.clone(), turn: this.couple.rotation.y, visible: this.island.visible };
  }

  private restore(kept: ReturnType<World["keep"]>) {
    this.couple.position.copy(kept.position);
    this.couple.rotation.y = kept.turn;
    this.animatePeople(0);
    if (this.renderer.getPixelRatio() !== this.dpr) this.renderer.setPixelRatio(this.dpr);
    if (this.shot) this.aim(this.shot, this.width, this.showing, this.height);
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.spot = "";
  }

  /** Renders one square into the live canvas and copies it out before anyone sees it. */
  private capture(shot: Shot, size: number): HTMLCanvasElement {
    const side = Math.min(this.width, this.height);
    // Kept pictures are sharp even where the live view has eased off.
    const ratio = Math.max(this.dpr, size / side);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.aim(shot, side, side);
    this.gifts.visible = false;
    this.island.visible = true;
    this.dust.visible = false;
    this.renderer.setViewport(0, 0, side, side);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.dust.visible = true;
    const out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    const px = Math.floor(side * ratio);
    out.getContext("2d")!.drawImage(this.canvas, 0, this.canvas.height - px, px, px, 0, 0, size, size);
    return out;
  }

  private sharpness() {
    if (this.eased >= 4) return Math.min(this.sharpest, 0.6);
    return this.eased ? Math.max(Math.min(1, this.sharpest), this.sharpest - this.eased * 0.5) : this.sharpest;
  }

  /**
   * Eases off on a device that can't keep up: first fewer pixels, then no
   * shadows, then fewer pixels again, and last fewer frames, so taps and
   * scrolling always come first. Looks at a second or so at a time, so one
   * hiccup changes nothing, and a steady 30 a second (a phone saving its
   * battery) only loses a few pixels.
   */
  private adapt(ms: number) {
    // The first moments are slow everywhere, while the page loads and the shaders are built.
    if (this.eased >= 5 || this.last - this.began < 1500) return;
    this.watched += ms;
    this.frames += 1;
    if (ms > (this.eased ? 40 : 24)) this.slowFrames += 1;
    if (this.watched < 1200 || this.frames < 3) return;
    const struggling = this.slowFrames > this.frames * 0.6;
    const badly = this.watched / this.frames > 150;
    this.settleIn();
    if (!struggling) return;
    this.eased = Math.min(5, this.eased + (badly ? 2 : 1));
    this.sun.castShadow = this.eased < 3;
    if (this.sharpness() === this.dpr) return;
    this.dpr = this.sharpness();
    this.renderer.setPixelRatio(this.dpr);
  }

  private settleIn() {
    this.watched = 0;
    this.frames = 0;
    this.slowFrames = 0;
  }
}

/** Pictures of single places, used to make the card art (scripts/landing-art.mjs). */
export function drawPlace(id: IdeaId | "booth", size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const materials = {
    clay: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
    light: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
  const place = id === "booth" ? buildBooth(materials) : placeBuilders[id](materials);
  place.tick?.(id === "pier" ? 1.4 : 2.2, 0);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.68, 0.2, 60), new THREE.MeshStandardMaterial({ color: C.grass, roughness: 0.8 }));
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  const sun = new THREE.DirectionalLight("#fff3df", 2.8);
  sun.position.set(5, 7, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3.4, bottom: -2.4 });
  scene.add(place.group, floor, sun, new THREE.HemisphereLight("#e6f3ff", "#ffd9e6", 1.8));
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  const tall = id === "pier" ? 1.38 : id === "picnic" ? 1.16 : 1.02;
  camera.position.set(3.4, 3.1 + tall * 0.4, 8.0);
  camera.lookAt(0, tall, 0);
  camera.zoom = id === "pier" ? 1.04 : 1.16;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return canvas;
}

export const ALL_PLACES = IDEAS.map((idea) => idea.id);

/** The island on nothing, for browsers without WebGL. */
export async function drawIsland(size: number, ids: readonly IdeaId[]): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { position: "fixed", width: `${size}px`, height: `${size}px` });
  document.body.append(canvas);
  const world = new World(canvas, canvas, () => ({ index: 0, t: 0, local: 0 }), true, "sans-serif", true);
  await world.build();
  world.setPlaces(ids, ids[0]);
  const picture = world.takeIsland(size);
  world.dispose();
  canvas.remove();
  return picture;
}
