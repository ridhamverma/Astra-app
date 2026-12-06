import type { SimulationNode } from "../types/simulation";
import type { PlaybackRun, SimulationEvent } from "../types/simulation-result";
import type { TimelinePlayer } from "./playback";
import { actorTargets, stateAt } from "./scene3d-entities";
import type { FloorPlan, IndustryPack, Zone } from "./scene3d-types";

export type Tone = "good" | "watch" | "bad" | "none";
type Rows = [string, string][];
export interface Explanation {
  title: string;
  what: string;
  now: Rows;
  run?: Rows;
  tip?: string;
}
const technical = /\b(entities|entity|sinks?|sources?|queues?|utili[sz]ation|throughput|resources?|nodes?|distributions?|exponential|bottlenecks?|cycle time)\b/gi;
const translations: Record<string, string> = {
  entities: "visitors", entity: "visitor", sinks: "exits", sink: "exit", sources: "entrances", source: "entrance",
  queue: "line", queues: "lines", utilization: "time busy", utilisation: "time busy", throughput: "finished per hour",
  resources: "stations", resource: "station", nodes: "areas", node: "area", distribution: "timing",
  distributions: "timing patterns", exponential: "random", bottleneck: "slowest step", bottlenecks: "slowest steps",
  "cycle time": "total time",
};
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const plainName = (name: string, pack?: IndustryPack) =>
  name.replace(technical, word => {
    const lower = word.toLowerCase();
    const value = lower === "entity" ? (pack?.vocab.entity ?? "visitor") : lower === "entities" ? (pack?.vocab.entities ?? "visitors") : translations[lower];
    return word[0] === lower[0] ? value : cap(value);
  });
export const mins = (n: number | null | undefined) =>
  n == null ? "—" : n === 0 ? "0 min" : n < 1 ? "under 1 min" : n < 90 ? `${Math.round(n)} min` : `${(n / 60).toFixed(1)} hr`;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const number = (n: number | undefined) => n?.toLocaleString("en-US") ?? "—";

