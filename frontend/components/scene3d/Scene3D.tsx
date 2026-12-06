import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, MeshBasicMaterial, PCFSoftShadowMap, PerspectiveCamera,
  SRGBColorSpace, Vector3, type DirectionalLight,
} from "three";
import { PerformanceMonitor } from "@react-three/drei/core/PerformanceMonitor.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { TimelinePlayer } from "@/lib/playback";
import type { PlaybackClock } from "@/lib/playback-clock";
import type { FloorPlan, IndustryPack, Zone } from "@/lib/scene3d-types";
import { plainName, type LiveFloor } from "@/lib/scene3d-copy";
import type { SimulationModel } from "@/types/simulation";
import { Actors, type DoorActivity } from "./Actors";
import { Building, FloorZone, StationLamps } from "./Building";

export interface CameraView { area: string; reset: number }

function CameraRig({ plan, view, compact, reduced, host }: { plan: FloorPlan; view: CameraView; compact: boolean; reduced: boolean; host: RefObject<HTMLDivElement | null> }) {
  const { area: focusedArea, reset } = view;
  const controls = useRef<OrbitControls | null>(null);
  const aiming = useRef(false), initial = useRef(true);
  const { camera, size, invalidate, gl } = useThree();
  const destination = useMemo(() => ({ center: new Vector3(), eye: new Vector3() }), []);
  useLayoutEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    controls.current = orbit;
    orbit.enableDamping = !reduced;
    orbit.dampingFactor = .14;
    orbit.enablePan = false;
    orbit.minPolarAngle = Math.PI / 2 - 1.3;
    orbit.maxPolarAngle = Math.PI / 2 - .3;
    orbit.minDistance = 6;
    orbit.maxDistance = Math.hypot(plan.bounds.maxX - plan.bounds.minX, plan.bounds.maxZ - plan.bounds.minZ) * 4 + 30;
    orbit.rotateSpeed = .65;
    const cancelFly = () => { aiming.current = false; };
    const redraw = () => invalidate();
    orbit.addEventListener("change", redraw);
    orbit.addEventListener("start", cancelFly);
    const wheel = (event: WheelEvent) => {
      // OrbitControls receives the event only for deliberate zoom gestures.
      if (!event.ctrlKey) event.stopPropagation();
    };
    const element = host.current;
    element?.addEventListener("wheel", wheel, { capture: true, passive: true });
    return () => {
      element?.removeEventListener("wheel", wheel, true);
      orbit.removeEventListener("change", redraw);
      orbit.removeEventListener("start", cancelFly);
      orbit.dispose();
      controls.current = null;
    };
  }, [camera, gl, host, invalidate, plan, reduced]);
  useLayoutEffect(() => {
    const orbit = controls.current;
    if (!orbit || !(camera instanceof PerspectiveCamera)) return;
    void reset;
    const area = plan.zones.get(focusedArea) ?? (plan.companion?.nodeId === focusedArea ? plan.companion : undefined);
    const { minX, maxX, minZ, maxZ } = plan.bounds;
    const center = destination.center.set(area?.center.x ?? (minX + maxX) / 2, area ? .73 : .29, area?.center.z ?? (minZ + maxZ) / 2 + 1.05);
    const diagonal = new Vector3(area ? .34 : .16, area ? .81 : .67, area ? .92 : .98).normalize();
    const w = area ? area.w + 2.5 : maxX - minX + 8;
    const d = area ? area.d + 2 : maxZ - minZ + 4.8;
    const aspect = Math.max(.2, size.width / Math.max(1, size.height));
    const tan = Math.tan(camera.fov * Math.PI / 360);
    const side = new Vector3(diagonal.z, 0, -diagonal.x).normalize();
    const up = new Vector3().crossVectors(diagonal, side);
    let distance = 6;
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) for (const y of [-.6, 3]) {
      const corner = new Vector3(x, y, z);
      const required = Math.max(Math.abs(corner.dot(side)) / (aspect * tan), Math.abs(corner.dot(up)) / tan) + corner.dot(diagonal);
      distance = Math.max(distance, required);
    }
    destination.eye.copy(center).addScaledVector(diagonal, distance * (compact ? 1.04 : 1.025));
    if (initial.current || reduced) {
      camera.position.copy(destination.eye);
      orbit.target.copy(center);
      orbit.update();
      initial.current = false;
      aiming.current = false;
    } else aiming.current = true;
    invalidate();
  }, [camera, compact, destination, invalidate, plan, reduced, size.height, size.width, focusedArea, reset]);
  useFrame((_, dt) => {
    const orbit = controls.current;
    if (!orbit) return;
    if (aiming.current) {
      const a = 1 - Math.exp(-Math.max(.016, dt) * 7);
      camera.position.lerp(destination.eye, a);
      orbit.target.lerp(destination.center, a);
      if (camera.position.distanceToSquared(destination.eye) < .0025 && orbit.target.distanceToSquared(destination.center) < .0025) {
        camera.position.copy(destination.eye);
        orbit.target.copy(destination.center);
        aiming.current = false;
      } else invalidate();
    }
    orbit.update();
  }, -2);
  return null;
}

