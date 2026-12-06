import type { SimulationNode } from "../types/simulation";

export type NodeKind = SimulationNode["type"];
export const industryIds = ["clinic", "hospital", "restaurant", "bank", "factory", "warehouse", "call-center", "retail", "generic"] as const;
export type IndustryId = typeof industryIds[number];

export type Pose = "stand" | "sit" | "lie" | "walk" | "work" | "item";
export type Form = "person" | "item";
export type ItemKind = "tray" | "box" | "pallet" | "part" | "parcel" | "ticket";

export type Archetype =
  | "entrance" | "loading-dock" | "phone-lines"           // where things arrive
  | "front-desk" | "service-counter" | "checkout"          // short face-to-face service
  | "consult-room" | "agent-desk" | "workstation"          // private / seated service
  | "kitchen-line" | "machine" | "packing-bench"           // work done on items
  | "seating" | "standing-line" | "call-board"             // waiting
  | "conveyor-buffer" | "pallet-rack"                      // goods waiting
  | "bed-bay" | "pickup-shelf" | "holding-bay" | "browse-aisles" // timed stay
  | "junction"                                             // decisions
  | "exit" | "shipping-dock";                              // where things leave

export type FloorFinish = "oak" | "tile" | "carpet" | "concrete" | "epoxy" | "terrazzo";
export type Exterior = "parking" | "street" | "yard" | "none";
export type DecorId =
  | "plants" | "now-board" | "vending" | "water-cooler" | "kids-corner" | "art" | "windows"
  | "menu-board" | "safety-lines" | "forklift" | "racks" | "atm" | "brochures"
  | "headset-wall" | "shelving" | "trolleys" | "ambulance";

export interface Vocabulary {
  entity: string;        // "patient"
  entities: string;      // "patients"
  worker: string;        // "doctor"   (generic fallback per archetype in copy)
  workers: string;
  venue: string;         // "clinic"
  finished: string;      // "sent home" / "served" / "shipped"
  board: string;         // TV title: "Now seeing" / "Now serving" / "Orders ready"
}

export interface Outfit {
  shirts: readonly string[]; pants: readonly string[]; shoes: readonly string[];
  coat?: boolean; apron?: boolean; hardHat?: boolean; vest?: boolean; headset?: boolean; scrubs?: boolean;
}

export interface IndustryPack {
  id: IndustryId;
  label: string;                 // shown in Scene style picker
  form: Form;                    // default form of the moving thing
  item?: ItemKind;               // when form === "item" (or for item-form archetypes)
  companionWait?: boolean;       // person waits in a "waiting for your order" area while the item is worked on
  vocab: Vocabulary;
  floor: FloorFinish;
  zoneFloors: Partial<Record<Archetype, FloorFinish>>;
  wall: string;                  // paint colour
  exterior: Exterior;
  defaults: Record<NodeKind, Archetype>;
  keywords: ReadonlyArray<readonly [RegExp, Archetype]>;
  workerByArchetype: Partial<Record<Archetype, string>>; // "doctor", "cook", "machine operator"
  staff: Outfit;
  visitors: Outfit;
  decor: readonly DecorId[];
  lateAfter: number;             // minutes in a waiting area before the ring turns red
}

export interface Vec2 { x: number; z: number }
export interface Slot extends Vec2 { facing: number; pose: Pose; y?: number }
export interface Wall { a: Vec2; b: Vec2; height: number; door?: { at: number; width: number } }

export interface Zone {
  nodeId: string;
  name: string;
  kind: NodeKind;
  archetype: Archetype;
  form: Form;                    // what is rendered while inside this zone
  center: Vec2; w: number; d: number;
  entry: Vec2; exit: Vec2;
  waitSlots: Slot[];             // waiting / present positions
  serviceSlots: Slot[];          // index = engine serviceSlot
  workers: Slot[];               // staffed positions from the run
  closedStations?: { worker: Slot; service: Slot }[];
  overflow: Slot[];              // standing room when waitSlots are full
  walls: Wall[];
  floor: FloorFinish;
  label: { x: number; y: number; z: number };
}

export interface Route { key: string; from: string; to: string; points: Vec2[]; length: number }

export interface FloorPlan {
  zones: Map<string, Zone>;
  routes: Map<string, Route>;          // key = routeKey(from, to) from lib/playback.ts
  companion?: Zone;                    // virtual "Waiting for your order" zone (not in model)
  shell: Wall[];
  doors: { in: Vec2; out: Vec2 };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
