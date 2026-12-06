"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Crosshair, List } from "lucide-react";
import type { PlaybackRun } from "@/types/simulation-result";
import type { TimelinePlayer } from "@/lib/playback";
import type { PlaybackClock } from "@/lib/playback-clock";
import { indexEntityEvents, entityInformation, visitId } from "@/lib/playback-information";
import { PACKS } from "@/lib/scene3d-industries";
import { resolveIndustry } from "@/lib/scene3d-resolve";
import { buildFloorPlan } from "@/lib/scene3d-layout";
import { cap, floorNumbers, headline, indexFloorRun, mins, plainName, areaSummary, explainZone, type Explanation } from "@/lib/scene3d-copy";
import { stateAt } from "@/lib/scene3d-entities";
import { readSceneStyle, writeSceneStyle } from "@/lib/scene3d-preferences";
import type { IndustryId } from "@/lib/scene3d-types";
import { ExplainPanel } from "./ExplainPanel";
import { KpiStrip } from "./KpiStrip";
import { Scene3D, type CameraView } from "./Scene3D";
import { statusColors } from "./Actors";
import { FloorViewOptions } from "./FloorViewOptions";
import "./scene3d.css";

interface Props {
  run: PlaybackRun;
  player: TimelinePlayer;
  clock: PlaybackClock;
  projectId?: string;
  backgroundId?: string;
  compact: boolean;
  reducedMotion: boolean;
  playing: boolean;
  speed: number;
  selectedActor: string | null;
  onActor: (id: string | null) => void;
  onFallback: () => void;
  eventLog: ReactNode;
}

