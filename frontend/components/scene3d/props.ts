import type { IndustryPack, Slot, Vec2, Zone } from "@/lib/scene3d-types";

export type Shape = "box" | "round" | "leaf" | "sphere";
export interface Part { shape: Shape; size: [number, number, number]; at: [number, number, number]; color: string; angle: number }
export type Build = (color: string, w: number, h: number, d: number, x: number, y: number, z: number, angle?: number, shape?: Shape) => void;
export const palette = { ink: "#26333a", wood: "#ab7753", steel: "#a6b6bb", white: "#edf0e8", glass: "#8eb7c4", green: "#526c59", orange: "#ce863d" };

function chair(add: Build, { x, z, facing }: Slot, color = "#527d88") {
  const back = -.26;
  add(color, .51, .085, .48, x, .47, z, facing);
  add(color, .50, .45, .085, x + Math.sin(facing) * back, .73, z + Math.cos(facing) * back, facing);
  for (const dx of [-.19, .19]) for (const dz of [-.17, .17]) {
    add(palette.ink, .045, .44, .045, x + dx, .22, z + dz);
  }
}

export function plant(add: Build, x: number, z: number, scale = 1) {
  add("#c6a88d", .43 * scale, .44 * scale, .43 * scale, x, .22 * scale, z, 0, "round");
  add("#61764e", .055, .85 * scale, .055, x, .66 * scale, z, 0, "round");
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    add(i % 2 ? "#47745b" : "#73956a", .39 * scale, (.32 + i * .045) * scale, .36 * scale, x + Math.cos(a) * .19 * scale, (1.04 + i * .07) * scale, z + Math.sin(a) * .19 * scale, a, "leaf");
  }
}

function screen(add: Build, x: number, y: number, z: number, w = .55) {
  add(palette.ink, w, w * .57, .075, x, y, z);
  add("#8bbdbd", w * .87, w * .43, .025, x, y, z + .05);
  add(palette.ink, .08, .17, .12, x, y - w * .34, z);
}

function desk(add: Build, x: number, z: number, w: number, color = palette.wood) {
  add(color, w, .095, .74, x, .78, z);
  for (const side of [-1, 1]) add(palette.ink, .075, .74, .64, x + side * (w / 2 - .09), .37, z);
}

function bed(add: Build, x: number, z: number) {
  add(palette.ink, .75, .34, 1.94, x, .24, z);
  add("#dce7e1", .89, .17, 2.02, x, .60, z);
  add("#f6f1e6", .67, .12, .42, x, .69, z - .66);
  add("#83aaa3", .88, .07, 1.1, x, .70, z + .32);
  for (const side of [-1, 1]) {
    add(palette.steel, .055, .11, .86, x + side * .46, .79, z);
    for (const dz of [-.62, .64]) add(palette.ink, .15, .15, .15, x + side * .33, .10, z + dz, 0, "sphere");
  }
  add(palette.steel, .04, 1.65, .04, x + .7, .82, z - .55);
  add("#bbd6d6", .2, .29, .092, x + .7, 1.4, z - .55);
}

