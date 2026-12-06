import type { Archetype, Pose, Slot, Wall, Vec2 } from "./scene3d-types";

export interface ArchetypeSpec {
  walls: "none" | "low" | "rooms" | "rail" | "cage";
  waitPose: Pose; servicePose: Pose; workerPose: Pose;
  /** metres of zone per slot, used for size and spacing */
  pitchX: number; pitchZ: number;
  min: { w: number; d: number };
}

export const ARCHETYPES: Record<Archetype, ArchetypeSpec> = {
  "entrance":        { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "stand", pitchX: .6, pitchZ: .6, min: { w: 4, d: 5 } },
  "loading-dock":    { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "work",  pitchX: 1.4, pitchZ: 1.4, min: { w: 6, d: 6 } },
  "phone-lines":     { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "stand", pitchX: .5, pitchZ: .5, min: { w: 3, d: 3 } },
  "front-desk":      { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "sit",   pitchX: 2, pitchZ: .6, min: { w: 6, d: 6 } },
  "service-counter": { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "stand", pitchX: 1.8, pitchZ: .6, min: { w: 5, d: 5 } },
  "checkout":        { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "sit",   pitchX: 2.4, pitchZ: .6, min: { w: 6, d: 6 } },
  "consult-room":    { walls: "rooms", waitPose: "sit",   servicePose: "sit",   workerPose: "sit",   pitchX: 6.2, pitchZ: 5.4, min: { w: 6.2, d: 5.4 } },
  "agent-desk":      { walls: "low",   waitPose: "item",  servicePose: "item",  workerPose: "sit",   pitchX: 1.8, pitchZ: 2.2, min: { w: 5, d: 5 } },
  "workstation":     { walls: "low",   waitPose: "stand", servicePose: "stand", workerPose: "work",  pitchX: 2.4, pitchZ: 2.6, min: { w: 5, d: 5 } },
  "kitchen-line":    { walls: "rail",  waitPose: "item",  servicePose: "item",  workerPose: "work",  pitchX: 1.6, pitchZ: 2.4, min: { w: 6, d: 5 } },
  "machine":         { walls: "cage",  waitPose: "item",  servicePose: "item",  workerPose: "work",  pitchX: 3.2, pitchZ: 3.6, min: { w: 6, d: 6 } },
  "packing-bench":   { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "work",  pitchX: 2.2, pitchZ: 2.4, min: { w: 5, d: 5 } },
  "seating":         { walls: "none",  waitPose: "sit",   servicePose: "sit",   workerPose: "stand", pitchX: .7, pitchZ: 2.2, min: { w: 6, d: 6 } },
  "standing-line":   { walls: "rail",  waitPose: "stand", servicePose: "stand", workerPose: "stand", pitchX: .6, pitchZ: 1.0, min: { w: 4, d: 4 } },
  "call-board":      { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "stand", pitchX: .45, pitchZ: .45, min: { w: 4, d: 3 } },
  "conveyor-buffer": { walls: "rail",  waitPose: "item",  servicePose: "item",  workerPose: "stand", pitchX: .7, pitchZ: 1.2, min: { w: 6, d: 3 } },
  "pallet-rack":     { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "work",  pitchX: 1.3, pitchZ: 1.6, min: { w: 6, d: 5 } },
  "bed-bay":         { walls: "low",   waitPose: "lie",   servicePose: "lie",   workerPose: "stand", pitchX: 2.4, pitchZ: 3,   min: { w: 6, d: 6 } },
  "pickup-shelf":    { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "stand", pitchX: .6, pitchZ: .6, min: { w: 4, d: 3 } },
  "holding-bay":     { walls: "rail",  waitPose: "item",  servicePose: "item",  workerPose: "stand", pitchX: 1.2, pitchZ: 1.2, min: { w: 5, d: 4 } },
  "browse-aisles":   { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "stand", pitchX: 1.6, pitchZ: 2.4, min: { w: 8, d: 7 } },
  "junction":        { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "stand", pitchX: 1, pitchZ: 1, min: { w: 2, d: 2 } },
  "exit":            { walls: "none",  waitPose: "stand", servicePose: "stand", workerPose: "stand", pitchX: .6, pitchZ: .6, min: { w: 4, d: 5 } },
  "shipping-dock":   { walls: "none",  waitPose: "item",  servicePose: "item",  workerPose: "work",  pitchX: 1.4, pitchZ: 1.4, min: { w: 6, d: 6 } },
};

