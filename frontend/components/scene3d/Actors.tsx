import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BoxGeometry, CapsuleGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, RingGeometry, Sphere, SphereGeometry, Vector3, type BufferGeometry, type Material,
} from "three";
import { actorTargets, MAX_ACTORS, type ActorTarget, type Status } from "@/lib/scene3d-entities";
import { routeKey, type TimelinePlayer } from "@/lib/playback";
import type { PlaybackClock } from "@/lib/playback-clock";
import type { FloorPlan, IndustryPack, Vec2 } from "@/lib/scene3d-types";
import { applyPose, createHumanoid, lookFor, type Rig } from "./humanoid";
import { createItem } from "./items";

export interface DoorActivity { entrance: boolean; exit: boolean }

export const statusColors = {
  arriving: "#adbabe", walking: "#adbabe", leaving: "#adbabe",
  waiting: "#e5a84c", late: "#e16756", serving: "#62aed6", resting: "#56b9a4",
} as const;

interface Appearance { root: Group; rig?: Rig; parts: Mesh<BufferGeometry, MeshStandardMaterial>[]; key: string }
interface Actor {
  appearance: Appearance;
  target: ActorTarget;
  path: Vec2[];
  step: number;
  remaining: number;
  age: number;
  exit: boolean;
}
interface Bucket { mesh: InstancedMesh; ids: string[]; size: number; touched: boolean; }
const dark = new Color("#253e43");
const colorScratch = new Color();
const selectedColor = new Color("#eef9ff");
const ringColors = Object.fromEntries(Object.entries(statusColors).map(([status, color]) => [status, new Color(color)])) as Record<Status, Color>;
const standard = new MeshStandardMaterial({ roughness: .84 });
const unlit = new MeshBasicMaterial();
const ring = new RingGeometry(.31, .39, 20).rotateX(-Math.PI / 2);
const shadow = new RingGeometry(0, .31, 16).rotateX(-Math.PI / 2);
const shadowMaterial = new MeshBasicMaterial({ transparent: true, opacity: .17, depthWrite: false });
const lodBody = new CapsuleGeometry(.19, .78, 3, 7);
const lodHead = new SphereGeometry(.115, 8, 6);
const exclamation = new BoxGeometry(.042, .12, .045);
const dot = new SphereGeometry(.027, 6, 4);
const MAX_EXITING = 24;
const MAX_DETAILED = 120;
const STAFF_LIMIT = 160;

function setDoorActivity(doors: DoorActivity, entrance: boolean, exit: boolean) {
  doors.entrance = entrance;
  doors.exit = exit;
}

function createAppearance(target: ActorTarget, pack: IndustryPack, variant: number, staff: boolean): Appearance {
  const key = staff ? "staff:" + variant : target.form === "item" ? "item" : "visitor:" + variant;
  const rig = target.form === "person" ? createHumanoid(lookFor(String(variant), staff ? pack.staff : pack.visitors, staff), variant) : undefined;
  const root = rig?.root ?? createItem(pack.item ?? "box");
  const parts: Appearance["parts"] = [];
  root.traverse(o => { if (o instanceof Mesh) parts.push(o); });
  return { root, rig, parts, key };
}

function poolKey(target: ActorTarget, staff = false) {
  let hash = 0;
  for (const char of target.entityId) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const variant = hash % 32;
  return { variant, key: staff ? "staff:" + variant : target.form === "item" ? "item" : "visitor:" + variant };
}

function travel(plan: FloorPlan, player: TimelinePlayer, actor: Actor, next: ActorTarget): Vec2[] {
  const from = plan.zones.get(actor.target.zoneId);
  const to = plan.zones.get(next.zoneId);
  if (!from || !to || from === to) return [next.slot];
  const direct = plan.routes.get(routeKey(from.nodeId, to.nodeId));
  const transfers = player.transfers.filter(leg => leg.id === next.entityId);
  const index = transfers.findIndex(leg => leg.source === from.nodeId);
  const through: Vec2[] = [];
  if (index >= 0) for (const leg of transfers.slice(index)) {
    const route = plan.routes.get(routeKey(leg.source, leg.target));
    if (route) through.push(...route.points);
    if (leg.target === to.nodeId) break;
  }
  const start = actor.appearance.root.position;
  if (!direct && !through.length) return [next.slot];
  const points: Vec2[] = [];
  if (from.archetype === "consult-room") points.push({ x: start.x, z: actor.target.slot.z + .45 }, { x: from.exit.x, z: actor.target.slot.z + .45 });
  points.push(...(through.length ? through : direct?.points ?? []));
  if (to.archetype === "consult-room") points.push({ x: to.entry.x - .16, z: next.slot.z + .45 }, { x: next.slot.x, z: next.slot.z + .45 });
  points.push(next.slot);
  return points;
}