function equipment(add: Build, zone: Zone, worker: Slot, service: Slot, index: number) {
  const { x, z } = service;
  const a = zone.archetype;
  const consult = a === "consult-room";
  if (consult) {
    const centerZ = worker.z + 2.25;
    desk(add, worker.x, worker.z + .75, 1.6);
    screen(add, worker.x + .28, 1.09, worker.z + .81);
    chair(add, service);
    bed(add, worker.x - 3.18, centerZ + .96);
    add("#dfc5a6", .85, .85, .49, worker.x + .58, .43, centerZ + 1.8);
    add("#bfd4cf", .65, .54, .055, worker.x - 2.85, 1.16, centerZ - 2.57);
  } else if (a === "machine") {
    add("#495b63", 1.7, 1.46, .84, x, .73, z + .56);
    add("#203d45", 1.13, .68, .045, x, .96, z + .11);
    add("#7cd0bb", .45, .045, .055, x, 1.02, z + .08);
    add("#c9953f", .065, 1.20, .065, x + .96, .6, z - .62);
    add("#c9953f", .065, 1.20, .065, x - .96, .6, z - .62);
  } else if (a === "kitchen-line") {
    desk(add, x, z, 1.49, palette.steel);
    add(palette.ink, .83, .08, .62, x, .85, z + .14);
    for (const dx of [-.25, .25]) add("#515757", .32, .045, .32, x + dx, .91, z + .12, 0, "round");
    add(palette.steel, 1.43, .26, .86, x, 1.98, z + .12);
    add("#f1b872", .76, .045, .11, x, 1.83, z + .12);
  } else if (a === "packing-bench" || a === "pallet-rack") {
    desk(add, x, z, a === "pallet-rack" ? 1.2 : 1.86, "#76939d");
    add("#bf8e5c", .41, .35, .33, x - .44, 1.0, z + .06);
    add("#e9d7ad", .075, .07, .33, x - .44, 1.21, z + .06);
    add("#394d52", .32, .05, .27, x + .43, .85, z + .13);
  } else {
    const counter = a === "front-desk" || a === "service-counter" || a === "checkout";
    const counterZ = worker.z + .65;
    desk(add, worker.x, counterZ, a === "checkout" ? 2.05 : 1.6, counter ? "#bd8661" : "#d7c5a8");
    if (counter) {
      add("#e6ded0", a === "checkout" ? 1.94 : 1.48, .57, .13, worker.x, .40, counterZ + .29);
      add("#9cbac1", .57, .44, .032, worker.x + .44, 1.04, counterZ + .28);
      add(palette.ink, .17, .085, .21, worker.x - .42, .86, counterZ + .26);
    }
    if (a === "agent-desk") {
      add("#789396", 1.65, .51, .095, worker.x, 1.04, counterZ + .42);
      screen(add, worker.x + .38, 1.12, counterZ);
    }
    if (a === "workstation") add("#a6b6bb", .7, .56, .43, worker.x + .45, 1.12, counterZ);
    screen(add, worker.x - .25, 1.12, counterZ);
    add(palette.ink, .40, .026, .14, worker.x - .18, .85, counterZ - .25);
    if (service.pose === "sit") chair(add, service);
  }
  if (worker.pose === "sit") chair(add, worker, "#394c57");
  if (index === 0 && (consult || a === "front-desk")) plant(add, zone.center.x - zone.w / 2 + .52, worker.z + .55, .75);
}

function belt(add: Build, x: number, z: number, width: number, y = .87) {
  add("#354c55", width, .17, .93, x, y - .12, z);
  for (let dx = -width / 2 + .18; dx < width / 2 - .09; dx += .28) add("#9aa9ae", .11, .058, .82, x + dx, y - .015, z);
  for (const side of [-1, 1]) add("#6d8490", width, .12, .07, x, y, z + side * .49);
}

function shelves(add: Build, x: number, z: number, width: number, retail = false) {
  for (const side of [-1, 1]) add(retail ? "#b1a08c" : "#c6884f", .11, 1.73, .84, x + side * width / 2, .87, z);
  for (const y of [.3, .88, 1.42]) {
    add(retail ? "#d7c9b1" : "#536b76", width, .08, .78, x, y - .07, z);
    for (let i = 0; i < Math.floor(width / .58); i++) {
      const color = retail ? ["#a8776e", "#79958c", "#bb9e5c"][i % 3] : ["#bd986f", "#d5b28c", "#986f54"][i % 3];
      add(color, .42, .29, .51, x - width / 2 + .33 + i * .58, y + .11, z);
    }
  }
}

