// ── Winding downhill track definition ──────────────────────────────────────
// The course is a spiral/serpentine alley: `s` runs along the winding
// centreline defined by headingAt()/pathFrameAt() below.
// `s` = distance travelled along the road (0 … TRACK_LENGTH).
// A steep old-town alley: grade is always between about -10% and -32%,
// dropping ~315 m over 1500 m. No uphill anywhere.

export const TRACK_LENGTH = 3000;
export const ROAD_WIDTH = 4.4; // narrow cobbled alley (base width)
export const ROAD_HALF = ROAD_WIDTH / 2;

/**
 * Pinch sections where the alley squeezes much narrower (~2.8 m) for a few
 * dozen metres — thread the needle or scrape the barriers.
 */
export const PINCHES: { s0: number; s1: number; dip: number }[] = [
  { s0: 330, s1: 385, dip: 0.78 },
  { s0: 665, s1: 695, dip: 0.72 },
  { s0: 850, s1: 890, dip: 0.78 },
  { s0: 1125, s1: 1175, dip: 0.78 },
  { s0: 1375, s1: 1430, dip: 0.8 },
  { s0: 1830, s1: 1885, dip: 0.78 },
  { s0: 2165, s1: 2195, dip: 0.72 },
  { s0: 2350, s1: 2390, dip: 0.78 },
  { s0: 2625, s1: 2675, dip: 0.78 },
  { s0: 2875, s1: 2930, dip: 0.8 },
];

