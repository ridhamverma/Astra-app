import type { ActiveEntity, TimelinePlayer } from "./playback";
import type { FloorPlan, Form, IndustryPack, Slot } from "./scene3d-types";

export const MAX_ACTORS = 160;
export type Status = "arriving" | "walking" | "waiting" | "late" | "serving" | "resting" | "leaving";
export interface ActorTarget {
  id: string;
  entityId: string;
  form: Form;
  zoneId: string;
  slot: Slot;
  status: Status;
  waitedSoFar: number;
}

export function stateAt(entity: ActiveEntity, kind: string, now: number, lateAfter: number): Status {
  if (kind === "source") return "arriving";
  if (kind === "sink") return "leaving";
  if (kind === "delay") return "resting";
  if (entity.state === "serving") return "serving";
  if (kind !== "queue" && entity.state !== "waiting") return "walking";
  return now - entity.enteredAt > lateAfter ? "late" : "waiting";
}

export function actorTargets(player: TimelinePlayer, plan: FloorPlan, pack: IndustryPack, limit = MAX_ACTORS) {
  const targets: ActorTarget[] = [];
  const overflow = new Map<string, number>();
  for (const zone of plan.zones.values()) {
    const people = player.atNode(zone.nodeId);
    let waitIndex = 0, hidden = 0;
    for (const entity of people) {
      if (targets.length >= limit) { hidden++; continue; }
      const serving = entity.state === "serving" && entity.serviceSlot !== undefined;
      let slot;
      if (serving) slot = zone.serviceSlots[entity.serviceSlot!];
      else {
        const i = waitIndex++;
        slot = zone.waitSlots[i] ?? zone.overflow[i - zone.waitSlots.length];
      }
      const status = stateAt(entity, zone.kind, player.time, pack.lateAfter);
      if (slot) targets.push({
        id: entity.id, entityId: entity.id, zoneId: zone.nodeId, slot, status,
        form: zone.form, waitedSoFar: Math.max(0, player.time - entity.enteredAt),
      });
      else hidden++;
    }
    if (hidden) overflow.set(zone.nodeId, hidden);
  }
  if (plan.companion) {
    const { nodeId, waitSlots } = plan.companion;
    // The companion represents the same visit. It never contributes to engine totals.
    const orders = [...plan.zones.values()].filter(zone => zone.form === "item")
      .flatMap(zone => player.atNode(zone.nodeId)).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    const count = Math.min(orders.length, waitSlots.length, Math.max(0, limit - targets.length));
    for (let i = 0; i < count; i++) {
      const entity = orders[i];
      const wait = Math.max(0, player.time - entity.createdAt);
      targets.push({ id: entity.id + "#person", entityId: entity.id, form: "person", zoneId: nodeId, slot: waitSlots[i], waitedSoFar: wait, status: wait > pack.lateAfter ? "late" : "waiting" });
    }
    if (orders.length > count) overflow.set(nodeId, orders.length - count);
  }
  return { targets, overflow };
}
