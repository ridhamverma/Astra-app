import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry, Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, SphereGeometry, Vector3, type Group,
} from "three";
import type { FloorPlan, IndustryPack, Wall, Zone } from "@/lib/scene3d-types";
import type { LiveFloor } from "@/lib/scene3d-copy";
import type { TimelinePlayer } from "@/lib/playback";
import { exteriorProps, zoneProps, type Build, type Part, type Shape } from "./props";
import { floorTexture } from "./textures";
import type { DoorActivity } from "./Actors";

const staticGeometry = {
  box: new BoxGeometry(1, 1, 1), round: new CylinderGeometry(.5, .5, 1, 10),
  leaf: new SphereGeometry(.5, 9, 6), sphere: new SphereGeometry(.5, 9, 6),
};
const solid = new MeshStandardMaterial({ roughness: .88 });

function Batch({ parts, shape }: { parts: Part[]; shape: Shape }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const pose = new Object3D(), color = new Color();
    parts.forEach(({ at, size, angle, color: hex }, i) => {
      pose.position.set(...at);
      pose.scale.set(...size);
      pose.rotation.y = angle;
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      mesh.setColorAt(i, color.set(hex));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);
  return <instancedMesh ref={ref} args={[staticGeometry[shape], solid, parts.length]} castShadow receiveShadow />;
}

function wallParts(add: Build, wall: Wall, paint: string, windows: boolean) {
  const { a, b, height, door } = wall;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const angle = -Math.atan2(b.z - a.z, b.x - a.x);
  const part = (start: number, end: number, y: number, h: number, depth: number, color: string, offset = 0) => {
    if (end - start < .035) return;
    const t = (start + end) / (2 * length);
    add(color, end - start, h, depth, a.x + (b.x - a.x) * t + offset * Math.sin(angle), y, a.z + (b.z - a.z) * t + offset * Math.cos(angle), angle);
  };
  const split = door && Math.max(0, door.at * length - door.width / 2);
  const end = door && Math.min(length, door.at * length + door.width / 2);
  const segments = door && split !== undefined && end !== undefined ? [[0, split], [end, length]] : [[0, length]];
  for (const [left, right] of segments) {
    part(left, right, height / 2, height, .23, paint);
    part(left, right, height, .063, .266, "#647476");
    part(left, right, .075, .15, .27, "#9a9f96");
    if (windows) for (let pos = left + 1.1; pos < right - 2.8; pos += 5) {
      part(pos, pos + 2.36, 1.91, 1.28, .052, "#536d74", .131);
      part(pos + .07, pos + 2.29, 1.93, 1.12, .045, "#95b7c3", .161);
      part(pos + .07, pos + 2.29, 1.62, .47, .045, "#b7c9bb", .179);
      part(pos + 1.15, pos + 1.21, 1.93, 1.12, .045, "#607a80", .191);
      part(pos - .05, pos + 2.41, 1.31, .08, .24, "#e0dfcc", .163);
    }
  }
  if (door && split !== undefined && end !== undefined) {
    for (const side of [split, end]) part(side - .075, side + .075, height / 2, height, .25, "#7a8c8b");
    if (height > 2.5) part(split, end, height - .14, .29, .24, "#647476");
  }
}

const doorGlass = new MeshStandardMaterial({ color: "#81bdd2", transparent: true, opacity: .4, roughness: .18, depthWrite: false });
function Doors({ plan, activity, reduced }: { plan: FloorPlan; activity: RefObject<DoorActivity>; reduced: boolean }) {
  const refs = useRef<(Group | null)[]>([]);
  useFrame(({ invalidate }, dt) => {
    for (let index = 0; index < 2; index++) {
      const close = index === 0 ? activity.current.entrance : activity.current.exit;
      for (let i = 0; i < 2; i++) {
        const pane = refs.current[index * 2 + i];
        if (!pane) continue;
        const target = (i ? 1 : -1) * (close ? 1.79 : .86);
        if (reduced || Math.abs(target - pane.position.z) < .01) pane.position.z = target;
        else { pane.position.z += (target - pane.position.z) * (1 - Math.exp(-dt * 9)); invalidate(); }
      }
    }
  });
  return <>{[plan.doors.in, plan.doors.out].map((door, index) => <group key={index} position={[door.x, 0, door.z]}>
    {[0, 1].map(i => <group key={i} ref={node => { refs.current[index * 2 + i] = node; }} position-z={i ? .86 : -.86}>
      <mesh geometry={staticGeometry.box} material={doorGlass} scale={[.082, 2.26, 1.69]} position-y={1.22} />
      {[.16, 2.34].map(y => <mesh key={y} geometry={staticGeometry.box} material={solid} scale={[.094, .075, 1.71]} position-y={y} />)}
    </group>)}
  </group>)}</>;
}

function AreaHighlight({ zone, animated }: { zone: Zone; animated: boolean }) {
  const material = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (material.current) material.current.opacity = animated ? .18 + .025 * Math.sin(clock.elapsedTime * 3.4) : .19;
  });
  return <mesh rotation-x={-Math.PI / 2} position-y={.026}>
    <planeGeometry args={[zone.w, zone.d]} />
    <meshBasicMaterial ref={material} color="#559ecf" opacity={.19} transparent depthWrite={false} />
  </mesh>;
}

