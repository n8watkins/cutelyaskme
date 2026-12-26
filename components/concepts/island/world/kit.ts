import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Everything on the island is built from a few soft primitives with the colour
// baked into the vertices, then merged. One building is two draw calls (clay
// and lights) instead of forty, which is what keeps this smooth on a phone.

export const C = {
  cream: "#fff4ea",
  white: "#ffffff",
  ink: "#3a2530",
  pink: "#ff7aaa",
  rose: "#e8487f",
  petal: "#ffc4dc",
  blossom: "#b79bea",
  blossomDeep: "#9b7ddb",
  lavender: "#8d6bc4",
  mint: "#8fd6bd",
  leaf: "#7cc391",
  leafDeep: "#58a67a",
  grass: "#a8dca4",
  grassDeep: "#8bcb8f",
  sand: "#f7dfb8",
  path: "#ffe9d2",
  rock: "#d99fae",
  rockDeep: "#b87c93",
  sky: "#8ecbf2",
  blue: "#5fa4e6",
  sun: "#ffcf5c",
  orange: "#ff9d5c",
  red: "#f0585f",
  wood: "#c98f63",
  woodDeep: "#9c6a49",
  steel: "#c9cede",
  glass: "#5b4a7a",
  lamp: "#ffe6a3",
  neon: "#ff9ed0",
  aqua: "#9df0ff",
} as const;

type Vec = [number, number, number];
type Place = { p?: Vec; r?: Vec; s?: Vec | number };

const scratch = new THREE.Object3D();
const tint = new THREE.Color();

export class Kit {
  private clay: THREE.BufferGeometry[] = [];
  private light: THREE.BufferGeometry[] = [];

  /** Adds a shape. `glow` shapes are lamps, windows and screens. */
  add(source: THREE.BufferGeometry, color: string, place: Place = {}, glow = false) {
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
    }
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const position = geometry.attributes.position;
    const colors = new Float32Array(position.count * 3);
    tint.set(color);
    for (let i = 0; i < position.count; i += 1) {
      // A touch darker toward the base reads as soft contact shade.
      const lift = glow ? 1 : 0.86 + 0.14 * ((position.getY(i) - min.y) / (max.y - min.y || 1));
      colors[i * 3] = tint.r * lift;
      colors[i * 3 + 1] = tint.g * lift;
      colors[i * 3 + 2] = tint.b * lift;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    scratch.position.set(...(place.p ?? [0, 0, 0]));
    scratch.rotation.set(...(place.r ?? [0, 0, 0]));
    const s = place.s ?? 1;
    if (typeof s === "number") scratch.scale.setScalar(s);
    else scratch.scale.set(...s);
    scratch.updateMatrix();
    geometry.applyMatrix4(scratch.matrix);
    (glow ? this.light : this.clay).push(geometry);
    return this;
  }

  box(w: number, h: number, d: number, color: string, place?: Place, radius = 0.08, glow = false) {
    const r = Math.min(radius, w / 2.01, h / 2.01, d / 2.01);
    return this.add(new RoundedBoxGeometry(w, h, d, 3, r), color, place, glow);
  }
  ball(r: number, color: string, place?: Place, glow = false) {
    return this.add(new THREE.SphereGeometry(r, 18, 14), color, place, glow);
  }
  tube(r1: number, r2: number, h: number, color: string, place?: Place, glow = false, sides = 24) {
    return this.add(new THREE.CylinderGeometry(r1, r2, h, sides), color, place, glow);
  }
  pill(r: number, length: number, color: string, place?: Place, glow = false) {
    return this.add(new THREE.CapsuleGeometry(r, length, 6, 14), color, place, glow);
  }
  ring(r: number, thickness: number, color: string, place?: Place, glow = false, arc = Math.PI * 2) {
    return this.add(new THREE.TorusGeometry(r, thickness, 10, 40, arc), color, place, glow);
  }
  heart(size: number, depth: number, color: string, place?: Place, glow = false) {
    return this.add(heartGeometry(size, depth), color, place, glow);
  }

  build(clay: THREE.Material, light: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    if (this.clay.length > 0) {
      const mesh = new THREE.Mesh(mergeGeometries(this.clay), clay);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (this.light.length > 0) group.add(new THREE.Mesh(mergeGeometries(this.light), light));
    for (const geometry of [...this.clay, ...this.light]) geometry.dispose();
    this.clay = [];
    this.light = [];
    return group;
  }
}

export function heartShape(size: number): THREE.Shape {
  const s = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(0, -s);
  shape.bezierCurveTo(-0.28 * s, -0.68 * s, -1.08 * s, -0.2 * s, -1.08 * s, 0.34 * s);
  shape.bezierCurveTo(-1.08 * s, 0.98 * s, -0.24 * s, 1.08 * s, 0, 0.48 * s);
  shape.bezierCurveTo(0.24 * s, 1.08 * s, 1.08 * s, 0.98 * s, 1.08 * s, 0.34 * s);
  shape.bezierCurveTo(1.08 * s, -0.2 * s, 0.28 * s, -0.68 * s, 0, -s);
  return shape;
}

export function heartGeometry(size: number, depth: number, detail = 14): THREE.ExtrudeGeometry {
  const bevel = Math.min(size * 0.12, depth * 0.6);
  const geometry = new THREE.ExtrudeGeometry(heartShape(size), {
    depth,
    curveSegments: detail,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/** A pillowy heart for the pendant: domed like a cast one, so it catches the
 * light. Texture coordinates cover the front as one square. */
export function puffyHeart(size: number, depth: number): THREE.BufferGeometry {
  const around = 120;
  const rings = 26;
  const outline = heartShape(size).getSpacedPoints(around);
  // Inner rings ease towards a rounder outline, so no crease runs from the
  // notch through the engraving.
  const soft = outline.map((_, i) => {
    const sum = new THREE.Vector2();
    for (let k = -16; k <= 16; k += 1) sum.add(outline[(i + k + around) % around]);
    return sum.divideScalar(33);
  });
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    const first = positions.length / 3;
    for (let r = 0; r <= rings; r += 1) {
      const out = Math.sin((r / rings) * (Math.PI / 2));
      const rise = Math.sqrt(1 - out ** 3) * depth * side;
      const hold = out ** 5;
      for (let i = 0; i < outline.length; i += 1) {
        const x = (soft[i].x + (outline[i].x - soft[i].x) * hold) * out;
        const y = (soft[i].y + (outline[i].y - soft[i].y) * hold) * out;
        positions.push(x, y, rise);
        uvs.push(x / (size * 1.3) + 0.5, y / (size * 1.3) + 0.5);
      }
    }
    const row = outline.length;
    for (let r = 0; r < rings; r += 1) {
      for (let i = 0; i < row - 1; i += 1) {
        const a = first + r * row + i;
        const quad = [a, a + row, a + 1, a + 1, a + row, a + row + 1];
        index.push(...(side > 0 ? quad.reverse() : quad));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
