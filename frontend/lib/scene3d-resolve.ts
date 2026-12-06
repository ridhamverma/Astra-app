import type { SimulationModel, SimulationNode } from "../types/simulation";
import type { Archetype, Form, IndustryId, IndustryPack } from "./scene3d-types";
import { PACKS, ARCHETYPE_FORM } from "./scene3d-industries";

const TEMPLATE_TO_INDUSTRY: Record<string, IndustryId> = {
  hospital: "clinic", bank: "bank", restaurant: "restaurant", warehouse: "warehouse", "customer-service": "call-center",
};

/** Which archetypes are legal for which node kind (keyword overrides must respect this). */
const LEGAL: Record<SimulationNode["type"], readonly Archetype[]> = {
  source: ["entrance","loading-dock","phone-lines"],
  queue: ["seating","standing-line","call-board","conveyor-buffer","pallet-rack"],
  process: ["front-desk","service-counter","checkout","consult-room","agent-desk","workstation","kitchen-line","machine","packing-bench","pallet-rack"],
  decision: ["junction"],
  delay: ["bed-bay","pickup-shelf","holding-bay","browse-aisles","seating"],
  sink: ["exit","shipping-dock"],
};

export function resolveIndustry(model: SimulationModel, saved: IndustryId | null, templateBackground?: string | null): IndustryId {
  if (saved && Object.hasOwn(PACKS, saved)) return saved;
  if (templateBackground && Object.hasOwn(TEMPLATE_TO_INDUSTRY, templateBackground)) return TEMPLATE_TO_INDUSTRY[templateBackground];
  const text = [model.name, ...model.nodes.map(n => n.name)].join(" ");
  const signals: [IndustryId, RegExp][] = [
    ["hospital", /hospital|ward|icu|emergency|a&e|triage/i],
    ["clinic", /clinic|patient|doctor|gp|consult/i],
    ["restaurant", /restaurant|kitchen|order|cashier|food|meal|cafe|pickup/i],
    ["bank", /bank|teller|branch|loan|account/i],
    ["factory", /factory|machine|assembly|weld|cnc|press|line|part/i],
    ["warehouse", /warehouse|pick|pack|dispatch|pallet|parcel|ship/i],
    ["call-center", /call|agent|support|ticket|escalat/i],
    ["retail", /shop|store|checkout|till|shopper|retail/i],
  ];
  let best: IndustryId = "generic", score = 0;
  for (const [id, re] of signals) {
    const s = (text.match(new RegExp(re.source, "gi")) ?? []).length;
    if (s > score) { best = id; score = s; }
    else if (s === score && s > 0) best = "generic";
  }
  return best;
}

export function archetypeFor(node: SimulationNode, pack: IndustryPack): Archetype {
  for (const [re, a] of pack.keywords) if (re.test(node.name) && LEGAL[node.type].includes(a)) return a;
  return pack.defaults[node.type];
}

export function formFor(archetype: Archetype, pack: IndustryPack): Form {
  if (pack.form === "item") return "item";
  if (archetype === "agent-desk") return "person";
  return ARCHETYPE_FORM[archetype] ?? "person";
}