export function FloorZone({ zone, live, crowding, slow, selected, animated, simplified, onSelect }: {
  zone: Zone; live?: LiveFloor; crowding: boolean; slow: boolean; selected: boolean; animated: boolean; simplified: boolean; onSelect: () => void;
}) {
  const texture = useMemo(() => simplified ? null : floorTexture(zone.floor, zone.w, zone.d), [zone, simplified]);
  useEffect(() => () => texture?.dispose(), [texture]);
  const current = live?.zones.get(zone.nodeId);
  const intensity = slow ? .52 : Math.min(.46, (current?.waiting ?? 0) / Math.max(1, zone.waitSlots.length) * .36 + (current?.late ? .20 : 0));
  return <group position={[zone.center.x, 0, zone.center.z]}>
    <mesh rotation-x={-Math.PI / 2} position-y={.017} receiveShadow onClick={event => { if (event.delta <= 5) { event.stopPropagation(); onSelect(); } }}>
      <planeGeometry args={[zone.w, zone.d]} />
      <meshStandardMaterial map={texture} bumpMap={texture} bumpScale={.025} color={texture ? "#ffffff" : "#b4c0b7"} roughness={.91} />
    </mesh>
    {crowding && intensity > .02 && <mesh rotation-x={-Math.PI / 2} position-y={.022}>
      <planeGeometry args={[zone.w, zone.d]} />
      <meshBasicMaterial color={slow || current?.late ? "#b93c3e" : "#d58b40"} opacity={intensity} transparent depthWrite={false} />
    </mesh>}
    {selected && <AreaHighlight zone={zone} animated={animated} />}
  </group>;
}

