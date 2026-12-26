import * as THREE from "three";

// The whole page is one evening. `tod` runs from 0 (late afternoon) through
// golden hour, dusk and night to 1 (the next sunrise), and the sky, sun, moon
// and lights are all read from it.

type Key = { at: number; top: string; mid: string; low: string; light: string; power: number; ambient: string; ground: string; fill: number };

const KEYS: Key[] = [
  { at: 0, top: "#a9dcff", mid: "#dff1ff", low: "#fff3f7", light: "#fff3df", power: 2.7, ambient: "#dff0ff", ground: "#ffd9e6", fill: 1.75 },
  { at: 0.22, top: "#b9d9ff", mid: "#ffe6ea", low: "#ffeedd", light: "#ffe6c0", power: 2.7, ambient: "#ffeef4", ground: "#ffd3dc", fill: 1.65 },
  { at: 0.42, top: "#ffb3b8", mid: "#ffc9a9", low: "#ffe7b0", light: "#ffc488", power: 2.7, ambient: "#ffd9d4", ground: "#ffb8b8", fill: 1.45 },
  { at: 0.58, top: "#4b4a9a", mid: "#b46bb4", low: "#ff9a94", light: "#ff9d88", power: 1.55, ambient: "#b9a2ea", ground: "#b987b4", fill: 1.3 },
  { at: 0.72, top: "#141b4d", mid: "#2c2f78", low: "#5a4796", light: "#a9b8ff", power: 0.95, ambient: "#7d86dc", ground: "#75689f", fill: 1.25 },
  { at: 0.86, top: "#0c1138", mid: "#1b2160", low: "#3a3580", light: "#b4c1ff", power: 1.0, ambient: "#7882da", ground: "#6d649c", fill: 1.25 },
  { at: 1, top: "#9fd4ff", mid: "#ffd9e4", low: "#ffe9c9", light: "#ffdcb0", power: 2.6, ambient: "#fff0f4", ground: "#ffcfd8", fill: 1.65 },
];

const parsed = KEYS.map((key) => ({
  ...key,
  topC: new THREE.Color(key.top), midC: new THREE.Color(key.mid), lowC: new THREE.Color(key.low),
  lightC: new THREE.Color(key.light), ambientC: new THREE.Color(key.ambient), groundC: new THREE.Color(key.ground),
}));

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0 by day, 1 at night. */
export const nightness = (tod: number) => smooth(0.46, 0.68, tod) * (1 - smooth(0.88, 0.97, tod));

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;
// Colours arrive in linear light, so the shader ends with the sRGB conversion.
const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 top; uniform vec3 mid; uniform vec3 low;
  uniform float aspect; uniform float night; uniform float time; uniform vec2 drift;
  uniform vec3 sun; uniform vec3 moon; uniform float sunGlow;
  float hash(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  float stars(vec2 p, float scale, float cut) {
    vec2 g = p * scale; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(id); if (h < cut) return 0.0;
    vec2 o = vec2(hash(id + 7.1), hash(id + 3.7)) * 0.6 - 0.3;
    float tw = 0.65 + 0.35 * sin(time * (0.6 + h * 1.8) + h * 40.0);
    return smoothstep(0.09, 0.0, length(f - o)) * tw * (0.4 + 0.6 * hash(id + 1.3));
  }
  void main() {
    float y = vUv.y;
    vec3 c = mix(low, mid, smoothstep(0.08, 0.5, y));
    c = mix(c, top, smoothstep(0.42, 1.0, y));
    vec2 p = vec2((vUv.x - 0.5) * aspect, y);
    vec2 s = p + drift;
    c += vec3(0.95, 0.95, 1.0) * night * (stars(s, 22.0, 0.86) + stars(s + 4.0, 48.0, 0.92) * 0.6) * smoothstep(0.1, 0.5, y);
    float ds = length(p - vec2(sun.x * aspect, sun.y));
    c += sun.z * sunGlow * vec3(1.0, 0.62, 0.36) * exp(-ds * 3.6) * 0.45;
    c = mix(c, vec3(1.0, 0.93, 0.78), sun.z * smoothstep(0.076, 0.071, ds));
    vec2 mp = p - vec2(moon.x * aspect, moon.y);
    float dm = length(mp);
    c += moon.z * vec3(0.5, 0.56, 1.0) * exp(-dm * 6.0) * 0.3;
    float crescent = smoothstep(0.058, 0.054, dm) * smoothstep(0.05, 0.056, length(mp - vec2(0.026, 0.016)));
    c = mix(c, vec3(1.0, 0.95, 0.84), moon.z * crescent);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() },
    aspect: { value: 1 }, night: { value: 0 }, time: { value: 0 }, drift: { value: new THREE.Vector2() },
    sun: { value: new THREE.Vector3() }, moon: { value: new THREE.Vector3() }, sunGlow: { value: 0 },
  };
  readonly lightColor = new THREE.Color();
  readonly ambientColor = new THREE.Color();
  readonly groundColor = new THREE.Color();
  power = 1;
  fill = 1;
  night = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  set(tod: number, time: number, aspect: number, driftX: number, driftY: number) {
    let i = 0;
    while (i < parsed.length - 2 && tod > parsed[i + 1].at) i += 1;
    const a = parsed[i];
    const b = parsed[i + 1];
    const t = smooth(a.at, b.at, tod);
    const u = this.uniforms;
    u.top.value.lerpColors(a.topC, b.topC, t);
    u.mid.value.lerpColors(a.midC, b.midC, t);
    u.low.value.lerpColors(a.lowC, b.lowC, t);
    this.lightColor.lerpColors(a.lightC, b.lightC, t);
    this.ambientColor.lerpColors(a.ambientC, b.ambientC, t);
    this.groundColor.lerpColors(a.groundC, b.groundC, t);
    this.power = mix(a.power, b.power, t);
    this.fill = mix(a.fill, b.fill, t);
    this.night = nightness(tod);
    u.night.value = this.night;
    u.time.value = time;
    u.aspect.value = aspect;
    u.drift.value.set(driftX, driftY);
    // Down on the right, up on the left the next morning.
    const setting = smooth(0, 0.56, tod);
    const rising = smooth(0.9, 1, tod);
    if (rising > 0) u.sun.value.set(-0.3, mix(0.3, 0.6, rising), rising);
    else u.sun.value.set(0.3, mix(0.7, 0.2, setting), smooth(0.08, 0.2, tod) * (1 - smooth(0.5, 0.58, tod)));
    u.sunGlow.value = 0.4 + smooth(0.2, 0.45, tod) * 0.6;
    const moonUp = smooth(0.6, 0.76, tod);
    // On a wide screen the words are on the left, so the moon isn't.
    u.moon.value.set(aspect > 1.2 ? 0.36 : -0.31, mix(0.6, 0.83, moonUp), moonUp * (1 - smooth(0.88, 0.94, tod)));
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
