"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronDown, Crosshair } from "lucide-react";
import type { SimulationModel } from "@/types/simulation";
import { PACKS } from "@/lib/scene3d-industries";
import { resolveIndustry } from "@/lib/scene3d-resolve";
import { buildFloorPlan } from "@/lib/scene3d-layout";
import { plainName } from "@/lib/scene3d-copy";
import { readSceneStyle, supportsFloor, writeSceneStyle } from "@/lib/scene3d-preferences";
import { FloorBoundary } from "./FloorBoundary";
import { Scene3D, type CameraView } from "./Scene3D";
import { FloorViewOptions } from "./FloorViewOptions";
import "./scene3d.css";

const stepLabels = { source: "Entrance", queue: "Waiting area", process: "Service step", decision: "Branch", delay: "Timed stay", sink: "Exit" } as const;
type StepKind = keyof typeof stepLabels;
interface Props {
  model: SimulationModel;
  projectId?: string;
  backgroundId?: string;
  reduced: boolean;
  disabled: boolean;
  selected: string | null;
  bottleneck?: string | null;
  onStep: (id: string) => void;
  onLink: (id: string) => void;
  onAdd: (kind: StepKind) => void;
  onConnect: (from: string, to: string, branch: "yes" | "no" | null) => void;
  resetCameraRef: RefObject<(() => void) | null>;
}