export function Building({ plan, pack, doors, reduced, simplified, showFlow }: { plan: FloorPlan; pack: IndustryPack; doors: RefObject<DoorActivity>; reduced: boolean; simplified: boolean; showFlow: boolean }) {
  const batches = useMemo(() => {
    const parts: Record<Shape, Part[]> = { box: [], round: [], leaf: [], sphere: [] };
    const add: Build = (color, w, h, d, x, y, z, angle = 0, shape = "box") => parts[shape].push({ shape, color, size: [w,h,d], at: [x,y,z], angle });
    const b = plan.bounds, width = b.maxX - b.minX, depth = b.maxZ - b.minZ;
    const x = (b.maxX + b.minX) / 2, z = (b.maxZ + b.minZ) / 2;
    add("#344449", width + .65, .53, depth + .66, x, -.34, z);
    add("#7e9695", width + .36, .075, depth + .36, x, -.09, z);
    add("#bcc7c0", width, .15, depth, x, -.075, z);
    for (const wall of plan.shell) wallParts(add, wall, pack.wall, !simplified && wall.a.z === wall.b.z && pack.exterior !== "yard");
    if (showFlow) for (const route of plan.routes.values()) {
      const segments = route.points.slice(1).map((point, i) => {
        const start = route.points[i];
        return { start, end: point, length: Math.hypot(point.x - start.x, point.z - start.z) };
      });
      const marked = segments.reduce<typeof segments[number] | undefined>(
        (longest, segment) => !longest || segment.length > longest.length ? segment : longest, undefined,
      );
      for (const segment of segments) {
        const { start, end, length } = segment;
        if (length < .02) continue;
        const ax = (end.x - start.x) / length, az = (end.z - start.z) / length;
        const angle = -Math.atan2(az, ax);
        const cx = (start.x + end.x) / 2, cz = (start.z + end.z) / 2;
        add("#81a09e", length, .012, .73, cx, .008, cz, angle);
        add("#466b70", length, .014, .085, cx, .019, cz, angle);
        if (segment === marked && length >= .9) for (const sign of [-1, 1]) {
          add("#304f55", .34, .018, .10, cx + sign * az * .115, .028, cz - sign * ax * .115, angle - sign * .73);
        }
      }
    }
    if (!simplified) {
      for (const zone of [...plan.zones.values(), ...(plan.companion ? [plan.companion] : [])]) {
        for (const wall of zone.walls) wallParts(add, wall, pack.wall, false);
        if (!zone.walls.length && zone.kind !== "decision") wallParts(add, {
          a: { x: zone.center.x - zone.w / 2, z: zone.center.z - zone.d / 2 },
          b: { x: zone.center.x + zone.w / 2, z: zone.center.z - zone.d / 2 },
          height: 1.35,
        }, pack.wall, false);
        zoneProps(add, zone, pack);
      }
      exteriorProps(add, pack, b, plan.doors.in);
    }
    return parts;
  }, [plan, pack, simplified, showFlow]);
  return <>
    {(Object.keys(batches) as Shape[]).map(shape => batches[shape].length > 0 && <Batch key={shape} shape={shape} parts={batches[shape]} />)}
    {!simplified && <Doors plan={plan} activity={doors} reduced={reduced} />}
  </>;
}

const lampGeometry = new SphereGeometry(.087, 9, 6);
const lampMaterial = new MeshBasicMaterial();
export function StationLamps({ plan, live, player }: { plan: FloorPlan; live: LiveFloor; player: TimelinePlayer }) {
  const lamps = useMemo(() => [...plan.zones.values()].flatMap(zone => {
    const consult = zone.archetype === "consult-room";
    return [
      ...zone.workers.map((worker, index) => ({ zone: zone.nodeId, index, x: worker.x, z: worker.z, consult })),
      ...(zone.closedStations ?? []).map(({ worker }) => ({ zone: zone.nodeId, index: -1, x: worker.x, z: worker.z, consult })),
    ];
  }), [plan]);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new Matrix4(), color = new Color();
    const used = new Map<string, Set<number | undefined>>();
    for (const zone of plan.zones.values()) {
      if (!zone.workers.length) continue;
      used.set(zone.nodeId, new Set(player.atNode(zone.nodeId).filter(person => person.state === "serving").map(person => person.serviceSlot)));
    }
    lamps.forEach((lamp, i) => {
      mesh.setMatrixAt(i, matrix.setPosition(new Vector3(lamp.x, lamp.consult ? 1.77 : 1.39, lamp.z + .69)));
      mesh.setColorAt(i, color.set(lamp.index < 0 ? "#838c8f" : used.get(lamp.zone)?.has(lamp.index) ? "#f0aa4a" : "#74ad88"));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [lamps, live, plan, player]);
  return lamps.length ? <instancedMesh ref={ref} args={[lampGeometry, lampMaterial, lamps.length]} /> : null;
}
