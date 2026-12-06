import type { SimulationModel, SimulationNode } from "../types/simulation";
import type { FloorPlan, IndustryPack, Route, Slot, Vec2, Wall, Zone } from "./scene3d-types";
import { ARCHETYPES, bedSlots, itemSlots, lineSlots, roomSlots, seatingSlots, stationSlots, toWorld } from "./scene3d-archetypes";
import { routeKey } from "./playback";
import { archetypeFor, formFor } from "./scene3d-resolve";

const PX = 40, GAP = 2.4, MAX_SLOTS = 40;

function arrivalRate(model: SimulationModel) {
  return model.nodes.reduce((s, n) => n.type === "source" ? s + 1 / Math.max(.01, n.config.mean_interarrival_time) : s, 0);
}

function rankLayout(model: SimulationModel): Map<string, Vec2> {
  const out = new Map<string, Vec2>(), rank = new Map<string, number>();
  const incoming = new Map(model.nodes.map(n => [n.id, 0]));
  for (const e of model.edges) incoming.set(e.target, (incoming.get(e.target) ?? 0) + 1);
  const outgoing = new Map<string, string[]>();
  for (const edge of model.edges) {
    const targets = outgoing.get(edge.source) ?? [];
    targets.push(edge.target);
    outgoing.set(edge.source, targets);
  }
  const queue = model.nodes.filter(n => !incoming.get(n.id)).map(n => n.id);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const to of outgoing.get(id) ?? []) {
      rank.set(to, Math.max(rank.get(to) ?? 0, (rank.get(id) ?? 0) + 1));
      const left = (incoming.get(to) ?? 1) - 1;
      incoming.set(to, left);
      if (!left) queue.push(to);
    }
  }
  const lanes = new Map<number, number>();
  for (const n of model.nodes) {
    const r = rank.get(n.id) ?? 0, lane = lanes.get(r) ?? 0; lanes.set(r, lane + 1);
    out.set(n.id, { x: r * 12, z: lane * 9 });
  }
  return out;
}

function zoneFor(node: SimulationNode, pack: IndustryPack, rate: number): Omit<Zone, "center" | "entry" | "exit" | "label"> & { local: { wait: Slot[]; service: Slot[]; workers: Slot[]; walls: Wall[]; closed: { worker: Slot; service: Slot }[] } } {
  const archetype = archetypeFor(node, pack), spec = ARCHETYPES[archetype], form = formFor(archetype, pack);
  let wait: Slot[] = [], service: Slot[] = [], workers: Slot[] = [], walls: Wall[] = [];
  const closed: { worker: Slot; service: Slot }[] = [];
  let w = spec.min.w, d = spec.min.d;
  switch (node.type) {
    case "queue": {
      const n = Math.min(node.config.capacity ?? 24, MAX_SLOTS);
      wait = archetype === "seating" ? seatingSlots(n) : archetype === "standing-line" ? lineSlots(n)
        : itemSlots(n, Math.ceil(Math.sqrt(n * 3)), spec.pitchX, spec.pitchZ);
      break;
    }
    case "process": {
      const n = Math.min(node.config.resource_count, 12);
      const spare = form === "person" && n === 1 && ["consult-room", "service-counter", "checkout", "front-desk"].includes(archetype) ? 1 : 0;
      if (archetype === "consult-room") ({ service, workers, walls } = roomSlots(n + spare));
      else ({ service, workers } = stationSlots(n + spare, spec.pitchX, spec.workerPose, spec.servicePose));
      if (spare) closed.push({ worker: workers.pop()!, service: service.pop()! });
      if (form === "item") service = service.map(s => ({ ...s, pose: "item", y: .83, z: s.z - .65 }));
      else service = service.map(s => s.pose === "item" ? { ...s, pose: "sit" } : s);
      const front = archetype === "consult-room" ? 2.7 * Math.ceil(n / 2) + .55 : 2;
      wait = lineSlots(Math.min(8, 2 * n)).map(s => ({ ...s, z: s.z + front + 1, ...(form === "item" ? { pose: "item" as const, y: .18 } : {}) }));
      break;
    }
    case "delay": {
      const n = Math.max(2, Math.min(12, Math.ceil(rate * node.config.mean_delay * 1.5)));
      wait = archetype === "bed-bay" ? bedSlots(n) : archetype === "seating" ? seatingSlots(n)
        : archetype === "browse-aisles" ? seatingSlots(n, "stand") : itemSlots(n, Math.min(6, n), spec.pitchX, spec.pitchZ);
      if (form === "person" && (archetype === "pickup-shelf" || archetype === "holding-bay")) wait = lineSlots(n).map(slot => ({ ...slot, z: slot.z + 1 }));
      service = wait;
      break;
    }
    case "source": case "sink": wait = form === "item" ? itemSlots(4, 2, 1.4, 1.4, .15) : lineSlots(8); break;
    case "decision": wait = [{ x: 0, z: 0, facing: 0, pose: form === "item" ? "item" : "stand" }]; break;
  }
  const all = [...wait, ...service, ...workers, ...closed.flatMap(pair => [pair.worker, pair.service])];
  if (all.length) {
    const xs = all.map(s => s.x), zs = all.map(s => s.z);
    w = Math.max(w, 2 * Math.max(...xs.map(Math.abs)) + 2.4);
    d = Math.max(d, 2 * Math.max(...zs.map(Math.abs)) + (archetype === "bed-bay" ? 3.5 : 2.4));
  }

  for (const { a, b } of walls) {
    w = Math.max(w, 2 * Math.max(Math.abs(a.x), Math.abs(b.x)) + .42);
    d = Math.max(d, 2 * Math.max(Math.abs(a.z), Math.abs(b.z)) + .42);
  }

  return {
    nodeId: node.id, name: node.name, kind: node.type, archetype, form, w, d,
    waitSlots: [], serviceSlots: [], workers: [], overflow: [], walls: [],
    floor: pack.zoneFloors[archetype] ?? pack.floor,
    local: { wait, service, workers, walls, closed },
  };
}