interface Mark { time: number; index: number }
function lastBefore(marks: readonly Mark[], stop: number, time = Infinity) {
  let lo = 0, hi = marks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const mark = marks[mid];
    if (mark.index < stop && mark.time <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function indexFloorRun(run: PlaybackRun) {
  const byNode = new Map<string, Partial<Record<SimulationEvent["type"], Mark[]>>>();
  const finished: Mark[] = [];
  const capacity = run.model.nodes.reduce((sum, n) => sum + (n.type === "process" ? n.config.resource_count : 0), 0);
  const busy: (Mark & { fraction: number; count: number })[] = [];
  const serving = new Set<string>();
  run.events.forEach((event, index) => {
    const mark = { time: event.time, index };
    if (event.type === "entity_completed") finished.push(mark);
    if (["entity_created", "node_enter", "node_exit", "entity_completed", "queue_rejected"].includes(event.type)) {
      const group = byNode.get(event.node_id) ?? {};
      (group[event.type] ??= []).push(mark);
      byNode.set(event.node_id, group);
    }
    if (!capacity) return;
    const previousCount = serving.size;
    if (event.type === "service_started") serving.add(event.entity_id);
    if (event.type === "service_completed" || event.type === "entity_completed" || event.type === "queue_rejected") serving.delete(event.entity_id);
    if (serving.size === previousCount) return;
    const last = busy.at(-1);
    const steady = (last?.count ?? 0) / capacity;
    const fraction = last ? steady + (last.fraction - steady) * Math.exp(-(mark.time - last.time) / 15) : 0;
    busy.push({ ...mark, fraction, count: serving.size });
  });
  return { byNode, finished, capacity, busy };
}

export function floorNumbers(player: TimelinePlayer, plan: FloorPlan, pack: IndustryPack, index: ReturnType<typeof indexFloorRun>, run: PlaybackRun) {
  const actors = actorTargets(player, plan, pack);
  const zones = new Map<string, { present: number; waiting: number; serving: number; late: number; longest: number; hidden: number }>();
  let inside = 0, waiting = 0, late = 0, waitTime = 0, inWaitingAreas = 0;
  for (const zone of plan.zones.values()) {
    const people = player.atNode(zone.nodeId);
    const value = { present: people.length, waiting: 0, serving: 0, late: 0, longest: 0, hidden: actors.overflow.get(zone.nodeId) ?? 0 };
    if (zone.kind !== "source" && zone.kind !== "sink") inside += people.length;
    for (const person of people) {
      const status = stateAt(person, zone.kind, player.time, pack.lateAfter);
      if (status === "serving") value.serving++;
      if (status !== "waiting" && status !== "late") continue;
      const time = Math.max(0, player.time - person.enteredAt);
      value.waiting++; waiting++;
      if (zone.kind === "queue") { waitTime += time; inWaitingAreas++; }
      value.longest = Math.max(value.longest, time);
      if (status === "late") { value.late++; late++; }
    }
    zones.set(zone.nodeId, value);
  }
  if (plan.companion) {
    const id = plan.companion.nodeId;
    const companions = actors.targets.filter(target => target.zoneId === id);
    const hidden = actors.overflow.get(id) ?? 0;
    const present = companions.length + hidden;
    zones.set(id, { present, hidden, waiting: present, serving: 0, late: companions.filter(a => a.status === "late").length, longest: Math.max(0, ...companions.map(a => a.waitedSoFar)) });
  }
  const count = (id: string, type: SimulationEvent["type"]) => lastBefore(index.byNode.get(id)?.[type] ?? [], player.index);
  const lastBusy = index.busy[lastBefore(index.busy, player.index) - 1];
  const steady = index.capacity ? (lastBusy?.count ?? 0) / index.capacity : 0;
  const busy = lastBusy ? steady + (lastBusy.fraction - steady) * Math.exp(-(player.time - lastBusy.time) / 15) : 0;
  const window = Math.min(60, player.time);
  const completed = player.completed - (player.time > 60 ? lastBefore(index.finished, player.index, player.time - 60) : 0);
  const baseline = run.summary.average_waiting_time;
  const average = inWaitingAreas ? waitTime / inWaitingAreas : null;
  const averageWait = player.completed > 20 && baseline != null && average != null ? .75 * average + .25 * baseline : average;
  return {
    actors, zones, count, inside, waiting, late, averageWait,
    total: (id: string, type: SimulationEvent["type"]) => index.byNode.get(id)?.[type]?.length ?? 0,
    perHour: window >= 20 ? 60 * completed / window : null, busy: index.capacity ? busy : null,
    arrivals: player.time ? 60 * player.arrived / player.time : null,
  };
}
export type LiveFloor = ReturnType<typeof floorNumbers>;

export function headline(run: PlaybackRun, pack: IndustryPack, player: TimelinePlayer, live: LiveFloor): { text: string; tone: Tone } {
  const primary = run.bottleneck_analysis.primaryBottleneck;
  const area = run.model.nodes.find(n => n.id === primary);
  if (area && run.bottleneck_analysis.status === "detected") {
    const detail = live.late ? `${number(live.late)} ${live.late === 1 ? pack.vocab.entity + " has" : pack.vocab.entities + " have"} been waiting too long.` : live.waiting ? `${number(live.waiting)} waiting across the ${pack.vocab.venue}.` : "Waiting is low right now.";
    return { text: `${plainName(area.name, pack)} is the slowest step. ${detail}`, tone: live.late || live.waiting > 6 ? "bad" : "watch" };
  }
  if (player.rejected) return { text: `Some ${pack.vocab.entities} were turned away because there was no room.`, tone: "bad" };
  if (live.late) return { text: `${number(live.late)} waiting longer than the ${pack.lateAfter}-minute goal.`, tone: "bad" };
  if (player.time < 5) return { text: `The ${pack.vocab.venue} just opened. ${cap(pack.vocab.entities)} are starting to arrive.`, tone: "good" };
  return { text: "Running smoothly. Waits are within the goal.", tone: "good" };
}

export function kpis(live: LiveFloor, pack: IndustryPack): { label: string; value: string; note: string; tone: Tone }[] {
  const { vocab: v, lateAfter } = pack;
  return [
    { label: `${cap(v.entities)} inside`, value: number(live.inside), note: `${number(live.waiting)} waiting`, tone: live.late ? "bad" : "none" },
    { label: "Average wait", value: mins(live.averageWait), note: `Goal under ${lateAfter} min`, tone: live.averageWait == null ? "none" : live.averageWait > lateAfter ? "bad" : live.averageWait > lateAfter * .7 ? "watch" : "good" },
    { label: `${cap(v.finished)} per hour`, value: live.perHour?.toFixed(1) ?? "—", note: live.arrivals == null ? "Waiting for arrivals" : `${live.arrivals.toFixed(0)} arriving per hour`, tone: "none" },
    { label: `How busy the ${v.workers} are`, value: live.busy == null ? "—" : pct(live.busy), note: "Over 90% means lines grow fast", tone: live.busy == null ? "none" : live.busy > .9 ? "bad" : live.busy > .8 ? "watch" : "good" },
  ];
}

export function areaSummary(zone: Zone, node: SimulationNode | undefined, pack: IndustryPack, live: LiveFloor) {
  const current = live.zones.get(zone.nodeId);
  if (node?.type === "process") return `${current?.serving ?? 0} of ${node.config.resource_count} busy`;
  if (node?.type === "source") return `${live.count(node.id, "entity_created")} arrived`;
  if (node?.type === "sink") return `${live.count(node.id, "entity_completed")} ${pack.vocab.finished}`;
  if (zone.kind === "queue") return `${current?.waiting ?? 0} waiting`;
  if (zone.kind === "decision") return `${live.count(zone.nodeId, "node_enter")} through`;
  return `${current?.present ?? 0} here`;
}

export function explainZone(zone: Zone, node: SimulationNode | undefined, pack: IndustryPack, live: LiveFloor, run: PlaybackRun): Explanation {
  const { vocab: v } = pack;
  const current = live.zones.get(zone.nodeId)!;
  const title = plainName(zone.name, pack);
  const arrivals = live.count(zone.nodeId, "node_enter");
  const departed = live.count(zone.nodeId, "node_exit");
  if (!node) return { title, what: "Customers wait here while their orders are prepared. They move to pickup when their order is ready.",
    now: [["Waiting now", number(current.waiting)], ["Shown on the floor", number(current.present - current.hidden)]],
    tip: "Keep the pickup shelf easy to see from the waiting area." };
  const metrics = run.node_metrics[node.id];
  switch (node.type) {
    case "source": return { title, what: `${cap(v.entities)} arrive here about every ${mins(node.config.mean_interarrival_time)}.`,
      now: [["Arrived so far", number(live.count(node.id, "entity_created"))], ["At the entrance", number(current.present)]],
      run: [["Total arrivals", number(live.total(node.id, "entity_created"))], ["Turned away across the site", number(run.summary.total_rejected)]],
      tip: "Compare how quickly arrivals come in with how quickly the next area can handle them." };
    case "queue": {
      const q = metrics && "maximum_queue_length" in metrics ? metrics : undefined;
      const capacity = node.config.capacity;
      return { title, what: `${cap(v.entities)} wait here until the next area can take them. Whoever arrives first goes first.`,
        now: [["Waiting now", number(current.waiting)], ["Longest current wait", mins(current.longest)], ["Waiting too long", number(current.late)], ["Free places", capacity == null ? "Unlimited" : number(Math.max(0, capacity - current.waiting))]],
        run: [["Average wait", mins(q?.average_waiting_time)], ["Most waiting at once", number(q?.maximum_queue_length)]],
        tip: capacity != null && current.waiting >= capacity ? "Add waiting space or speed up the next step to reduce turnaways."
          : current.late ? "Check whether the next area could handle more at once." : "Watch this area during the busiest part of the run before adding more space." };
    }
    case "process": {
      const p = metrics && "resource_utilization" in metrics ? metrics : undefined;
      const worker = pack.workerByArchetype[zone.archetype] ?? v.worker;
      return { title, what: `One ${worker} handles one ${v.entity} at a time. Each takes about ${mins(node.config.mean_service_time)}.`,
        now: [["Stations busy", `${current.serving} of ${node.config.resource_count}`], ["Waiting here", number(current.waiting)], ["Stations free", number(Math.max(0, node.config.resource_count - current.serving))]],
        run: [["Finished at this step", number(p?.entities_processed)], ["Time stations were busy", p ? pct(p.resource_utilization) : "—"]],
        tip: run.bottleneck_analysis.primaryBottleneck === node.id || current.waiting ? "Try adding one station here and compare the wait in a new run." : "Check how much spare time this step has before changing staffing." };
    }
    case "decision": return { title, what: `${cap(v.entities)} are sent to different areas here.`,
      now: [["Passed through", number(arrivals)], ...run.model.edges.filter(edge => edge.source === node.id).map((edge): [string, string] =>
        [plainName(run.model.nodes.find(next => next.id === edge.target)?.name ?? "Next area", pack), edge.probability == null ? "—" : pct(edge.probability)])],
      tip: "Changing the split changes how busy the next areas are." };
    case "delay": return { title, what: `${cap(v.entities)} spend about ${mins(node.config.mean_delay)} here before moving on.`,
      now: [["Here now", number(current.present)], ["Moved on", number(departed)]],
      run: [["Planned time here", mins(node.config.mean_delay)]], tip: "Compare time spent here with what people or work need before moving on." };
    case "sink": return { title, what: `${cap(v.entities)} who are finished leave here.`,
      now: [[cap(v.finished) + " so far", number(live.count(node.id, "entity_completed"))], ["At the exit", number(current.present)]],
      run: [["Average time on site", mins(run.summary.average_cycle_time)], [cap(v.finished) + " per hour across the site", run.summary.throughput.toFixed(1)]],
      tip: "Select a visit to see where its time went before it left." };
  }
}