export function zoneProps(add: Build, zone: Zone, pack: IndustryPack) {
  const { x, z } = zone.center;
  const a = zone.archetype, back = z - zone.d / 2 + .48;
  zone.workers.forEach((worker, i) => equipment(add, zone, worker, zone.serviceSlots[i], i));
  zone.closedStations?.forEach(({ worker, service }, i) => equipment(add, zone, worker, service, zone.workers.length + i));
  if (a === "seating") {
    zone.waitSlots.filter(slot => slot.pose === "sit").forEach(slot => chair(add, slot, pack.id === "restaurant" ? "#97694e" : "#567b87"));
    add(palette.wood, 1.1, .42, .44, x + zone.w / 2 - .8, .24, z);
    if (pack.decor.includes("vending")) {
      add("#546b73", .62, 1.57, .58, x - zone.w / 2 + .53, .79, back + .14);
      add("#9ab4b7", .48, .69, .042, x - zone.w / 2 + .53, 1.07, back + .44);
      for (const dy of [.89, 1.06, 1.22]) add("#ddd2ac", .39, .032, .055, x - zone.w / 2 + .53, dy, back + .46);
    }
    add("#cad9cf", .28, .035, .2, x + zone.w / 2 - .8, .47, z);
    if (pack.decor.includes("water-cooler")) {
      add("#e8e6dc", .46, .77, .42, x + zone.w / 2 - .52, .39, back);
      add("#91b9c5", .31, .47, .31, x + zone.w / 2 - .52, .99, back, 0, "round");
    }
  }
  if (a === "bed-bay") {
    for (const slot of zone.waitSlots) {
      bed(add, slot.x, slot.z);
      screen(add, slot.x, 1.45, slot.z - 1.12);
      add("#adc8c1", .063, 1.59, 1.05, slot.x + 1.02, .81, slot.z - .32);
    }
  }
  if (a === "standing-line") {
    const lanes = [...new Set(zone.waitSlots.map(slot => slot.z))];
    for (const lane of lanes) {
      add("#674f48", 4.5, .052, .065, x, .87, lane - .37);
      for (const dx of [-2.24, 0, 2.24]) {
        add(palette.steel, .055, .91, .055, x + dx, .45, lane - .37, 0, "round");
        add(palette.ink, .19, .047, .19, x + dx, .024, lane - .37, 0, "round");
      }
    }
  }
  if (a === "conveyor-buffer" || a === "call-board" || a === "pickup-shelf" || (a === "pallet-rack" && !zone.workers.length)) {
    const lanes = [...new Set(zone.waitSlots.map(slot => slot.z))];
    for (const lane of lanes) belt(add, x, lane, zone.w - 1.65, a === "pickup-shelf" && zone.form === "person" ? .80 : .87);
  }
  if (a === "pallet-rack" || a === "browse-aisles") shelves(add, x, back, zone.w - 1.4, a === "browse-aisles");
  if (a === "holding-bay") {
    add("#b9934f", zone.w - 1.1, .021, .07, x, .028, back);
    for (const side of [-1, 1]) add("#b9934f", .07, .023, zone.d - 1.1, x + side * (zone.w / 2 - .55), .028, z);
    if (zone.form === "item") for (const lane of new Set(zone.waitSlots.map(s => s.z))) belt(add, x, lane, zone.w - 1.3);
  }
  if (a === "entrance" || a === "exit" || a === "loading-dock" || a === "shipping-dock" || a === "phone-lines") {
    add("#435258", zone.w - .8, .025, 2.05, x, .034, z);
    if (a === "loading-dock" || a === "shipping-dock") belt(add, x, z, zone.w - 1.3, .19);
    if (a === "phone-lines") {
      screen(add, x, 1.32, back, 1.25);
      belt(add, x, z, zone.w - 1.3, .19);
    }
  }
  if (a === "entrance" && pack.decor.includes("atm")) {
    const px = x + zone.w / 2 - .65;
    add("#465b6c", .62, 1.46, .44, px, .73, back);
    screen(add, px, 1.17, back + .21, .45);
    add("#cadad9", .31, .036, .14, px, .88, back + .27);
  }
  if (a === "junction") {
    add("#496068", 1.65, .035, 1.65, x, .03, z, 0, "round");
    for (const delta of [-.39, .39]) {
      add("#dfe1d3", .56, .013, .095, x + .02, .057, z + delta * .53, delta);
      add("#dfe1d3", .25, .014, .084, x + .26, .058, z + delta * 1.11, delta + 1.07);
    }
  }
  if (pack.decor.includes("plants") && ["seating", "entrance", "exit", "agent-desk", "service-counter"].includes(a)) {
    plant(add, x + zone.w / 2 - .52, back);
    if (zone.w > 6) plant(add, x - zone.w / 2 + .53, back, .83);
  }
}