/** Grid of seats facing the camera (+z) with an aisle every 4 seats. Local coords (zone centre = 0,0). */
export function seatingSlots(n: number, pose: Pose = "sit"): Slot[] {
  const perRow = Math.min(8, Math.max(4, Math.ceil(Math.sqrt(n * 2))));
  const out: Slot[] = [];
  const rows = Math.ceil(n / perRow);
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / perRow), c = i % perRow;
    const aisle = c >= perRow / 2 ? 1.2 : 0;
    out.push({ x: (c - (perRow - 1) / 2) * .7 + aisle - .6, z: (r - (rows - 1) / 2) * 2.2, facing: 0, pose });
  }
  return out;
}

/** Snake line between rope posts: 8 per lane, lanes 1 m apart, facing the service point (−x). */
export function lineSlots(n: number, pose: Pose = "stand"): Slot[] {
  const out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const lane = Math.floor(i / 8), k = i % 8, dir = lane % 2 ? -1 : 1;
    out.push({ x: (dir > 0 ? k : 7 - k) * .6 - 2.1, z: lane - (Math.ceil(n / 8) - 1) / 2, facing: -Math.PI / 2, pose });
  }
  return out;
}

/** Stations side by side: worker behind (−z), visitor/item in front (+z). */
export function stationSlots(n: number, pitch: number, workerPose: Pose, servicePose: Pose) {
  const service: Slot[] = [], workers: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch;
    workers.push({ x, z: -.9, facing: 0, pose: workerPose });
    service.push({ x, z: .7, facing: Math.PI, pose: servicePose });
  }
  return { service, workers };
}

/** Private rooms share a central hall. Ceiling-height walls stay at the shell. */
export function roomSlots(n: number) {
  const service: Slot[] = [], workers: Slot[] = [], walls: Wall[] = [];
  const width = 6.2, depth = 5.4, columns = Math.min(n, 2), rows = Math.ceil(n / columns);
  for (let i = 0; i < n; i++) {
    const col = i % columns, row = Math.floor(i / columns);
    const cx = (col - (columns - 1) / 2) * (width + 1.35);
    const cz = (row - (rows - 1) / 2) * depth;
    workers.push({ x: cx + 1.7, z: cz - 2.25, facing: 0, pose: "sit" });
    service.push({ x: cx + .3, z: cz - .45, facing: Math.PI, pose: "sit" });
    const z1 = cz - depth / 2, z2 = cz + depth / 2, x1 = cx - width / 2, x2 = cx + width / 2;
    walls.push({ a: { x: x1, z: z1 }, b: { x: x2, z: z1 }, height: 1.6 });
    if (i + columns >= n) walls.push({ a: { x: x1, z: z2 }, b: { x: x2, z: z2 }, height: 1.6 });
    for (const x of [x1, x2]) walls.push({ a: { x, z: z1 }, b: { x, z: z2 }, height: 1.6, door: { at: .5, width: 1.4 } });
  }
  return { service, workers, walls };
}

/** Beds share a central aisle, with room for equipment between beds. */
export function bedSlots(n: number): Slot[] {
  const columns = Math.min(n, 4), rows = Math.ceil(n / columns);
  return Array.from({ length: n }, (_, i) => ({
    x: (i % columns - (columns - 1) / 2) * 2.28,
    z: (Math.floor(i / columns) - (rows - 1) / 2) * 2.8,
    facing: 0, pose: "lie", y: .72,
  }));
}

/** Items on a belt / shelf / rack: dense grid, item pose. */
export function itemSlots(n: number, cols: number, pitchX: number, pitchZ: number, y = .9): Slot[] {
  return Array.from({ length: n }, (_, i) => ({
    x: ((i % cols) - (cols - 1) / 2) * pitchX, z: (Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2) * pitchZ, facing: 0, pose: "item" as const, y,
  }));
}

export const toWorld = (s: Slot, c: Vec2): Slot => ({ ...s, x: s.x + c.x, z: s.z + c.z });