function smooth01(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

/** Half-width of the rideable road surface at distance s. */
export function halfWidthAt(s: number): number {
  let hw = ROAD_HALF;
  for (const p of PINCHES) {
    if (s < p.s0 - 12 || s > p.s1 + 12) continue;
    const u = (s - p.s0) / (p.s1 - p.s0);
    const edge = 10 / (p.s1 - p.s0);
    const bump = smooth01(u / edge) * smooth01((1 - u) / edge);
    hw -= p.dip * bump;
  }
  return hw;
}

/** Lateral limit for the rider centre (just inside the barrier line). */
export function xLimitAt(s: number): number {
  return halfWidthAt(s) - 0.34; // tyre + lean clearance: never visually inside the kerb
}
export const START_ALTITUDE = 642; // metres, purely cosmetic HUD value
/** Visible build stamp — bump on every deploy so players/browsers can tell
 *  a fresh build from a cached one at a glance. */
export const BUILD_VERSION = "v27 · 2026-12-21";
export const GATE_S = [300, 600, 900, 1200, 1500, 1800, 2100, 2400, 2700];

export type GamePhase = "menu" | "countdown" | "playing" | "paused" | "finished";
export type ControlName = "left" | "right" | "pedal" | "brake" | "sprint";

export interface BikeSpec {
  id: string;
  nameFa: string;
  nameEn: string;
  descFa: string;
  color: string;
  topSpeed: number; // m/s of pedalling on the flat (downhill goes much faster)
  acceleration: number;
  handling: number;
  stamina: number;
}

export const BIKES: BikeSpec[] = [
  {
    id: "cityline",
    nameFa: "شهری ۰۱",
    nameEn: "CITYLINE",
    descFa: "متعادل و قابل‌اعتماد برای کوچه‌های باریک سنگ‌فرش.",
    color: "#d8ff45",
    topSpeed: 15.0,
    acceleration: 4.2,
    handling: 1.0,
    stamina: 100,
  },
  {
    id: "vapor",
    nameFa: "مسابقه‌ای ویپور",
    nameEn: "VAPOR R",
    descFa: "سبک و تیز؛ در شیب‌ها مثل موشک می‌رود.",
    color: "#ff5d38",
    topSpeed: 17.6,
    acceleration: 4.8,
    handling: 1.14,
    stamina: 115,
  },
  {
    id: "cargo",
    nameFa: "برقی کوهستان",
    nameEn: "E-DH X",
    descFa: "موتور کمکی قوی؛ در این شیب تند فقط سرعت بیشتر می‌خواهی.",
    color: "#5bd9ff",
    topSpeed: 16.4,
    acceleration: 5.4,
    handling: 0.9,
    stamina: 150,
  },
];

/** Alley surface height (y) at distance s. Starts at 0, ends at ≈ -315. */
export function roadHeight(s: number): number {
  const c = Math.cos;
  let h =
    -0.21 * s +
    (0.075 / 0.011) * (c(0.7) - c(0.011 * s + 0.7)) +
    (0.035 / 0.027) * (c(2.0) - c(0.027 * s + 2.0));
  // sudden ledge drops carved into the descent
  for (const d of DROPS) {
    const u = Math.max(0, Math.min(1, (s - d.s) / 1.4));
    if (u > 0) h -= d.h * (u * u * (3 - 2 * u));
  }
  return h;
}

// ── winding (serpentine) centreline ─────────────────────────────────────────
// The alley spirals down in S-curves: heading oscillates up to ~±115° with a
// minimum corner radius of ~24 m. Position is integrated from the heading.
export function headingAt(s: number): number {
  return Math.PI + 1.65 * Math.sin(s * 0.0155) + 0.4 * Math.sin(s * 0.042 + 1.3);
}

/** d(heading)/ds — signed curvature (positive = turning left). */
export function curvatureAt(s: number): number {
  return 1.65 * 0.0155 * Math.cos(s * 0.0155) + 0.4 * 0.042 * Math.cos(s * 0.042 + 1.3);
}

const PATH_MAX = 3350;
const _px: number[] = [0];
const _pz: number[] = [0];
for (let i = 1; i <= PATH_MAX; i++) {
  const th = headingAt(i - 0.5);
  _px.push(_px[i - 1] + Math.sin(th));
  _pz.push(_pz[i - 1] + Math.cos(th));
}

export interface PathFrame {
  x: number;
  z: number;
  yaw: number;
}

/** World position on the centreline at distance s plus a lateral offset. */
export function pathFrameAt(s: number, lateral: number, out?: PathFrame): PathFrame {
  const sc = Math.max(0, Math.min(PATH_MAX, s));
  const i = Math.min(PATH_MAX - 1, Math.floor(sc));
  const t = sc - i;
  const cx = _px[i] + (_px[i + 1] - _px[i]) * t;
  const cz = _pz[i] + (_pz[i + 1] - _pz[i]) * t;
  const yaw = headingAt(sc);
  const r = out ?? { x: 0, z: 0, yaw: 0 };
  r.x = cx - Math.cos(yaw) * lateral;
  r.z = cz + Math.sin(yaw) * lateral;
  r.yaw = yaw;
  return r;
}

/** dh/ds — always negative on this track (downhill). */
export function gradeAt(s: number): number {
  const d = 1.5;
  return (roadHeight(s + d) - roadHeight(s - d)) / (2 * d);
}

/** Pitch angle (rotation.x) that aligns an object facing -Z with the slope. */
export function pitchAt(s: number): number {
  return Math.atan(gradeAt(s));
}

export function altitudeAt(s: number): number {
  return START_ALTITUDE + roadHeight(s);
}

/** Jump ramps (سکو) placed along the descent. */
export const RAMPS = [
  { s: 180, x: 0 },
  { s: 430, x: -0.7 },
  { s: 700, x: 0.6 },
  { s: 980, x: -0.4 },
  { s: 1240, x: 0.5 },
  { s: 1680, x: 0 },
  { s: 1930, x: 0.7 },
  { s: 2200, x: -0.6 },
  { s: 2480, x: 0.4 },
  { s: 2740, x: -0.5 },
];

/** Sudden ledge drops in the alley surface (natural parkour drops). */
export const DROPS = [
  { s: 320, h: 0.9 },
  { s: 560, h: 0.7 },
  { s: 840, h: 1.1 },
  { s: 1110, h: 0.8 },
  { s: 1360, h: 0.9 },
  { s: 1820, h: 0.9 },
  { s: 2060, h: 0.7 },
  { s: 2340, h: 1.1 },
  { s: 2610, h: 0.8 },
  { s: 2860, h: 0.9 },
];

/** Stone stair sections across the alley (rideable, bumpy, jumpable). */
export const STAIRS = [
  { s: 470, len: 7 },
  { s: 1040, len: 8 },
  { s: 1970, len: 7 },
  { s: 2540, len: 8 },
];

/** Painted landing pads right after each ramp. */
export const LANDING_PADS = [
  ...RAMPS.map((r) => ({ s: r.s + 26, x: r.x })),
  ...DROPS.map((d) => ({ s: d.s + 6, x: 0 })),
];

export interface Telemetry {
  speedKmh: number;
  distance: number; // s travelled
  remaining: number;
  altitude: number;
  gradePct: number; // negative = downhill
  staminaPct: number;
  condition: number;
  timeLeft: number;
  elapsed: number;
  score: number;
  combo: number;
  gate: number; // gates passed
  totalGates: number;
  nextGateIn: number; // metres to next gate
  countdown: number;
  message: string;
  messageKey: number;
  airborne: boolean;
  jumps: number;
  camera: "chase" | "rider";
  fps: number;
}

export interface GameResult {
  success: boolean;
  score: number;
  rank: string;
  timeLeft: number;
  elapsed: number;
  topSpeedKmh: number;
  jumps: number;
  gates: number;
  reason: string;
}

export function rankFor(score: number, success: boolean): string {
  if (!success) return "—";
  if (score >= 32000) return "S";
  if (score >= 21000) return "A";
  if (score >= 12000) return "B";
  return "C";
}

/** Persian-formatted number helper for the UI. */
export function faNum(n: number, digits = 0): string {
  return n.toLocaleString("fa-IR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function faTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const two = (v: number) => v.toLocaleString("fa-IR", { minimumIntegerDigits: 2 });
  return `${two(m)}:${two(r)}`;
}