function fly(actor: Actor, path: Vec2[]) {
  const p = actor.appearance.root.position;
  let x = p.x, z = p.z, length = 0;
  for (const point of path) { length += Math.hypot(point.x - x, point.z - z); x = point.x; z = point.z; }
  actor.path = path;
  actor.step = 0;
  actor.remaining = length;
}

function depart(actor: Actor, points: Vec2[], endpoint: ActorTarget["slot"]) {
  actor.exit = true;
  actor.age = 0;
  fly(actor, points);
  actor.target = { ...actor.target, status: "leaving", slot: endpoint };
}

function place(actor: Actor, dt: number, speed: number, reduced: boolean, elapsed: number, low: boolean, staff: boolean) {
  const { root, rig } = actor.appearance;
  const slot = actor.target.slot;
  let budget = Math.max(1.35 * Math.min(3, Math.sqrt(speed)) * (rig?.look.older ? .72 : 1), actor.remaining / Math.max(.2, 3.8 - actor.age)) * dt;
  actor.age += dt;
  while (budget > 0 && actor.step < actor.path.length && !reduced) {
    const point = actor.path[actor.step];
    const x = point.x - root.position.x, z = point.z - root.position.z;
    const distance = Math.hypot(x, z);
    if (distance <= budget) {
      root.position.set(point.x, 0, point.z);
      actor.step++;
      actor.remaining -= distance;
      budget -= distance;
    } else {
      root.position.x += x / distance * budget;
      root.position.z += z / distance * budget;
      actor.remaining -= budget;
      const angle = Math.atan2(x, z) - root.rotation.y;
      root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 10));
      break;
    }
  }
  const moving = !reduced && actor.step < actor.path.length;
  if (!moving) {
    const foot = slot.pose === "lie" ? .83 : 0;
    root.position.set(slot.x + foot * Math.sin(slot.facing), slot.y ?? 0, slot.z + foot * Math.cos(slot.facing));
    root.scale.setScalar(1);
    root.rotation.y = slot.facing;
  } else root.position.y = actor.target.form === "item" ? .12 + (slot.y ?? 0) * Math.max(0, 1 - actor.remaining / 1.4) : 0;
  if (actor.exit && moving) root.scale.setScalar(Math.min(1, actor.remaining / .55 + .14));
  if (rig && !low) {
    const pose = slot.pose === "item" ? "stand" : slot.pose === "sit" && staff ? "sit-desk" : slot.pose;
    applyPose(rig, moving ? "walk" : pose, elapsed * (rig.look.older ? 8 : 10) + rig.seed, reduced ? 0 : elapsed);
  }
  if (!low) root.updateMatrixWorld(true);
  return moving;
}