/** Preserve builder lanes while leaving space for halls between rooms. */
function relax(zones: { center: Vec2; w: number; d: number }[]) {
  const original = zones.map(zone => ({ ...zone.center }));
  for (let it = 0; it < 40; it++) {
    let moved = false;
    for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
      const a = zones[i], b = zones[j];
      const ox = (a.w + b.w) / 2 + GAP - Math.abs(a.center.x - b.center.x);
      const oz = (a.d + b.d) / 2 + GAP - Math.abs(a.center.z - b.center.z);
      if (ox > 1e-7 && oz > 1e-7) {
        moved = true;
        const sameLane = Math.abs(original[j].z - original[i].z) < 1.2;
        if (sameLane || ox < oz) { const s = Math.sign(original[j].x - original[i].x) || Math.sign(b.center.x - a.center.x) || 1; a.center.x -= s * ox / 2; b.center.x += s * ox / 2; }
        else { const s = Math.sign(b.center.z - a.center.z) || 1; a.center.z -= s * oz / 2; b.center.z += s * oz / 2; }
      }
    }
    if (!moved) return;
  }
  // Finish dense or coincident layouts without relying on convergence.
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    for (let j = 0; j < i; j++) {
      const other = zones[j];
      if (Math.abs(zone.center.x - other.center.x) >= (zone.w + other.w) / 2 + GAP) continue;
      const gap = (zone.d + other.d) / 2 + GAP;
      if (Math.abs(zone.center.z - other.center.z) >= gap - 1e-6) continue;
      zone.center.z = other.center.z + gap;
      j = -1;
    }
  }
}

/** Route the hallway outside unrelated rooms, keeping the shorter dogleg when it fits. */
function route(from: Zone, to: Zone, zones: Zone[], bounds: FloorPlan["bounds"]): Route {
  const obstacles = zones.filter(zone => zone !== from && zone !== to).map(zone => ({
    left: zone.center.x - zone.w / 2 - .45, right: zone.center.x + zone.w / 2 + .45,
    back: zone.center.z - zone.d / 2 - .45, front: zone.center.z + zone.d / 2 + .45,
  }));
  const start = from.exit, end = to.entry;
  const valid = (points: Vec2[]) => points.slice(1).every((b, i) => {
    const a = points[i];
    return !obstacles.some(rect => a.x === b.x
      ? a.x > rect.left && a.x < rect.right && Math.min(a.z, b.z) < rect.front && Math.max(a.z, b.z) > rect.back
      : a.z > rect.back && a.z < rect.front && Math.min(a.x, b.x) < rect.right && Math.max(a.x, b.x) > rect.left);
  });
  const distance = (points: Vec2[]) => points.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - points[i].x, b.z - points[i].z), 0);
  const midX = (start.x + end.x) / 2;
  const direct = [start, { x: midX, z: start.z }, { x: midX, z: end.z }, end];
  let points = direct;
  if (start.x > end.x || !valid(direct)) {
    const outX = start.x + .7, inX = end.x - .7;
    const lanes = [bounds.minZ + .9, bounds.maxZ - .9, ...obstacles.flatMap(rect => [rect.back, rect.front])];
    let length = Infinity;
    for (const z of lanes) {
      if (start.x > end.x && (Math.abs(z - from.center.z) < from.d / 2 + .45 || Math.abs(z - to.center.z) < to.d / 2 + .45)) continue;
      const path = [start, { x: outX, z: start.z }, { x: outX, z }, { x: inX, z }, { x: inX, z: end.z }, end];
      const cost = distance(path);
      if (cost < length && valid(path)) { points = path; length = cost; }
    }
  }
  points = points.filter((point, i) => i === 0 || point.x !== points[i - 1].x || point.z !== points[i - 1].z);
  return { key: routeKey(from.nodeId, to.nodeId), from: from.nodeId, to: to.nodeId, points, length: distance(points) };
}