export function DraftFloor({ model, projectId, backgroundId, reduced, disabled, selected, bottleneck, onStep, onLink, onAdd, onConnect, resetCameraRef }: Props) {
  const [override, setOverride] = useState(() => readSceneStyle(projectId));
  const [showFlow, setShowFlow] = useState(true);
  const [view, setView] = useState<CameraView>({ area: "", reset: 0 });
  const [graphics, setGraphics] = useState<"checking" | "available" | "unavailable">("checking");
  const [compact, setCompact] = useState(false);
  const layout = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const labelNodes = useRef(new Map<string, HTMLButtonElement>());
  const onFallback = useCallback(() => setGraphics("unavailable"), []);
  const pack = PACKS[resolveIndustry(model, override, backgroundId)];
  const plan = useMemo(() => buildFloorPlan(model, pack), [model, pack]);
  const labels = useMemo(() => [...plan.zones.values()].map(zone => ({
    zone, priority: zone.nodeId === selected ? 3 : zone.nodeId === view.area || zone.nodeId === bottleneck ? 2 : zone.kind === "process" ? 1 : 0,
  })), [plan, selected, view.area, bottleneck]);
  const stepNames = useMemo(() => new Map(model.nodes.map(node => [node.id, plainName(node.name, pack)])), [model.nodes, pack]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [branch, setBranch] = useState<"yes" | "no">("yes");
  const fromNode = model.nodes.find(node => node.id === from);
  const start = fromNode?.type !== "sink" && fromNode ? fromNode.id : "";
  const target = to !== start && model.nodes.some(node => node.id === to && node.type !== "source") ? to : "";
  const focusedArea = plan.zones.has(view.area) ? view.area : "";

  function focusArea(area: string) { setView(current => ({ area, reset: current.reset + 1 })); }

  useEffect(() => {
    const frame = requestAnimationFrame(() => setGraphics(supportsFloor() ? "available" : "unavailable"));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => { if (projectId && override) writeSceneStyle(projectId, override); }, [projectId, override]);
  useEffect(() => {
    resetCameraRef.current = () => focusArea("");
    return () => { resetCameraRef.current = null; };
  }, [resetCameraRef]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setCompact(entry.contentRect.width < 650);
      layout.current?.style.setProperty("--draft-stage-height", `${entry.contentRect.height}px`);
    });
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  return <div ref={layout} className="scene3d-view scene3d-draft" role="region" aria-label="3D model builder">
    <div className="scene3d-toolbar scene3d-draft-tools">
      <FloorViewOptions style={override} resolvedLabel={pack.label} onStyle={style => {
        setOverride(style);
        writeSceneStyle(projectId, style);
        focusArea("");
      }} area={focusedArea} areas={graphics === "available" ? labels.map(({ zone }) => ({
        id: zone.nodeId, name: stepNames.get(zone.nodeId) ?? zone.name,
      })) : []} onFocus={focusArea}>
        <label className="scene3d-view-check"><input type="checkbox" checked={showFlow} onChange={event => setShowFlow(event.target.checked)} /> Show flow arrows</label>
      </FloorViewOptions>
      {bottleneck && plan.zones.has(bottleneck) && <button className="scene3d-button scene3d-find-bottleneck" type="button"
        onClick={() => { focusArea(bottleneck); onStep(bottleneck); }}><Crosshair size={15} /> Inspect bottleneck</button>}
      <label className="scene3d-select scene3d-draft-add"><select aria-label="Add step" value="" disabled={disabled} onChange={event => {
        if (event.target.value) onAdd(event.target.value as StepKind);
      }}>
        <option value="" disabled>Add step</option>
        {Object.entries(stepLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select><ChevronDown size={13} aria-hidden="true" /></label>
      <details ref={menu} className="scene3d-draft-menu">
        <summary>Steps &amp; links</summary>
        <div className="scene3d-draft-list">
          {model.nodes.map(node => <button key={node.id} type="button" aria-pressed={selected === node.id} onClick={() => { menu.current?.removeAttribute("open"); onStep(node.id); }}>{stepNames.get(node.id)}</button>)}
          {!!model.edges.length && <h3>Links</h3>}
          {model.edges.map(edge => <button type="button" key={edge.id} onClick={() => { menu.current?.removeAttribute("open"); onLink(edge.id); }}>
            {stepNames.get(edge.source)} → {stepNames.get(edge.target)}
          </button>)}
          {!!model.nodes.length && <form onSubmit={event => {
            event.preventDefault();
            if (start && target) onConnect(start, target, fromNode?.type === "decision" ? branch : null);
          }}>
            <h3>Add link</h3>
            <label>From<select value={start} onChange={event => setFrom(event.target.value)} disabled={disabled}>
              <option value="">Choose a step</option>
              {model.nodes.filter(node => node.type !== "sink").map(node => <option key={node.id} value={node.id}>{stepNames.get(node.id)}</option>)}
            </select></label>
            {fromNode?.type === "decision" && <label>Branch<select value={branch} onChange={event => setBranch(event.target.value as "yes" | "no")} disabled={disabled}>
              <option value="yes">Yes</option><option value="no">No</option>
            </select></label>}
            <label>To<select value={target} onChange={event => setTo(event.target.value)} disabled={disabled}>
              <option value="">Choose a step</option>
              {model.nodes.filter(node => node.type !== "source" && node.id !== start).map(node => <option key={node.id} value={node.id}>{stepNames.get(node.id)}</option>)}
            </select></label>
            <button type="submit" className="scene3d-button" disabled={disabled || !start || !target}>Connect steps</button>
          </form>}
        </div>
      </details>
    </div>
    <div className="scene3d-stage" ref={host} role="group" aria-label={pack.label + " draft floor"}>
      {graphics === "available" && !!labels.length ? <>
        <div className="scene3d-renderer" aria-hidden="true">
          <FloorBoundary onFallback={onFallback}>
            <Scene3D plan={plan} pack={pack} model={model} reduced={reduced} compact={compact} view={{ ...view, area: focusedArea }}
              selectedZone={selected} bottleneck={bottleneck} showFlow={showFlow} onZone={id => { if (stepNames.has(id)) onStep(id); }}
              onFallback={onFallback} host={host} entries={labels} labelNodes={labelNodes} />
          </FloorBoundary>
        </div>
        <div className="scene3d-labels">
          {labels.map(({ zone }) => <button key={zone.nodeId} type="button" className="scene3d-label" data-area={zone.nodeId}
            data-tone={zone.nodeId === bottleneck ? "bad" : undefined} aria-pressed={selected === zone.nodeId} onClick={() => onStep(zone.nodeId)}
            ref={button => { if (button) labelNodes.current.set(zone.nodeId, button); else labelNodes.current.delete(zone.nodeId); }}>
            <strong>{stepNames.get(zone.nodeId)}</strong>
            {zone.nodeId === bottleneck && <span>Measured bottleneck</span>}
          </button>)}
        </div>
      </> : <div className="scene3d-draft-empty" role="status">
        {graphics === "unavailable" ? "3D graphics are unavailable on this device. Use Steps & links to edit the model." :
          labels.length ? "Building the 3D floor…" : "Add a step to start building your floor."}
      </div>}
    </div>
  </div>;
}
