import * as THREE from "three";
import type { IdeaId } from "@/lib/landing-ideas";
import { C, Kit } from "./kit";

// Each place faces +z (outward, toward the path and the camera) and stands on
// y = 0. `tick` runs the one thing that moves.

export type Materials = { clay: THREE.Material; light: THREE.Material };
export type BuiltPlace = { group: THREE.Group; tick?: (time: number, night: number) => void };

const TAU = Math.PI * 2;

function tacos({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  k.box(2.1, 1.05, 1.05, C.mint, { p: [0, 0.82, 0] }, 0.18);
  k.box(2.12, 0.2, 1.07, C.white, { p: [0, 0.52, 0] }, 0.06);
  k.box(0.5, 0.62, 0.95, C.mint, { p: [1.12, 0.62, 0] }, 0.16);
  k.box(0.3, 0.3, 0.8, C.glass, { p: [1.25, 0.76, 0] }, 0.06);
  // Serving window, counter and awning
  k.box(1.25, 0.5, 0.06, C.lamp, { p: [-0.2, 0.98, 0.52] }, 0.03, true);
  k.box(1.42, 0.07, 0.34, C.wood, { p: [-0.2, 0.7, 0.64] }, 0.03);
  for (let i = 0; i < 7; i += 1) {
    k.box(0.21, 0.05, 0.55, i % 2 ? C.white : C.pink, { p: [-0.83 + i * 0.21, 1.36, 0.74], r: [0.42, 0, 0] }, 0.02);
  }
  k.ball(0.07, C.red, { p: [-0.55, 0.79, 0.68] }).ball(0.07, C.sun, { p: [-0.38, 0.79, 0.68] });
  for (const x of [-0.65, 0.78]) {
    k.tube(0.23, 0.23, 0.16, C.ink, { p: [x, 0.24, 0.5], r: [Math.PI / 2, 0, 0] });
    k.tube(0.1, 0.1, 0.18, C.steel, { p: [x, 0.24, 0.51], r: [Math.PI / 2, 0, 0] });
    k.tube(0.23, 0.23, 0.16, C.ink, { p: [x, 0.24, -0.5], r: [Math.PI / 2, 0, 0] });
  }
  // The taco on the roof
  const shell = new THREE.CylinderGeometry(0.62, 0.62, 0.1, 30, 1, false, 0, Math.PI);
  k.add(shell, C.sun, { p: [-0.2, 1.42, 0.17], r: [Math.PI / 2 - 0.14, Math.PI / 2, 0] });
  k.add(shell, C.sun, { p: [-0.2, 1.42, -0.17], r: [Math.PI / 2 + 0.14, Math.PI / 2, 0] });
  for (let i = 0; i < 9; i += 1) {
    const a = 0.25 + (i / 8) * (Math.PI - 0.5);
    const color = i % 3 === 0 ? C.red : i % 3 === 1 ? C.leaf : C.leafDeep;
    k.ball(0.14, color, { p: [-0.2 + Math.cos(a) * 0.53, 1.44 + Math.sin(a) * 0.55, (i % 2 ? 1 : -1) * 0.05] });
  }
  for (const x of [-1.05, 0.85]) {
    k.tube(0.16, 0.13, 0.34, C.pink, { p: [x, 0.17, 1.12] });
    k.tube(0.18, 0.18, 0.06, C.cream, { p: [x, 0.36, 1.12] });
  }
  return { group: k.build(clay, light) };
}

function stars({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  k.box(2.35, 0.2, 1.5, C.cream, { p: [0, 0.1, 0] }, 0.07);
  k.box(2.1, 0.62, 0.95, C.white, { p: [0, 0.48, -0.05] }, 0.06);
  k.box(2.18, 0.08, 1.02, C.cream, { p: [0, 0.82, -0.05] }, 0.03);
  k.tube(0.56, 0.6, 1.05, C.white, { p: [0, 0.7, 0.1] });
  k.tube(0.62, 0.62, 0.09, C.cream, { p: [0, 1.24, 0.1] });
  const dome = new THREE.SphereGeometry(0.55, 28, 16, 0, TAU, 0, Math.PI / 2);
  k.add(dome, "#6fb7a3", { p: [0, 1.27, 0.1] });
  for (const x of [-0.88, 0.88]) {
    k.tube(0.3, 0.32, 0.86, C.white, { p: [x, 0.6, 0] });
    k.add(dome, "#6fb7a3", { p: [x, 1.03, 0], s: 0.52 });
  }
  for (const x of [-0.62, -0.46, 0.46, 0.62]) k.box(0.08, 0.3, 0.05, C.lamp, { p: [x, 0.5, 0.42] }, 0.02, true);
  for (const a of [-0.5, 0, 0.5]) {
    k.box(0.13, 0.42, 0.06, C.lamp, { p: [Math.sin(a) * 0.59, 0.66, 0.1 + Math.cos(a) * 0.59], r: [0, a, 0] }, 0.03, true);
  }
  for (let i = 0; i < 3; i += 1) k.box(0.7 - i * 0.08, 0.07, 0.2, C.cream, { p: [0, 0.05 + i * 0.06, 0.98 - i * 0.14] }, 0.02);
  const group = k.build(clay, light);
  // Telescope swings slowly in the dome slit.
  const t = new Kit();
  t.box(0.17, 0.5, 0.5, C.glass, { p: [0, 0.24, 0.24], r: [-0.75, 0, 0] }, 0.04);
  t.tube(0.09, 0.12, 0.85, C.steel, { p: [0, 0.44, 0.42], r: [0.85, 0, 0] });
  t.ring(0.09, 0.025, C.sun, { p: [0, 0.72, 0.74], r: [0.85 - Math.PI / 2, 0, 0] });
  const scope = t.build(clay, light);
  scope.position.set(0, 1.27, 0.1);
  group.add(scope);
  return { group, tick: (time) => void (scope.rotation.y = Math.sin(time * 0.25) * 0.5) };
}

function arcade({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  const side = new THREE.Shape();
  side.moveTo(-0.55, 0);
  side.lineTo(0.55, 0);
  side.lineTo(0.55, 0.72);
  side.lineTo(0.78, 0.88);
  side.lineTo(0.72, 1.02);
  side.lineTo(0.2, 1.16);
  side.lineTo(0.05, 1.9);
  side.lineTo(0.5, 2.05);
  side.lineTo(0.42, 2.42);
  side.lineTo(-0.55, 2.42);
  side.closePath();
  const extrude = (d: number) => {
    const g = new THREE.ExtrudeGeometry(side, { depth: d, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
    g.translate(0, 0, -d / 2);
    return g;
  };
  // Side profile is drawn in xy, then turned so its front faces +z.
  for (const x of [-0.78, 0.78]) k.add(extrude(0.1), C.lavender, { p: [x, 0, 0], r: [0, -Math.PI / 2, 0] });
  k.add(extrude(1.3), "#5b4694", { p: [0, 0, 0], r: [0, -Math.PI / 2, 0], s: [0.96, 0.985, 1] });
  k.box(1.22, 0.74, 0.05, "#2c2352", { p: [0, 1.53, 0.2], r: [-0.2, 0, 0] }, 0.05);
  k.box(1.3, 0.3, 0.05, C.neon, { p: [0, 2.24, 0.52], r: [0.2, 0, 0] }, 0.05, true);
  k.heart(0.17, 0.03, C.rose, { p: [0, 2.24, 0.57], r: [0.2, 0, 0] }, true);
  // Joystick and buttons on the control deck
  k.tube(0.03, 0.03, 0.24, C.steel, { p: [-0.34, 1.13, 0.52] }).ball(0.085, C.red, { p: [-0.34, 1.26, 0.52] });
  for (const [x, z, c] of [[0.1, 0.6, C.sun], [0.28, 0.52, C.aqua], [0.44, 0.44, C.pink]] as const) {
    k.tube(0.065, 0.065, 0.07, c, { p: [x, 1.07, z], r: [0.24, 0, 0] });
  }
  k.box(0.42, 0.34, 0.05, C.ink, { p: [0, 0.36, 0.58] }, 0.04);
  for (const x of [-0.09, 0.09]) k.box(0.07, 0.14, 0.05, C.orange, { p: [x, 0.39, 0.61] }, 0.02, true);
  const group = k.build(clay, light);
  // Little game: hearts drifting down the screen.
  const hearts: THREE.Group[] = [];
  for (let i = 0; i < 5; i += 1) {
    const h = new Kit();
    h.heart(0.15, 0.02, i % 2 ? C.aqua : C.neon, {}, true);
    const heart = h.build(clay, light);
    hearts.push(heart);
    group.add(heart);
  }
  const tick = (time: number) => {
    hearts.forEach((heart, i) => {
      const drop = (time * 0.35 + i * 0.2) % 1;
      const y = 1.78 - drop * 0.5;
      heart.position.set(-0.44 + i * 0.22, y, 0.255 - (y - 1.53) * 0.2);
      heart.rotation.x = -0.2;
      heart.scale.setScalar(Math.min(1, Math.min(drop, 1 - drop) * 8));
    });
  };
  tick(0);
  return { group, tick };
}

function books({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  const book = (y: number, w: number, h: number, d: number, cover: string, turn: number) => {
    k.box(w, h * 0.16, d, cover, { p: [0, y + h * 0.08, 0], r: [0, turn, 0] }, 0.05);
    k.box(w, h * 0.16, d, cover, { p: [0, y + h * 0.92, 0], r: [0, turn, 0] }, 0.05);
    k.box(w * 0.94, h * 0.72, d * 0.94, C.cream, { p: [0, y + h * 0.5, 0], r: [0, turn, 0] }, 0.03);
    const spine = new THREE.Vector3(0, 0, -d / 2 + 0.03).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    k.box(w, h, 0.1, cover, { p: [spine.x, y + h / 2, spine.z], r: [0, turn, 0] }, 0.05);
  };
  book(0, 2.1, 1.02, 1.4, C.rose, 0);
  book(1.02, 1.8, 0.42, 1.2, C.blue, 0.13);
  book(1.44, 1.55, 0.34, 1.1, C.sun, -0.12);
  // Door and windows cut into the pages of the bottom book
  k.box(0.46, 0.76, 0.08, C.woodDeep, { p: [0, 0.42, 0.68] }, 0.12);
  k.box(0.32, 0.44, 0.05, C.lamp, { p: [0, 0.52, 0.72] }, 0.08, true);
  for (const x of [-0.64, 0.64]) {
    k.box(0.54, 0.46, 0.05, C.lamp, { p: [x, 0.54, 0.68] }, 0.05, true);
    [C.rose, C.blue, C.leaf, C.lavender].forEach((c, i) => {
      k.box(0.075, 0.2 + (i % 2) * 0.06, 0.05, c, { p: [x - 0.17 + i * 0.11, 0.45 + (i % 2) * 0.03, 0.71] }, 0.01);
    });
  }
  // The open book for a roof
  for (const s of [-1, 1]) {
    k.box(0.78, 0.09, 0.98, C.lavender, { p: [s * 0.36, 1.98, 0], r: [0, 0, s * -0.36] }, 0.03);
    k.box(0.72, 0.1, 0.9, C.white, { p: [s * 0.35, 2.05, 0], r: [0, 0, s * -0.36] }, 0.04);
  }
  k.box(0.09, 0.02, 0.5, C.red, { p: [0.03, 1.94, 0.6], r: [0.7, 0, 0] }, 0.01);
  k.tube(0.14, 0.11, 0.24, C.cream, { p: [-1.08, 0.12, 0.92] }).ball(0.2, C.leaf, { p: [-1.08, 0.36, 0.92] });
  return { group: k.build(clay, light) };
}

function pier({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  for (let i = 0; i < 6; i += 1) k.box(0.4, 0.12, 1.55, i % 2 ? C.wood : "#d6a077", { p: [-1.02 + i * 0.41, 0.1, 0] }, 0.03);
  for (const z of [-0.4, 0.4]) {
    for (const s of [-1, 1]) k.pill(0.055, 1.62, C.white, { p: [s * 0.42, 0.93, z], r: [0, 0, s * 0.5] });
  }
  k.tube(0.1, 0.1, 1.0, C.sun, { p: [0, 1.7, 0], r: [Math.PI / 2, 0, 0] });
  k.box(0.52, 0.42, 0.36, C.pink, { p: [0.78, 0.36, 0.52] }, 0.07);
  k.box(0.32, 0.2, 0.05, C.lamp, { p: [0.78, 0.42, 0.71] }, 0.03, true);
  const group = k.build(clay, light);
  const w = new Kit();
  for (const z of [-0.24, 0.24]) {
    w.ring(1.22, 0.045, C.pink, { p: [0, 0, z] });
    w.ring(0.62, 0.03, C.petal, { p: [0, 0, z] });
    for (let i = 0; i < 4; i += 1) w.pill(0.024, 2.4, C.white, { p: [0, 0, z], r: [0, 0, (i / 4) * Math.PI] });
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * TAU;
      w.ball(0.042, i % 2 ? C.lamp : C.neon, { p: [Math.cos(a) * 1.22, Math.sin(a) * 1.22, z * 1.22] }, true);
    }
  }
  const wheel = w.build(clay, light);
  wheel.position.set(0, 1.7, 0);
  group.add(wheel);
  const cabins = [C.sky, C.sun, C.mint, C.rose, C.lavender, C.orange, C.aqua, C.petal].map((color) => {
    const c = new Kit();
    c.box(0.3, 0.17, 0.34, color, { p: [0, -0.24, 0] }, 0.07);
    c.box(0.34, 0.06, 0.38, C.white, { p: [0, 0.02, 0] }, 0.03);
    for (const x of [-0.12, 0.12]) c.tube(0.012, 0.012, 0.24, C.steel, { p: [x, -0.1, 0] }, false, 6);
    const cabin = c.build(clay, light);
    group.add(cabin);
    return cabin;
  });
  const tick = (time: number) => {
    const turn = time * 0.22;
    wheel.rotation.z = turn;
    cabins.forEach((cabin, i) => {
      const a = turn + (i / cabins.length) * TAU;
      cabin.position.set(Math.cos(a) * 1.22, 1.7 + Math.sin(a) * 1.22, 0);
      cabin.rotation.z = Math.sin(time * 1.3 + i) * 0.06;
    });
  };
  tick(0);
  return { group, tick };
}

function music({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  k.tube(1.16, 1.2, 0.24, C.wood, { p: [0, 0.12, 0.1] }, false, 40);
  // A bowl of nested arches, small at the back
  for (let i = 0; i < 5; i += 1) {
    const r = 1.16 - i * 0.17;
    const color = i % 2 ? C.petal : C.white;
    k.ring(r, 0.095, color, { p: [0, 0.2, 0.18 - i * 0.2] }, false, Math.PI);
    if (i < 4) k.ring(r - 0.09, 0.02, i % 2 ? C.neon : C.lamp, { p: [0, 0.2, 0.2 - i * 0.2] }, true, Math.PI);
  }
  const back = new THREE.SphereGeometry(0.52, 24, 12, 0, TAU, 0, Math.PI / 2);
  k.add(back, C.pink, { p: [0, 0.2, -0.62], s: [1, 1, 0.5] });
  // Keyboard, drum, microphone
  k.box(0.6, 0.09, 0.2, C.ink, { p: [-0.42, 0.62, 0.22], r: [0, 0.35, 0] }, 0.03);
  k.box(0.54, 0.03, 0.12, C.white, { p: [-0.41, 0.68, 0.24], r: [0, 0.35, 0] }, 0.01);
  for (const x of [-0.62, -0.24]) k.tube(0.02, 0.02, 0.36, C.steel, { p: [x, 0.42, 0.22] }, false, 8);
  k.tube(0.24, 0.24, 0.22, C.red, { p: [0.5, 0.46, 0.02], r: [Math.PI / 2, 0, 0] });
  k.tube(0.21, 0.21, 0.24, C.cream, { p: [0.5, 0.46, 0.02], r: [Math.PI / 2, 0, 0] });
  k.tube(0.17, 0.02, 0.02, C.sun, { p: [0.84, 0.8, 0.12], r: [0.3, 0, 0.2] }).tube(0.012, 0.012, 0.55, C.steel, { p: [0.84, 0.5, 0.12] }, false, 6);
  k.tube(0.018, 0.018, 0.62, C.steel, { p: [0.06, 0.55, 0.62] }, false, 8).ball(0.075, C.ink, { p: [0.06, 0.9, 0.64] });
  const group = k.build(clay, light);
  const notes = [0, 1, 2].map((i) => {
    const n = new Kit();
    n.ball(0.085, [C.pink, C.sun, C.aqua][i], { s: [1.2, 0.9, 0.8] }, true);
    n.tube(0.016, 0.016, 0.32, [C.pink, C.sun, C.aqua][i], { p: [0.085, 0.16, 0] }, true, 6);
    n.box(0.13, 0.05, 0.03, [C.pink, C.sun, C.aqua][i], { p: [0.14, 0.3, 0], r: [0, 0, -0.35] }, 0.01, true);
    const note = n.build(clay, light);
    group.add(note);
    return note;
  });
  const tick = (time: number) => {
    notes.forEach((note, i) => {
      const rise = (time * 0.22 + i / 3) % 1;
      note.position.set(-0.5 + i * 0.5 + Math.sin(time * 1.4 + i * 2) * 0.12, 1.05 + rise * 1.3, 0.55);
      note.rotation.z = Math.sin(time * 2 + i) * 0.25;
      note.scale.setScalar(Math.min(1, Math.min(rise, 1 - rise) * 5));
    });
  };
  tick(0);
  return { group, tick };
}

function picnic({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  const n = 8;
  for (let x = 0; x < n; x += 1) {
    for (let z = 0; z < n; z += 1) {
      const c = (x % 2) + (z % 2);
      k.add(new THREE.BoxGeometry(0.236, 0.05, 0.2), [C.white, "#ff9fb0", C.red][c], { p: [-0.82 + x * 0.235, 0.05, -0.36 + z * 0.198] });
    }
  }
  // Basket
  k.box(0.56, 0.32, 0.38, C.wood, { p: [-0.42, 0.25, 0.0], r: [0, 0.3, 0] }, 0.07);
  k.box(0.6, 0.06, 0.42, C.woodDeep, { p: [-0.42, 0.4, 0.0], r: [0, 0.3, 0] }, 0.03);
  k.ring(0.24, 0.028, C.woodDeep, { p: [-0.42, 0.4, 0.0], r: [0, 0.3, 0] }, false, Math.PI);
  // Watermelon, cups, sandwich
  const wedge = new THREE.CylinderGeometry(0.24, 0.24, 0.09, 24, 1, false, 0, Math.PI);
  k.add(wedge, C.leafDeep, { p: [0.18, 0.09, 0.62], r: [Math.PI / 2, Math.PI / 2, 0] });
  k.add(wedge, C.red, { p: [0.18, 0.1, 0.62], r: [Math.PI / 2, Math.PI / 2, 0], s: [0.86, 1.12, 0.86] });
  for (const [x, c] of [[0.52, C.pink], [0.7, C.sun]] as const) k.tube(0.07, 0.055, 0.18, c, { p: [x, 0.17, 0.28] });
  k.tube(0.18, 0.18, 0.03, C.white, { p: [-0.05, 0.09, 0.35] }).ball(0.07, C.red, { p: [-0.1, 0.15, 0.35] }).ball(0.07, C.red, { p: [0.02, 0.15, 0.33] }).ball(0.07, C.red, { p: [-0.04, 0.15, 0.43] });
  // Parasol
  k.tube(0.03, 0.03, 1.95, C.white, { p: [0.36, 1.0, -0.36], r: [0, 0, -0.1] }, false, 10);
  for (let i = 0; i < 10; i += 1) {
    const slice = new THREE.ConeGeometry(1.08, 0.5, 4, 1, false, (i / 10) * TAU, TAU / 10);
    k.add(slice, i % 2 ? C.white : C.pink, { p: [0.45, 1.98, -0.36], r: [0, 0, -0.1] });
  }
  k.ball(0.06, C.sun, { p: [0.475, 2.25, -0.36] });
  // Fairy lights in a jar
  k.tube(0.09, 0.09, 0.2, C.lamp, { p: [0.66, 0.18, 0.72] }, true).tube(0.095, 0.095, 0.04, C.woodDeep, { p: [0.66, 0.3, 0.72] });
  const group = k.build(clay, light);
  // Kite
  const kiteKit = new Kit();
  const diamond = new THREE.OctahedronGeometry(0.3, 0);
  kiteKit.add(diamond, C.sky, { s: [0.8, 1.15, 0.12] });
  for (let i = 1; i < 5; i += 1) kiteKit.box(0.12, 0.05, 0.02, i % 2 ? C.pink : C.sun, { p: [Math.sin(i) * 0.05, -0.34 - i * 0.12, 0], r: [0, 0, i % 2 ? 0.5 : -0.5] }, 0.01);
  const kite = kiteKit.build(clay, light);
  group.add(kite);
  const tick = (time: number) => {
    kite.position.set(-0.75 + Math.sin(time * 0.7) * 0.18, 2.25 + Math.sin(time * 1.1) * 0.12, -0.35);
    kite.rotation.z = 0.35 + Math.sin(time * 0.9) * 0.18;
  };
  tick(0);
  return { group, tick };
}

function movie({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  k.box(2.2, 1.36, 0.14, C.ink, { p: [0, 1.52, -0.5] }, 0.06);
  k.box(2.02, 1.18, 0.05, "#fff2e2", { p: [0, 1.52, -0.42] }, 0.03, true);
  for (const x of [-0.78, 0.78]) k.pill(0.06, 0.95, C.woodDeep, { p: [x, 0.5, -0.56] });
  k.heart(0.52, 0.03, C.rose, { p: [0, 1.52, -0.38] }, true);
  // A pink convertible, seen from behind
  k.box(1.12, 0.28, 0.98, C.pink, { p: [0, 0.32, 0.52] }, 0.13);
  k.box(0.94, 0.14, 0.42, C.cream, { p: [0, 0.48, 0.5] }, 0.06);
  k.box(0.9, 0.24, 0.1, C.rose, { p: [0, 0.56, 0.72] }, 0.05);
  for (const x of [-0.5, 0.5]) {
    k.box(0.09, 0.15, 0.62, C.pink, { p: [x, 0.5, 0.74], r: [-0.14, 0, 0] }, 0.04);
    k.ball(0.055, C.red, { p: [x, 0.46, 1.04] }, true);
    for (const z of [0.22, 0.84]) k.tube(0.17, 0.17, 0.12, C.ink, { p: [x * 1.02, 0.17, z], r: [0, 0, Math.PI / 2] });
  }
  k.box(1.02, 0.07, 0.07, C.steel, { p: [0, 0.26, 1.02] }, 0.03);
  k.box(0.3, 0.1, 0.04, C.white, { p: [0, 0.38, 1.02] }, 0.02);
  // Popcorn
  k.tube(0.17, 0.12, 0.34, C.red, { p: [0.92, 0.17, 0.85] });
  for (let i = 0; i < 7; i += 1) k.ball(0.07, C.cream, { p: [0.92 + Math.sin(i * 2.4) * 0.09, 0.38 + (i % 2) * 0.04, 0.85 + Math.cos(i * 2.4) * 0.09] });
  return { group: k.build(clay, light) };
}

export const placeBuilders: Record<IdeaId, (m: Materials) => BuiltPlace> = {
  tacos, stars, arcade, books, pier, music, picnic, movie,
};

/** Always on the island: the photo strip is made here. */
export function buildBooth({ clay, light }: Materials): BuiltPlace {
  const k = new Kit();
  k.box(1.75, 0.1, 1.0, C.cream, { p: [0, 0.05, 0] }, 0.04);
  k.box(0.95, 1.85, 0.9, C.rose, { p: [-0.4, 1.0, 0] }, 0.09);
  k.box(1.75, 0.26, 0.96, C.rose, { p: [0, 1.86, 0] }, 0.09);
  k.box(0.1, 1.8, 0.86, C.rose, { p: [0.82, 0.95, 0] }, 0.04);
  k.box(0.9, 1.7, 0.1, C.petal, { p: [0.4, 0.95, -0.4] }, 0.03);
  k.box(1.56, 0.19, 0.05, C.lamp, { p: [0, 1.87, 0.49] }, 0.05, true);
  for (let i = 0; i < 5; i += 1) k.heart(0.1, 0.02, C.rose, { p: [-0.56 + i * 0.28, 1.87, 0.53] }, true);
  // Curtain
  for (let i = 0; i < 6; i += 1) k.pill(0.075, 0.92, i % 2 ? C.lavender : C.blossom, { p: [0.16 + i * 0.115, 1.15, 0.4] });
  k.tube(0.03, 0.03, 0.8, C.sun, { p: [0.42, 1.68, 0.42], r: [0, 0, Math.PI / 2] }, false, 8);
  k.tube(0.17, 0.17, 0.34, C.sun, { p: [0.42, 0.26, 0.06] });
  // Sample frames and the slot
  for (let i = 0; i < 3; i += 1) k.box(0.34, 0.3, 0.04, i % 2 ? C.sky : C.cream, { p: [-0.54, 1.5 - i * 0.36, 0.46] }, 0.03);
  k.box(0.2, 0.62, 0.04, C.ink, { p: [-0.12, 1.0, 0.46] }, 0.03);
  return { group: k.build(clay, light) };
}

export function buildPalm({ clay, light }: Materials, height: number, lean: number): THREE.Group {
  const k = new Kit();
  const segments = 7;
  for (let i = 0; i < segments; i += 1) {
    const t = i / segments;
    k.tube(0.075 - t * 0.02, 0.1 - t * 0.02, height / segments + 0.04, i % 2 ? C.wood : "#d8a67b", { p: [lean * t * t, (t + 0.5 / segments) * height, 0], r: [0, 0, -lean * t * 0.5] }, false, 12);
  }
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * TAU;
    for (let j = 0; j < 3; j += 1) {
      const out = 0.24 + j * 0.27;
      k.ball(0.2, i % 2 ? C.leaf : C.leafDeep, {
        p: [lean + Math.cos(a) * out, height + 0.1 - j * j * 0.09, Math.sin(a) * out],
        r: [0, -a, -0.15 - j * 0.38],
        s: [1.05, 0.2, 0.5 - j * 0.1],
      });
    }
  }
  return k.build(clay, light);
}

/** The jacaranda in the middle of the island, with a bench under it. */
export function buildTree({ clay, light }: Materials): THREE.Group {
  const k = new Kit();
  k.tube(0.2, 0.34, 1.7, C.woodDeep, { p: [0, 0.85, 0] });
  for (const [a, l] of [[0.3, 1.1], [2.4, 1.0], [4.4, 1.05]] as const) {
    k.tube(0.08, 0.15, l, C.woodDeep, { p: [Math.cos(a) * 0.38, 1.9, Math.sin(a) * 0.38], r: [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75] });
  }
  const puffs: [number, number, number, number][] = [
    [0, 3.2, 0, 1.0], [0.95, 2.75, 0.25, 0.78], [-0.9, 2.8, 0.35, 0.8], [0.15, 2.7, 0.95, 0.76],
    [0.1, 2.75, -0.95, 0.8], [0.6, 3.35, -0.5, 0.66], [-0.55, 3.45, 0.35, 0.68], [0.75, 3.0, 0.85, 0.55], [-0.8, 2.95, -0.65, 0.66],
  ];
  puffs.forEach(([x, y, z, r], i) => k.add(new THREE.IcosahedronGeometry(r, 3), i % 3 === 0 ? C.blossomDeep : i % 3 === 1 ? C.blossom : "#cbb4f4", { p: [x, y, z], s: [1, 0.82, 1] }));
  for (let i = 0; i < 26; i += 1) {
    const a = i * 2.4;
    const r = 0.5 + (i / 26) * 1.35;
    k.ball(0.05, i % 2 ? C.blossom : "#cbb4f4", { p: [Math.cos(a) * r, 0.02, Math.sin(a) * r], s: [1.3, 0.4, 1] });
  }
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * TAU;
    k.ball(0.055, C.lamp, { p: [Math.cos(a) * 1.25, 2.1 + Math.sin(i * 3) * 0.12, Math.sin(a) * 1.25] }, true);
  }
  return k.build(clay, light);
}

/** One small person. Legs and near arm are separate so they can walk and wave. */
export function buildPerson(
  { clay, light }: Materials,
  look: { outfit: string; trim: string; hair: string; skin: string; bun: boolean },
) {
  const k = new Kit();
  k.add(new THREE.CapsuleGeometry(0.17, 0.2, 8, 20), look.outfit, { p: [0, 0.42, 0], s: [1, 1, 0.85] });
  k.tube(look.bun ? 0.15 : 0.165, look.bun ? 0.27 : 0.18, 0.24, look.outfit, { p: [0, 0.3, 0] });
  k.ring(0.12, 0.035, look.trim, { p: [0, 0.6, 0], r: [Math.PI / 2, 0, 0] });
  k.ball(0.235, look.skin, { p: [0, 0.82, 0], s: [1, 0.96, 0.95] });
  k.add(new THREE.SphereGeometry(0.252, 24, 16, 0, TAU, 0, Math.PI * 0.55), look.hair, { p: [0, 0.845, -0.025], r: [-0.38, 0, 0] });
  if (look.bun) {
    k.ball(0.115, look.hair, { p: [0, 1.1, -0.06] });
    k.ball(0.1, look.hair, { p: [-0.21, 0.76, -0.05] }).ball(0.1, look.hair, { p: [0.21, 0.76, -0.05] });
  } else {
    for (const [x, y, z] of [[-0.1, 1.05, 0.06], [0.06, 1.08, 0.04], [0.16, 1.02, 0.02]]) k.ball(0.09, look.hair, { p: [x, y, z] });
  }
  for (const x of [-0.082, 0.082]) {
    k.ball(0.027, C.ink, { p: [x, 0.825, 0.216], s: [1, 1.3, 0.5] });
    k.ball(0.036, "#ff9fb0", { p: [x * 1.75, 0.765, 0.192], s: [1.2, 0.75, 0.4] });
  }
  k.ring(0.034, 0.0095, C.ink, { p: [0, 0.778, 0.226], r: [0, 0, Math.PI] }, false, Math.PI);
  const body = k.build(clay, light);
  const limb = (color: string, tip: string, length: number, r: number) => {
    const l = new Kit();
    l.pill(r, length, color, { p: [0, -length / 2, 0] });
    l.ball(r * 1.3, tip, { p: [0, -length - r * 0.5, r * 0.45], s: [1, 0.75, 1.35] });
    return l.build(clay, light);
  };
  const group = new THREE.Group();
  const legs = [-0.08, 0.08].map((x) => {
    const leg = limb(look.bun ? look.skin : C.ink, look.trim, 0.12, 0.055);
    leg.position.set(x, 0.22, 0);
    group.add(leg);
    return leg;
  });
  const arms = [-1, 1].map((s) => {
    const arm = limb(look.outfit, look.skin, 0.17, 0.05);
    arm.position.set(s * 0.19, 0.55, 0);
    arm.rotation.z = s * 0.35;
    group.add(arm);
    return arm;
  });
  group.add(body);
  return { group, body, legs, arms };
}