export function exteriorProps(add: Build, pack: IndustryPack, b: { minX: number; maxX: number; minZ: number; maxZ: number }, door: Vec2) {
  if (pack.exterior === "none") return;
  const x = (b.minX + b.maxX) / 2, w = b.maxX - b.minX;
  const z = b.maxZ + 2;
  const yard = pack.exterior === "yard", parking = pack.exterior === "parking";
  add(yard ? "#858b87" : "#9da891", w + 7, .15, 5.25, x, -.14, z + .1);
  add("#626e72", w + 6.9, .06, parking ? 2.93 : 1.95, x, -.035, z + .25);
  add("#c9c4b4", w + 6.8, .045, .64, x, -.012, b.maxZ + .08);
  const count = Math.min(parking ? 4 : 3, Math.floor(w / 7));
  for (let i = 0; i < count; i++) {
    const pos = b.minX + 3 + i * Math.min(9, w / count);
    if (parking || yard) {
      const color = ["#718995", "#d9d5ca", "#9a6257", "#526b60"][i];
      const length = yard ? 4.5 : 2.55;
      add("#d9dbbd", .08, .013, 2.34, pos - 1.58, .002, z + .14);
      add(color, length, .49, 1.19, pos, .32, z + .17);
      add(yard ? "#dedbc9" : "#3f5965", length * .52, .39, 1.04, pos + (yard ? -.65 : -.12), .70, z + .17);
      for (const offset of [-1, 1]) for (const side of [-1, 1]) add("#2c3536", .35, .35, .18, pos + offset * length * .31, .185, z + .17 + side * .6, 0, "sphere");
      if (i === 0 && pack.decor.includes("ambulance")) {
        add("#f1ece0", 1.32, .64, 1.14, pos - .45, .67, z + .17);
        add("#ab5045", .53, .09, .08, pos - .45, .69, z + .77);
      }
    } else {
      add("#d8d5c4", 1.4, .04, .065, pos, .008, z + .24);
    }
  }
  if (yard) {
    const forkliftX = b.maxX - 3.3;
    add("#c38c49", 1.15, .54, .71, forkliftX, .38, z + .42);
    add("#465c5c", .11, 1.28, .13, forkliftX + .54, .76, z + .42);
    for (const offset of [-.27, .27]) {
      add("#3b4949", .31, .31, .22, forkliftX - .29, .18, z + .42 + offset, 0, "sphere");
      add("#696d61", 1.15, .047, .089, forkliftX + .87, .13, z + .42 + offset);
    }
  }
  for (const dx of [b.minX - 2.15, x + 1.2, b.maxX + 2.05]) {
    const treeZ = dx === x + 1.2 ? z + 2.15 : b.minZ + 3.5;
    add("#665645", .22, 1.83, .22, dx, .9, treeZ, 0, "round");
    add("#68825d", 1.95, 1.90, 1.68, dx, 2.12, treeZ, .24, "leaf");
    add("#7a9467", 1.10, 1.09, 1.1, dx - .42, 2.78, treeZ + .24, .8, "leaf");
  }
  add("#b0b8b2", 3.25, .1, 3.62, door.x - 1.45, -.035, door.z);
  add(yard ? "#829596" : "#6d8790", 1.9, .15, 3.65, door.x - .87, 2.58, door.z);
}