export function buildFloorPlan(model: SimulationModel, pack: IndustryPack): FloorPlan {
  const rate = arrivalRate(model);
  const raw = model.nodes.map(n => ({ ...zoneFor(n, pack, rate), center: { x: n.position.x / PX, z: n.position.y / PX } }));
  const spread = Math.max(...(["x", "z"] as const).map(axis => Math.max(...raw.map(z => z.center[axis])) - Math.min(...raw.map(z => z.center[axis]))));
  if (spread < 3) { const r = rankLayout(model); raw.forEach(z => { z.center = { ...r.get(z.nodeId)! }; }); }
  relax(raw);
  // Normalise around origin.
  const cx = !raw.length ? 0 : (Math.min(...raw.map(z => z.center.x - z.w / 2)) + Math.max(...raw.map(z => z.center.x + z.w / 2))) / 2;
  const cz = !raw.length ? 0 : (Math.min(...raw.map(z => z.center.z - z.d / 2)) + Math.max(...raw.map(z => z.center.z + z.d / 2))) / 2;
  const zones = new Map<string, Zone>();
  for (const r of raw) {
    const center = { x: r.center.x - cx, z: r.center.z - cz };
    const zone: Zone = {
      nodeId: r.nodeId, name: r.name, kind: r.kind, archetype: r.archetype, form: r.form, w: r.w, d: r.d, floor: r.floor,
      center,
      entry: { x: center.x - r.w / 2, z: center.z },
      exit: { x: center.x + r.w / 2, z: center.z },
      waitSlots: r.local.wait.map(s => toWorld(s, center)),
      serviceSlots: r.local.service.map(s => toWorld(s, center)),
      workers: r.local.workers.map(s => toWorld(s, center)),
      closedStations: r.local.closed.map(({ worker, service }) => ({ worker: toWorld(worker, center), service: toWorld(service, center) })),
      overflow: Array.from({ length: 12 }, (_, i) => ({
        x: center.x + (i % 6 - 2.5) * Math.min(.65, r.w / 7),
        z: center.z + r.d / 2 + .48 + Math.floor(i / 6) * .68,
        facing: Math.PI, pose: r.form === "item" ? "item" : "stand",
      })),
      walls: r.local.walls.map(wl => ({ ...wl, a: { x: wl.a.x + center.x, z: wl.a.z + center.z }, b: { x: wl.b.x + center.x, z: wl.b.z + center.z } })),
      label: { x: center.x, y: r.kind === "process" ? 2.3 : 1.75, z: center.z - r.d / 2 + .4 },
    };
    zones.set(zone.nodeId, zone);
  }
  const all = [...zones.values()];
  const bounds = {
    minX: Math.min(...(all.length ? [] : [-4]), ...all.map(z => z.center.x - z.w / 2)) - 3, maxX: Math.max(...(all.length ? [] : [4]), ...all.map(z => z.center.x + z.w / 2)) + 3,
    minZ: Math.min(...(all.length ? [] : [-4]), ...all.map(z => z.center.z - z.d / 2)) - 3, maxZ: Math.max(...(all.length ? [] : [4]), ...all.map(z => z.center.z + z.d / 2)) + 3,
  };
  const routes = new Map<string, Route>();
  for (const e of model.edges) {
    const a = zones.get(e.source), b = zones.get(e.target);
    if (a && b) { const rt = route(a, b, all, bounds); routes.set(rt.key, rt); }
  }
  const src = all.find(z => z.kind === "source") ?? all[0], snk = all.find(z => z.kind === "sink") ?? all[all.length - 1];
  const doors = { in: { x: bounds.minX, z: src?.center.z ?? 0 }, out: { x: bounds.maxX, z: snk?.center.z ?? 0 } };
  let companion: Zone | undefined;
  if (pack.companionWait && all.length) {
    const seats = seatingSlots(16);
    const c = { x: bounds.maxX - 6, z: bounds.maxZ + 1 };
    companion = {
      nodeId: "__companion__", name: "Waiting for your order", kind: "queue", archetype: "seating", form: "person",
      center: c, w: 8, d: 5, entry: { x: c.x - 4, z: c.z }, exit: { x: c.x + 4, z: c.z },
      waitSlots: seats.map(s => toWorld(s, c)), serviceSlots: [], workers: [], overflow: [], walls: [],
      floor: "oak", label: { x: c.x, y: 2.2, z: c.z - 2 },
    };
    bounds.maxZ += 5;
  }
  const shell: Wall[] = [
    { a: { x: bounds.minX, z: bounds.minZ }, b: { x: bounds.maxX, z: bounds.minZ }, height: 2.9 },
    { a: { x: bounds.minX, z: bounds.minZ }, b: { x: bounds.minX, z: bounds.maxZ }, height: 2.9, door: { at: (doors.in.z - bounds.minZ) / (bounds.maxZ - bounds.minZ), width: 3.6 } },
    { a: { x: bounds.maxX, z: bounds.minZ }, b: { x: bounds.maxX, z: bounds.maxZ }, height: 2.9, door: { at: (doors.out.z - bounds.minZ) / (bounds.maxZ - bounds.minZ), width: 3.6 } },
  ]; // front (max z) stays open: cut-away
  return { zones, routes, companion, shell, doors, bounds };
}