export function Scene3DView({ run, player, clock, projectId, backgroundId, compact: embedded, reducedMotion, playing, speed, selectedActor, onActor, onFallback, eventLog }: Props) {
  const [override, setOverride] = useState(() => readSceneStyle(projectId));
  const [crowding, setCrowding] = useState(true);
  const [showFlow, setShowFlow] = useState(true);
  const [compactWidth, setCompactWidth] = useState(false);
  const compact = embedded || compactWidth;
  const [zoneId, setZone] = useState<string | null>(null);
  const [view, setView] = useState<CameraView>({ area: "", reset: 0 });
  const [following, setFollowing] = useState<string | null>(null);
  const [menu, setMenu] = useState<"areas" | "visits" | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const labelNodes = useRef(new Map<string, HTMLButtonElement>());

  const industry = resolveIndustry(run.model, override, backgroundId);
  const pack = PACKS[industry];
  const plan = useMemo(() => buildFloorPlan(run.model, pack), [run.model, pack]);
  const nodeById = useMemo(() => new Map(run.model.nodes.map(node => [node.id, node])), [run.model]);
  const entries = useMemo(() => [...plan.zones.values(), ...(plan.companion ? [plan.companion] : [])], [plan]);
  const runIndex = useMemo(() => indexFloorRun(run), [run]);
  const entityIndex = useMemo(() => indexEntityEvents(run.events), [run.events]);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let last = 0;
    return clock.subscribe(() => {
      const now = performance.now();
      if (clock.forced || now - last >= 300 || player.time >= player.duration) {
        last = now; setRevision(clock.snapshot());
      }
    });
  }, [clock, player]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setCompactWidth(entry.contentRect.width < 650));
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (menu) list.current?.querySelector("button")?.focus(); }, [menu]);
  // Re-read the mutable timeline on the throttled UI tick and immediately after a seek.
  const live = useMemo(() => {
    void revision;
    return floorNumbers(player, plan, pack, runIndex, run);
  }, [revision, player, plan, pack, runIndex, run]);
  const slow = run.bottleneck_analysis.status === "detected" ? run.bottleneck_analysis.primaryBottleneck : null;
  const choice = selectedActor ? null : zoneId;
  const selectedZone = entries.find(z => z.nodeId === choice);
  const labels = useMemo(() => entries.map(zone => ({ zone, priority: zone.nodeId === choice ? 4 : zone.nodeId === view.area ? 3 : zone.nodeId === slow ? 2 : zone.kind === "queue" || zone.kind === "process" ? 1 : 0 })), [entries, choice, slow, view.area]);
  const active = selectedActor ? player.active.get(selectedActor) : undefined;
  const journey = selectedActor ? entityInformation(entityIndex.get(selectedActor) ?? [], player.index, player.time) : null;
  const actorZone = active?.nodeId ?? journey?.nodeId;
  const area = actorZone ? plan.zones.get(actorZone) : undefined;
  const message = headline(run, pack, player, live);
  const cameraArea = following && following === selectedActor && area ? area.nodeId : view.area;
  const cameraView = { area: cameraArea, reset: view.reset };

  const returnFocus = useRef<HTMLElement | null>(null);
  function close() {
    onActor(null);
    setZone(null);
    setFollowing(null);
    queueMicrotask(() => {
      if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
      else menuButton.current?.focus({ preventScroll: true });
    });
  }
  function chooseZone(id: string) {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setZone(id);
    onActor(null);
    setFollowing(null);
  }
  function chooseActor(id: string) {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setZone(null);
    setFollowing(null);
    onActor(id);
  }
  function focusArea(id: string) {
    setFollowing(null);
    setView(current => ({ area: id, reset: current.reset + 1 }));
  }
  function setStyle(value: IndustryId | null) {
    writeSceneStyle(projectId, value);
    setOverride(value);
    setZone(null);
    setMenu(null);
    focusArea("");
  }

  let details: Explanation | undefined = selectedZone && explainZone(selectedZone, nodeById.get(selectedZone.nodeId), pack, live, run);
  if (selectedActor && journey) {
    const title = `${cap(pack.vocab.entity)} ${visitId(selectedActor)}`;
    const place = area ? plainName(area.name, pack) : undefined;
    const status = active && area ? stateAt(active, area.kind, player.time, pack.lateAfter) : journey.status;
    const descriptions: Record<string, string> = {
      arriving: "Just arrived", waiting: "Waiting", late: "Waiting longer than the goal", serving: "Being served",
      resting: "Spending time here", leaving: "Leaving", walking: "Moving through", present: "On site",
      completed: cap(pack.vocab.finished), rejected: "Turned away",
    };
    const here = active && place ? ` · ${place}` : "";
    details = { title, what: journey.arrivedAt == null ? "This visit has yet to start." : `${descriptions[status] ?? "On site"}${here}`,
      now: [["Arrived at", mins(journey.arrivedAt)], ["Time waiting", mins(journey.wait)], ["Time being served", mins(journey.service)], ["Time on site", mins(journey.inSystem)]],
      run: journey.route.map((id, i) => [String(i + 1), plainName(nodeById.get(id)?.name ?? "Area", pack)]),
    };
  }
  const visits = menu === "visits" ? [...new Map(live.actors.targets.map(target => [target.entityId, target])).values()] : [];
  return <div className="scene3d-view" data-compact={compact} onKeyDown={event => {
    if (event.key !== "Escape" || (!details && !menu)) return;
    event.preventDefault(); event.stopPropagation();
    if (menu) { setMenu(null); menuButton.current?.focus(); }
    else close();
  }}>
    <KpiStrip message={message} live={live} pack={pack} />
    <div className="scene3d-floor">
      <div className="scene3d-toolbar">
        <FloorViewOptions style={override} resolvedLabel={pack.label} onStyle={setStyle}
          area={cameraView.area} areas={entries.map(zone => ({ id: zone.nodeId, name: plainName(zone.name, pack) }))}
          onFocus={focusArea}>
          <label className="scene3d-view-check"><input type="checkbox" checked={crowding} onChange={event => setCrowding(event.target.checked)} /> Show crowding</label>
          <label className="scene3d-view-check"><input type="checkbox" checked={showFlow} onChange={event => setShowFlow(event.target.checked)} /> Show flow arrows</label>
        </FloorViewOptions>
        {slow && plan.zones.has(slow) && <button className="scene3d-button scene3d-find-bottleneck" type="button"
          onClick={() => { setMenu(null); chooseZone(slow); focusArea(slow); }}><Crosshair size={16} /> Inspect bottleneck</button>}
        <button className="scene3d-button scene3d-areas" type="button" ref={menuButton} aria-expanded={!!menu} onClick={() => setMenu(menu ? null : "areas")}><List size={16} />Areas</button>
      </div>
      {plan.zones.size > 40 && <p className="scene3d-notice" role="status">Simplified 3D view for large models</p>}
      <div className="scene3d-stage" ref={host} role="group" aria-label={pack.label + " operations floor"}>
        <div className="scene3d-renderer" aria-hidden="true">
          <Scene3D plan={plan} pack={pack} model={run.model}
            replay={{ player, clock, live, playing, speed, crowding, slow, selectedActor, onActor: chooseActor }}
            reduced={reducedMotion} compact={compact} view={cameraView} selectedZone={choice} showFlow={showFlow}
            onZone={chooseZone} onFallback={onFallback} host={host} entries={labels} labelNodes={labelNodes} />
        </div>
        <div className="scene3d-labels">
          {entries.map(zone => {
            const stats = live.zones.get(zone.nodeId);
            const flagged = zone.nodeId === slow || !!stats?.late;
            return <button key={zone.nodeId} type="button" data-area={zone.nodeId}
              ref={button => { if (button) labelNodes.current.set(zone.nodeId, button); else labelNodes.current.delete(zone.nodeId); }}
              className="scene3d-label" data-tone={flagged ? "bad" : undefined} aria-pressed={choice === zone.nodeId}
              onClick={() => chooseZone(zone.nodeId)}>
              <strong>{plainName(zone.name, pack)}</strong>
              <span>{zone.nodeId === slow ? "Slowest step · " : stats?.late ? `! ${stats.late} late · ` : ""}{areaSummary(zone, nodeById.get(zone.nodeId), pack, live)}{stats?.hidden ? ` · +${stats.hidden} more` : ""}</span>
            </button>;
          })}
        </div>
        {menu && <div className="scene3d-area-menu" ref={list} role="group" aria-label={menu === "areas" ? "Areas" : "Visits on the floor"} onKeyDown={event => {
          if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation();
          const buttons = [...event.currentTarget.querySelectorAll("button")];
          const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
          const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (i + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length;
          buttons[next]?.focus();
        }}>
          {menu === "areas" ? <>
            {entries.map(zone => <button type="button" key={zone.nodeId} onClick={() => { chooseZone(zone.nodeId); focusArea(zone.nodeId); setMenu(null); menuButton.current?.focus(); }}>
              <span>{plainName(zone.name, pack)}</span><small>{areaSummary(zone, nodeById.get(zone.nodeId), pack, live)}</small>
            </button>)}
            <button type="button" className="scene3d-menu-action" onClick={() => setMenu("visits")}>Follow {pack.form === "person" ? "a person" : `a ${pack.vocab.entity}`}…</button>
          </> : <>
            <button type="button" className="scene3d-menu-action" onClick={() => setMenu("areas")}>Back to areas</button>
            {visits.length === 0 && <p>No active visits at this time.</p>}
            {visits.map(entity => <button type="button" key={entity.entityId} onClick={() => { chooseActor(entity.entityId); setFollowing(entity.entityId); setMenu(null); menuButton.current?.focus(); }}>
              <span>{cap(pack.vocab.entity)} {visitId(entity.entityId)}</span><small>{plainName(entries.find(zone => zone.nodeId === entity.zoneId)?.name ?? "On site", pack)}</small>
            </button>)}
          </>}
        </div>}
        {details && <ExplainPanel details={details} visit={!!selectedActor} follow={following === selectedActor}
          onClose={close} onFollow={selectedActor && active ? () => {
            if (following === selectedActor && area) focusArea(area.nodeId);
            else setFollowing(selectedActor);
          } : undefined} />}
        {eventLog}
      </div>
      <div className="scene3d-legend" aria-label="Floor status key">
        {([["walking", pack.form === "item" ? "Moving" : "Walking"], ["waiting", "Waiting"], ["late", "Waiting too long"], ["serving", "Being served"], ["resting", "Resting"]] as const).map(([key, text]) =>
          <span key={key}><i style={{ borderColor: statusColors[key] }} aria-hidden="true" />{text}</span>)}
      </div>
    </div>
    <span className="playback-live" role="status">{details?.title}</span>
  </div>;
}