export interface AreaLabel { zone: Zone; priority: number }
function LabelPositions({ entries, labelNodes }: { entries: AreaLabel[]; labelNodes: RefObject<Map<string, HTMLButtonElement>> }) {
  const projected = useMemo(() => new Vector3(), []);
  const bounds = useRef(new Map<string, { width: number; height: number }>());
  useLayoutEffect(() => {
    const observer = new ResizeObserver((items) => {
      for (const item of items) {
        const node = item.target as HTMLButtonElement;
        bounds.current.set(node.dataset.area!, { width: node.offsetWidth, height: node.offsetHeight });
      }
    });
    for (const node of labelNodes.current.values()) observer.observe(node);
    return () => observer.disconnect();
  }, [entries, labelNodes]);
  const sorted = useMemo(() => [...entries].sort((a, b) => b.priority - a.priority), [entries]);
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const occupied: { l: number; r: number; t: number; b: number }[] = [];
    for (const { zone } of sorted) {
      const node = labelNodes.current.get(zone.nodeId);
      if (!node) continue;
      const { x, y, z } = projected.set(zone.label.x, zone.label.y, zone.label.z).project(camera);
      const left = (x + 1) * size.width * .5, top = (1 - y) * size.height * .5;
      const box = bounds.current.get(zone.nodeId) ?? { width: node.offsetWidth, height: node.offsetHeight };
      const rect = { l: left - box.width / 2 - 4, r: left + box.width / 2 + 4, t: top - box.height - 5, b: top + 3 };
      const visible = z < 1 && z > -1 && rect.l >= 4 && rect.r <= size.width - 4 && rect.t >= 4 && rect.b <= size.height - 4 &&
        !occupied.some(o => o.l < rect.r && o.r > rect.l && o.t < rect.b && o.b > rect.t);
      node.style.visibility = visible ? "visible" : "hidden";
      if (!visible) continue;
      occupied.push(rect);
      node.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0) translate(-50%, -100%)`;
    }
  });
  return null;
}

function Visibility({ host, playing }: { host: RefObject<HTMLDivElement | null>; playing: boolean }) {
  const { setFrameloop, invalidate } = useThree();
  useEffect(() => {
    let intersecting = true;
    const apply = () => {
      const visible = intersecting && !document.hidden;
      setFrameloop(visible ? playing ? "always" : "demand" : "never");
      if (visible) invalidate();
    };
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; apply(); });
    if (host.current) observer.observe(host.current);
    document.addEventListener("visibilitychange", apply);
    apply();
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", apply); };
  }, [host, invalidate, playing, setFrameloop]);
  return null;
}

function ContextWatch({ onFallback }: { onFallback: () => void }) {
  const gl = useThree(state => state.gl);
  useLayoutEffect(() => {
    let losses = 0, timer: ReturnType<typeof setTimeout>;
    const lost = (event: Event) => {
      event.preventDefault();
      clearTimeout(timer);
      if (++losses >= 2) onFallback();
      else timer = setTimeout(onFallback, 2200);
    };
    const restored = () => clearTimeout(timer);
    gl.domElement.addEventListener("webglcontextlost", lost);
    gl.domElement.addEventListener("webglcontextrestored", restored);
    return () => {
      clearTimeout(timer);
      gl.domElement.removeEventListener("webglcontextlost", lost);
      gl.domElement.removeEventListener("webglcontextrestored", restored);
    };
  }, [gl, onFallback]);
  return null;
}

function Lighting({ plan, compact }: { plan: FloorPlan; compact: boolean }) {
  const ref = useRef<DirectionalLight>(null);
  const w = plan.bounds.maxX - plan.bounds.minX, d = plan.bounds.maxZ - plan.bounds.minZ;
  const span = Math.max(12, Math.hypot(w, d) * .61);
  useLayoutEffect(() => {
    const light = ref.current!;
    Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .5, far: span * 5 });
    light.shadow.camera.updateProjectionMatrix();
  }, [span]);
  const size = compact ? 1024 : 2048;
  useLayoutEffect(() => {
    const light = ref.current!;
    if (light.shadow.map && light.shadow.map.width !== size) {
      light.shadow.map.dispose();
      light.shadow.map = null;
      light.shadow.needsUpdate = true;
    }
  }, [size]);
  return <>
    <hemisphereLight args={["#e9f3ff", "#98897b", 1.68]} />
    <directionalLight ref={ref} position={[-span * .63, span * 1.55, span * .74]} color="#fff1db" intensity={2.15}
      castShadow shadow-mapSize={[size, size]} shadow-normalBias={.045} shadow-bias={-.00022} />
    <directionalLight position={[7, 10, -18]} color="#d5eaff" intensity={.36} />
    {[...plan.zones.values()].filter(z => z.archetype === "consult-room" || z.archetype === "bed-bay").slice(0, 8).map(z =>
      <pointLight key={z.nodeId} position={[z.center.x, 3.2, z.center.z]} color="#ffe0b2" intensity={9} distance={8} />)}
  </>;
}

const boardGeometry = new BoxGeometry(1, 1, 1);
const boardCase = new MeshBasicMaterial({ color: "#263537" });
function updateBoardTexture(texture: CanvasTexture) { texture.needsUpdate = true; }
function LiveBoard({ plan, pack, live }: { plan: FloorPlan; pack: IndustryPack; live: LiveFloor }) {
  const board = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 104;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const material = new MeshBasicMaterial({ map: texture });
    return { canvas, texture, material };
  }, []);
  useEffect(() => () => { board.material.dispose(); board.texture.dispose(); }, [board]);
  useLayoutEffect(() => {
    const ctx = board.canvas.getContext("2d")!;
    ctx.fillStyle = "#213139"; ctx.fillRect(0, 0, 256, 104);
    ctx.fillStyle = "#c6e5de"; ctx.font = "600 23px system-ui"; ctx.fillText(pack.vocab.board, 16, 32);
    ctx.fillStyle = "#f1efe3"; ctx.font = "600 30px system-ui";
    const pickup = [...plan.zones.values()].find(zone => zone.archetype === "pickup-shelf");
    const serving = [...live.zones.values()].reduce((total, area) => total + area.serving, 0);
    const count = pack.id === "call-center" ? live.waiting : pack.id === "restaurant" ? live.zones.get(pickup?.nodeId ?? "")?.present ?? 0 : serving;
    ctx.fillText(String(count), 16, 77);
    updateBoardTexture(board.texture);
  }, [board, pack, plan, live]);
  const zone = [...plan.zones.values()].find(z => z.kind === "queue");
  if (!zone) return null;
  return <group position={[zone.center.x, 1.95, zone.center.z - zone.d / 2 + .21]}>
    <mesh geometry={boardGeometry} material={boardCase} scale={[1.72, .77, .13]} />
    <mesh position-z={.071} material={board.material}><planeGeometry args={[1.59, .65]} /></mesh>
  </group>;
}

function DecisionSign({ zone, branches }: { zone: Zone; branches: [string, string][] }) {
  const display = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#293c43";
    context.fillRect(0, 0, 384, 128);
    context.font = "600 26px system-ui";
    context.textBaseline = "middle";
    branches.forEach(([name, chance], i) => {
      const y = (i + .5) * 64;
      context.fillStyle = "#e7eee2";
      context.fillText(name, 14, y, 268);
      context.fillStyle = "#b9d9cd";
      context.textAlign = "right";
      context.fillText(chance, 365, y);
      context.textAlign = "left";
    });
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return { material: new MeshBasicMaterial({ map: texture }), texture };
  }, [branches]);
  useEffect(() => () => { display.material.dispose(); display.texture.dispose(); }, [display]);
  return <group position={[zone.center.x, 1.28, zone.center.z - zone.d / 2 + .18]}>
    <mesh geometry={boardGeometry} material={boardCase} scale={[.075, 1.15, .075]} position-y={-.73} />
    <mesh geometry={boardGeometry} material={boardCase} scale={[1.82, .67, .12]} />
    <mesh position-z={.064} material={display.material}><planeGeometry args={[1.76, .60]} /></mesh>
  </group>;
}

function SceneLighting({ plan, compact, playing }: { plan: FloorPlan; compact: boolean; playing: boolean }) {
  const [economy, setEconomy] = useState(false);
  const { setDpr } = useThree();
  useEffect(() => { setDpr(compact || economy ? 1 : Math.min(1.5, devicePixelRatio)); }, [compact, economy, setDpr]);
  return <>
    <Lighting plan={plan} compact={compact || economy} />
    {playing && <PerformanceMonitor iterations={3} ms={500} bounds={() => [42, 58]}
      onDecline={() => setEconomy(true)} onIncline={() => setEconomy(false)} flipflops={4}
      onFallback={() => setEconomy(true)} />}
  </>;
}

interface FloorReplay {
  player: TimelinePlayer; clock: PlaybackClock; live: LiveFloor; playing: boolean; speed: number;
  crowding: boolean; slow: string | null; selectedActor: string | null; onActor: (id: string) => void;
}

interface SceneProps {
  plan: FloorPlan; pack: IndustryPack; model: SimulationModel; replay?: FloorReplay;
  reduced: boolean; compact: boolean; view: CameraView; selectedZone: string | null; bottleneck?: string | null; showFlow: boolean;
  onZone: (id: string) => void; onFallback: () => void;
  host: RefObject<HTMLDivElement | null>; entries: AreaLabel[]; labelNodes: RefObject<Map<string, HTMLButtonElement>>;
}

export function Scene3D({ plan, pack, model, replay, reduced, compact, view, selectedZone, bottleneck, showFlow, onZone, onFallback, host, entries, labelNodes }: SceneProps) {
  const playing = replay?.playing ?? false;
  const doors = useRef<DoorActivity>({ entrance: false, exit: false });
  const simplified = plan.zones.size > 40;
  const zones = useMemo(() => [...plan.zones.values(), ...(plan.companion ? [plan.companion] : [])], [plan]);
  const signs = useMemo(() => zones.filter(zone => zone.kind === "decision").map(zone => ({
    zone,
    branches: model.edges.filter(edge => edge.source === zone.nodeId && edge.probability != null).slice(0, 2).map((edge): [string, string] =>
      [plainName(plan.zones.get(edge.target)?.name ?? "Next area", pack), `${Math.round(edge.probability! * 100)}%`]),
  })), [model.edges, pack, plan, zones]);
  const dpr: [number, number] = compact ? [1, 1] : [1, 1.5];
  return <Canvas dpr={dpr} shadows={{ type: PCFSoftShadowMap }} frameloop="demand"
    camera={{ fov: 30, near: .1, far: 3000, position: [12, 14, 16] }}
    gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
    onCreated={({ gl }) => { gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = 1.02; }}
    fallback={<span>3D graphics are unavailable.</span>}>
    <Suspense fallback={null}>
      <ContextWatch onFallback={onFallback} />
      <Visibility host={host} playing={playing} />
      <SceneLighting plan={plan} compact={compact} playing={playing} />
      {zones.map(zone => <FloorZone key={zone.nodeId} zone={zone} live={replay?.live} crowding={replay?.crowding ?? !!bottleneck} selected={zone.nodeId === selectedZone}
        slow={zone.nodeId === (replay?.slow ?? bottleneck)} animated={playing && !reduced} simplified={simplified} onSelect={() => onZone(zone.nodeId)} />)}
      {!simplified && <>
        {replay && <><StationLamps plan={plan} live={replay.live} player={replay.player} /><LiveBoard plan={plan} pack={pack} live={replay.live} /></>}
        {signs.filter(sign => sign.branches.length).map(sign => <DecisionSign key={sign.zone.nodeId} {...sign} />)}
      </>}
      {replay && <Actors plan={plan} pack={pack} player={replay.player} clock={replay.clock} reduced={reduced} playing={playing}
        speed={replay.speed} selected={replay.selectedActor} onSelect={replay.onActor} simplified={simplified} doors={doors} />}
      <Building plan={plan} pack={pack} doors={doors} reduced={reduced} simplified={simplified} showFlow={showFlow} />
      <CameraRig plan={plan} view={view} compact={compact} reduced={reduced} host={host} />
      <LabelPositions entries={entries} labelNodes={labelNodes} />
    </Suspense>
  </Canvas>;
}