export function Actors({ plan, pack, player, clock, reduced, playing, speed, selected, onSelect, simplified, doors }: {
  plan: FloorPlan; pack: IndustryPack; player: TimelinePlayer; clock: PlaybackClock;
  reduced: boolean; playing: boolean; speed: number; selected: string | null; onSelect: (id: string) => void; simplified: boolean; doors: RefObject<DoorActivity>;
}) {
  const scene = useRef<Group>(null);
  const scratch = useMemo(() => ({ node: new Object3D(), camera: new Vector3(), actor: new Vector3() }), []);
  const { invalidate } = useThree();
  const staff = useMemo(() => simplified ? [] : [...plan.zones.values()].flatMap(zone => {
    const slots = zone.archetype === "bed-bay" && pack.form === "person" ? [{
      x: zone.center.x, z: zone.center.z + zone.d / 2 - .54, facing: Math.PI, pose: "stand" as const,
    }] : zone.workers;
    return slots.map((slot, i) => {
      const id = zone.nodeId + ":staff:" + i;
      const target: ActorTarget = { id, entityId: id, zoneId: zone.nodeId, form: "person", slot, status: "serving", waitedSoFar: 0 };
      const { variant } = poolKey(target, true);
      const appearance = createAppearance(target, pack, variant, true);
      appearance.root.position.set(slot.x, slot.y ?? 0, slot.z);
      return { appearance, target, path: [], step: 0, remaining: 0, age: 0, exit: false };
    });
  }).slice(0, STAFF_LIMIT), [plan, pack, simplified]);

  const stateRef = useRef<{
    actors: Map<string, Actor>; pool: Map<string, Appearance[]>; buckets: Map<BufferGeometry, Bucket>;
    lastIndex: number; lastTime: number; forced: boolean; phase: number;
  } | null>(null);
  useLayoutEffect(() => {
    const group = scene.current!;
    const state = {
      actors: new Map<string, Actor>(), pool: new Map<string, Appearance[]>(), buckets: new Map<BufferGeometry, Bucket>(),
      lastIndex: -1, lastTime: -1, forced: true, phase: 0,
    };
    stateRef.current = state;
    const unsubscribe = clock.subscribe(() => { if (clock.forced) state.forced = true; invalidate(); });
    return () => {
      unsubscribe();
      for (const bucket of state.buckets.values()) { group.remove(bucket.mesh); bucket.mesh.dispose(); }
      stateRef.current = null;
    };
  }, [plan, pack, player, clock, invalidate]);

  useFrame(({ camera }, dt) => {
    const state = stateRef.current;
    if (!scene.current || !state) return;
    const group = scene.current;
    const { actors, pool, buckets } = state;
    const snap = state.forced || reduced || player.time < state.lastTime || player.time - state.lastTime > 2;
    if (state.lastIndex !== player.index || state.forced || Math.floor(state.lastTime * 4) !== Math.floor(player.time * 4)) {
      const { targets } = actorTargets(player, plan, pack);
      const seen = new Set<string>();
      const oldIndex = state.lastIndex;
      state.lastIndex = player.index;
      state.lastTime = player.time;
      state.forced = false;
      const release = (actor: Actor) => {
        const key = actor.appearance.key;
        const available = pool.get(key) ?? [];
        if (available.length < 5) { available.push(actor.appearance); pool.set(key, available); }
        actors.delete(actor.target.id);
      };
      for (const next of targets) {
        seen.add(next.id);
        let actor = actors.get(next.id);
        let origin: Vec2 | undefined;
        if (actor && actor.target.form !== next.form) {
          const { x, z } = actor.appearance.root.position;
          const companion = actors.get(next.id + "#person");
          origin = next.form === "person" && companion ? companion.appearance.root.position.clone() : { x, z };
          release(actor);
          actor = undefined;
        }
        if (!actor) {
          const { key, variant } = poolKey(next);
          const appearance = pool.get(key)?.pop() ?? createAppearance(next, pack, variant, false);
          const entity = player.active.get(next.entityId);
          if (!snap && !origin && entity && player.time - entity.createdAt < .6 && next.id === next.entityId) origin = { x: plan.doors.in.x - 1.5, z: plan.doors.in.z };
          appearance.root.position.set(origin?.x ?? next.slot.x, next.slot.y ?? 0, origin?.z ?? next.slot.z);
          actor = { appearance, target: next, age: 0, path: [], step: 0, remaining: 0, exit: false };
          if (!snap && origin) {
            const zone = plan.zones.get(next.zoneId);
            const fromEntrance = origin.x < plan.doors.in.x;
            const entrance = fromEntrance ? [...plan.zones.values()].find(z => z.kind === "source") : undefined;
            const route = entrance && zone ? plan.routes.get(routeKey(entrance.nodeId, zone.nodeId)) : undefined;
            fly(actor, fromEntrance ? [plan.doors.in, ...(route?.points ?? []), next.slot] : [next.slot]);
          }
          actors.set(next.id, actor);
        } else if (snap || actor.target.zoneId !== next.zoneId || actor.target.slot !== next.slot) {
          fly(actor, snap ? [] : travel(plan, player, actor, next));
          actor.age = 0;
        }
        actor.target = next;
        actor.exit = false;
      }
      const finished = new Set<string>();
      if (!snap && oldIndex >= 0) for (let i = oldIndex; i < player.index; i++) {
        const event = player.events[i];
        if (event?.type === "entity_completed") finished.add(event.entity_id);
      }
      let departing = 0;
      for (const [id, actor] of actors) {
        if (seen.has(id)) continue;
        if (snap || id !== actor.target.entityId || departing >= MAX_EXITING || (!actor.exit && !finished.has(id))) {
          release(actor);
          continue;
        }
        departing++;
        if (actor.exit) continue;
        const endpoint = { ...actor.target.slot, x: plan.doors.out.x + 1.5, y: 0, z: plan.doors.out.z, pose: "stand" as const };
        const from = plan.zones.get(actor.target.zoneId);
        const exit = [...plan.zones.values()].find(zone => zone.kind === "sink");
        const route = from && exit ? plan.routes.get(routeKey(from.nodeId, exit.nodeId)) : undefined;
        depart(actor, [...(route?.points ?? []), plan.doors.out, endpoint], endpoint);
      }
      // Instant visits still get a short walk through the building when the replay is running.
      // They have already finished in the timeline and never contribute to occupancy.
      if (playing && departing < MAX_EXITING) for (const id of finished) {
        if (seen.has(id) || actors.has(id) || departing >= MAX_EXITING) continue;
        const legs = player.transfers.filter(leg => leg.id === id);
        if (!legs.length) continue;
        const origin = plan.zones.get(legs[0].source);
        if (!origin) continue;
        const endpoint = { x: plan.doors.out.x + 1.5, y: 0, z: plan.doors.out.z, pose: "stand" as const, facing: Math.PI / 2 };
        const target: ActorTarget = { id, entityId: id, form: origin.form, zoneId: origin.nodeId, slot: endpoint, status: "leaving", waitedSoFar: 0 };
        const { key, variant } = poolKey(target);
        const appearance = pool.get(key)?.pop() ?? createAppearance(target, pack, variant, false);
        const entrance = origin.kind === "source";
        appearance.root.position.set(entrance ? plan.doors.in.x - 1.35 : origin.center.x, 0, entrance ? plan.doors.in.z : origin.center.z);
        const actor = { appearance, target, age: 0, path: [], step: 0, remaining: 0, exit: true };
        const path = legs.flatMap(leg => plan.routes.get(routeKey(leg.source, leg.target))?.points ?? []);
        fly(actor, [...(entrance ? [plan.doors.in] : []), ...path, plan.doors.out, endpoint]);
        actors.set(id, actor);
        departing++;
      }
    }
    if (reduced && snap) for (const actor of actors.values()) actor.path = [];
    for (const bucket of buckets.values()) { bucket.mesh.count = 0; bucket.touched = false; }

    const emit = (geometry: BufferGeometry, node: Object3D, color: Color, id: string, material: Material = standard) => {
      let bucket = buckets.get(geometry);
      if (!bucket) {
        const size = (MAX_ACTORS + MAX_EXITING + STAFF_LIMIT) * 6;
        const mesh = new InstancedMesh(geometry, material, size);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = material === standard;
        mesh.boundingSphere = new Sphere(new Vector3(), Math.hypot(plan.bounds.maxX - plan.bounds.minX, plan.bounds.maxZ - plan.bounds.minZ) + 15);
        mesh.userData = { ids: [] as string[] };
        bucket = { mesh, ids: mesh.userData.ids, size, touched: false };
        group.add(mesh);
        buckets.set(geometry, bucket);
      }
      const i = bucket.mesh.count;
      if (i >= bucket.size) return;
      bucket.mesh.setMatrixAt(i, node.matrixWorld);
      bucket.mesh.setColorAt(i, color);
      bucket.ids[i] = id;
      bucket.mesh.count++;
      bucket.touched = true;
    };

    let animations = false;
    const stepTime = Math.min(dt, .07);
    if (playing) state.phase += stepTime;
    const poseTime = state.phase;
    const doorActivity = doors.current;
    setDoorActivity(doorActivity, false, false);
    const location = scratch.node;
    const drawAt = (geo: BufferGeometry, color: Color, x: number, y: number, z: number, size: number, id: string, material?: MeshBasicMaterial) => {
      location.position.set(x, y, z);
      location.scale.setScalar(size);
      location.updateMatrixWorld();
      emit(geo, location, color, id, material);
    };
    let detailCount = 0;
    const draw = (actor: Actor, employee = false) => {
      const { root, rig, parts } = actor.appearance;
      const { entityId, status } = actor.target;
      const id = employee ? "" : entityId;
      const at = actor.target.slot;
      const far = scratch.actor.set(at.x, at.y ?? 0, at.z).distanceToSquared(scratch.camera) > 45 ** 2;
      const low = Boolean(rig && entityId !== selected && (simplified || (actors.size > MAX_DETAILED && (far || detailCount >= 90))));
      if (!low) detailCount++;
      const advancing = playing || (actor.exit && player.time >= player.duration);
      const moving = place(actor, advancing ? stepTime : 0, speed, reduced, poseTime, low, employee);
      animations ||= moving && advancing;
      if (actor.exit && !moving) {
        const list = pool.get(actor.appearance.key) ?? [];
        if (list.length < 5) { list.push(actor.appearance); pool.set(actor.appearance.key, list); }
        actors.delete(actor.target.id);
        return;
      }
      const { x, y, z } = root.position;
      if (!employee) setDoorActivity(doorActivity,
        doorActivity.entrance || (x - plan.doors.in.x) ** 2 + (z - plan.doors.in.z) ** 2 < 9,
        doorActivity.exit || (x - plan.doors.out.x) ** 2 + (z - plan.doors.out.z) ** 2 < 9,
      );
      if (rig && low) {
        const seated = actor.target.slot.pose === "sit" && !moving;
        drawAt(lodBody, colorScratch.set(rig.look.shirt), x, y + (seated ? .55 : .82), z, seated ? .72 : 1, id);
        drawAt(lodHead, colorScratch.set(rig.look.skin), x, y + (seated ? 1.12 : 1.67), z, 1, id);
      } else for (const part of parts) emit(part.geometry, part, part.material.color, id);
      drawAt(shadow, dark, x, .041, z, 1, "", shadowMaterial);
      if (employee) return;
      drawAt(ring, entityId === selected ? selectedColor : ringColors[moving && status !== "leaving" ? "walking" : status], x, .047, z, entityId === selected ? 1.45 : 1, id, unlit);
      if (status === "late") {
        const height = y + (rig ? actor.target.slot.pose === "sit" && !moving ? 1.37 : 1.96 : .58);
        drawAt(exclamation, ringColors.late, x, height, z, 1, id, unlit);
        drawAt(dot, ringColors.late, x, height - .10, z, 1, id, unlit);
      }
    };
    scratch.camera.setFromMatrixPosition(camera.matrixWorld);
    staff.forEach(employee => {
      const zone = plan.zones.get(employee.target.zoneId);
      if (playing && !reduced && zone?.archetype === "bed-bay" && employee.step >= employee.path.length) {
        const slot = employee.target.slot;
        const x = zone.center.x + (slot.x <= zone.center.x ? 1 : -1) * Math.max(.3, zone.w / 2 - 1);
        const next = { ...slot, x, facing: slot.x <= zone.center.x ? -Math.PI / 2 : Math.PI / 2 };
        fly(employee, [next]);
        employee.target = { ...employee.target, slot: next };
        employee.age = 0;
      }
      draw(employee, true);
    });
    actors.forEach(actor => draw(actor));
    for (const bucket of buckets.values()) if (bucket.touched) {
      bucket.mesh.instanceMatrix.needsUpdate = true;
      if (bucket.mesh.instanceColor) bucket.mesh.instanceColor.needsUpdate = true;
    }
    if (animations) invalidate();
  });
  return <group ref={scene} onClick={event => {
    if (event.delta > 5 || event.instanceId === undefined) return;
    const id = event.object.userData.ids?.[event.instanceId] as string | undefined;
    if (id) { event.stopPropagation(); onSelect(id); }
  }} />;
}
