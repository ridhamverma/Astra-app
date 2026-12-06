import * as THREE from "three";
import { mat } from "./materials";
import type { Outfit } from "@/lib/scene3d-types";

export interface Look {
  shirt: string; pants: string; skin: string; hair: string; shoe: string;
  longHair?: boolean; bun?: boolean; glasses?: boolean; phone?: boolean; bag?: string | null;
  coat?: boolean; apron?: boolean; scrubs?: boolean; hardHat?: boolean; vest?: boolean; headset?: boolean;
  older?: boolean; sleeves?: boolean;
}
export interface Limb { top: THREE.Group; joint: THREE.Group }
export interface Rig { root: THREE.Group; hips: THREE.Group; torso: THREE.Group; head: THREE.Group; legL: Limb; legR: Limb; armL: Limb; armR: Limb; look: Look; seed: number }

const G = {
  pelvis: new THREE.BoxGeometry(.32, .2, .2),
  thigh: new THREE.CylinderGeometry(.072, .059, .45, 10), shin: new THREE.CylinderGeometry(.059, .045, .44, 10),
  knee: new THREE.SphereGeometry(.06, 10, 8), foot: new THREE.BoxGeometry(.11, .08, .26),
  chest: new THREE.CylinderGeometry(.19, .155, .52, 16), shoulders: new THREE.SphereGeometry(.2, 16, 10),
  neck: new THREE.CylinderGeometry(.05, .055, .1, 10), skull: new THREE.SphereGeometry(.115, 20, 16),
  ear: new THREE.SphereGeometry(.025, 8, 6), eye: new THREE.SphereGeometry(.013, 6, 6), nose: new THREE.SphereGeometry(.02, 6, 6),
  upper: new THREE.CylinderGeometry(.05, .041, .3, 10), fore: new THREE.CylinderGeometry(.041, .031, .27, 10), hand: new THREE.SphereGeometry(.045, 8, 8),
  coat: new THREE.CylinderGeometry(.2, .25, .8, 16, 1, true), hat: new THREE.SphereGeometry(.14, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  bag: new THREE.BoxGeometry(.24, .2, .08), phone: new THREE.BoxGeometry(.06, .11, .012), lens: new THREE.TorusGeometry(.028, .005, 6, 16),
};
const hairShort = new THREE.SphereGeometry(.124, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const hairLong = new THREE.SphereGeometry(.124, 12, 8, 0, Math.PI * 2, 0, Math.PI * .72);
const headphones = new THREE.TorusGeometry(.125, .014, 6, 12, Math.PI);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };

function limb(parent: THREE.Object3D, upper: THREE.BufferGeometry, lower: THREE.BufferGeometry, l1: number, l2: number, c1: THREE.Material, c2: THREE.Material, x: number, y: number): Limb {
  const top = new THREE.Group(); top.position.set(x, y, 0); parent.add(top);
  const a = mesh(upper, c1); a.position.y = -l1 / 2; top.add(a);
  const joint = new THREE.Group(); joint.position.y = -l1; top.add(joint);
  joint.add(mesh(G.knee, c1));
  const b = mesh(lower, c2); b.position.y = -l2 / 2; joint.add(b);
  return { top, joint };
}

export function createHumanoid(look: Look, seed: number): Rig {
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = .99; root.add(hips);
  const pants = mat(look.pants, .85), shirt = mat(look.shirt, .88), skin = mat(look.skin, .6), hair = mat(look.hair, .95);
  hips.add(mesh(G.pelvis, pants));
  const legL = limb(hips, G.thigh, G.shin, .45, .44, pants, pants, -.09, -.06);
  const legR = limb(hips, G.thigh, G.shin, .45, .44, pants, pants, .09, -.06);
  for (const l of [legL, legR]) { const f = mesh(G.foot, mat(look.shoe, .5)); f.position.set(0, -.47, .06); l.joint.add(f); }
  const torso = new THREE.Group(); torso.position.y = .06; hips.add(torso);
  const chest = mesh(G.chest, shirt); chest.position.y = .28; chest.scale.z = .68; torso.add(chest);
  const sh = mesh(G.shoulders, shirt); sh.scale.set(1.12, .42, .7); sh.position.y = .52; torso.add(sh);
  if (look.coat || look.apron) {
    const c = mesh(G.coat, mat(look.coat ? "#f4f6f7" : "#2f2f2f", .85, true)); c.position.y = look.apron ? .05 : .15; c.scale.set(look.apron ? .9 : 1, look.apron ? .7 : 1, .74); torso.add(c);
  }
  if (look.vest) { const v = mesh(G.chest, mat("#e8f442", .6)); v.position.y = .3; v.scale.set(1.04, .8, .72); torso.add(v); }
  const neck = mesh(G.neck, skin); neck.position.y = .6; torso.add(neck);
  const head = new THREE.Group(); head.position.y = .74; torso.add(head);
  const skull = mesh(G.skull, skin); skull.scale.set(.95, 1.12, 1.02); head.add(skull);
  for (const u of [-.115, .115]) { const e = mesh(G.ear, skin); e.position.x = u; head.add(e); }
  const hairGeo = look.longHair ? hairLong : hairShort;
  const h = mesh(hairGeo, hair); h.position.set(0, .025, -.012); h.scale.set(.98, 1.1, 1.06); head.add(h);
  if (look.bun) { const b = mesh(G.knee, hair); b.position.set(0, .09, -.11); head.add(b); }
  for (const u of [-.04, .04]) { const e = mesh(G.eye, mat("#1c1c1c", .4)); e.position.set(u, .015, .105); head.add(e); }
  const nose = mesh(G.nose, skin); nose.position.set(0, -.015, .117); head.add(nose);
  if (look.glasses) for (const u of [-.042, .042]) { const g = mesh(G.lens, mat("#1c1c1c", .3)); g.position.set(u, .015, .118); head.add(g); }
  if (look.hardHat) { const hh = mesh(G.hat, mat("#f2c14e", .4)); hh.position.y = .04; head.add(hh); }
  if (look.headset) { const hs = mesh(headphones, mat("#222222", .4)); hs.position.y = .02; head.add(hs); }
  const sleeve = look.sleeves ? shirt : skin;
  const armL = limb(torso, G.upper, G.fore, .3, .27, shirt, sleeve, -.25, .5);
  const armR = limb(torso, G.upper, G.fore, .3, .27, shirt, sleeve, .25, .5);
  for (const [a, s] of [[armL, -1], [armR, 1]] as const) { const hd = mesh(G.hand, skin); hd.position.y = -.3; a.joint.add(hd); a.top.rotation.z = s * .06; }
  if (look.phone) { const p = mesh(G.phone, mat("#111", .3)); p.position.set(0, -.33, .04); armR.joint.add(p); }
  if (look.bag) { const b = mesh(G.bag, mat(look.bag, .6)); b.position.set(0, -.42, 0); armL.joint.add(b); }
  return { root, hips, torso, head, legL, legR, armL, armR, look, seed };
}

export type RigPose = "walk" | "stand" | "sit" | "sit-desk" | "lie" | "work";

/** Pure function of (pose, phase, clock). Called in useFrame; no allocation. */
export function applyPose(r: Rig, pose: RigPose, phase: number, t: number) {
  const s = Math.sin(phase), { legL, legR, armL, armR, hips, torso, head, look } = r;
  r.root.rotation.x = 0;
  if (pose === "walk") {
    hips.position.y = .99 + Math.abs(Math.cos(phase)) * .035;
    legL.top.rotation.x = -s * .45; legR.top.rotation.x = s * .45;
    legL.joint.rotation.x = .08 + Math.max(0, Math.sin(phase - 1.3)) * .75;
    legR.joint.rotation.x = .08 + Math.max(0, Math.sin(phase + Math.PI - 1.3)) * .75;
    armL.top.rotation.x = look.bag ? .05 : s * .38; armL.joint.rotation.x = look.bag ? -.05 : -.25 - Math.max(0, s) * .2;
    armR.top.rotation.x = look.phone ? -.5 : -s * .38; armR.joint.rotation.x = look.phone ? -1.4 : -.25 - Math.max(0, -s) * .2;
    torso.rotation.set(look.older ? .18 : .04, s * .07, 0); head.rotation.set(look.phone ? .35 : 0, 0, 0);
    return;
  }
  if (pose === "sit" || pose === "sit-desk") {
    hips.position.y = .54;
    legL.top.rotation.x = legR.top.rotation.x = -Math.PI / 2 + .05;
    legL.joint.rotation.x = legR.joint.rotation.x = Math.PI / 2 - .1;
    torso.rotation.set(-.06 + Math.sin(t * 1.3) * .012, 0, 0);
    if (pose === "sit-desk") {
      armL.top.rotation.x = armR.top.rotation.x = -.75;
      armL.joint.rotation.x = -.7 + Math.sin(t * 9) * .05; armR.joint.rotation.x = -.7 + Math.cos(t * 8) * .05;
      head.rotation.set(.12, Math.sin(t * .5) * .15, 0);
    } else if (look.phone) {
      armL.top.rotation.x = -.35; armL.joint.rotation.x = -.9; armR.top.rotation.x = -.45; armR.joint.rotation.x = -1.45; head.rotation.set(.35, 0, 0);
    } else {
      armL.top.rotation.x = armR.top.rotation.x = -.4; armL.joint.rotation.x = armR.joint.rotation.x = -.85;
      head.rotation.set(Math.sin(t * .7 + r.seed) * .12, Math.sin(t * .4 + r.seed) * .35, 0);
    }
    return;
  }
  hips.position.y = .99;
  legL.top.rotation.x = legR.top.rotation.x = 0; legL.joint.rotation.x = legR.joint.rotation.x = .03;
  torso.rotation.set(pose === "lie" ? 0 : (look.older ? .15 : 0) + Math.sin(t * 1.3) * .012, 0, 0);
  if (pose === "work") {
    armL.top.rotation.x = -.9 + Math.sin(t * 3 + r.seed) * .25; armR.top.rotation.x = -.9 + Math.cos(t * 3 + r.seed) * .25;
    armL.joint.rotation.x = armR.joint.rotation.x = -.6; head.rotation.set(.3, 0, 0);
  } else if (look.phone && pose === "stand") {
    armR.top.rotation.x = -.5; armR.joint.rotation.x = -1.5; armL.top.rotation.x = .05; armL.joint.rotation.x = -.15; head.rotation.set(.4, 0, 0);
  } else {
    armL.top.rotation.x = armR.top.rotation.x = .04; armL.joint.rotation.x = armR.joint.rotation.x = -.15;
    head.rotation.set(0, pose === "lie" ? 0 : Math.sin(t * .5 + r.seed) * .25, 0);
  }
  if (pose === "lie") r.root.rotation.x = -Math.PI / 2;
}

/** Deterministic look from entity id (same person every replay). */
export function lookFor(id: string, outfit: Outfit, staff = false): Look {
  let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const pick = <T,>(a: readonly T[], k: number) => a[(h >>> k) % a.length];
  const older = (h % 100) < 18;
  return {
    shirt: pick(outfit.shirts, 0), pants: pick(outfit.pants, 3), shoe: pick(outfit.shoes, 6),
    skin: pick(["#e8b591","#b97854","#7d4e39","#f2cbb0","#d9a07a","#c68863"], 9),
    hair: older ? "#d9d6d0" : pick(["#2b2420","#5a3d2b","#8f7a66","#1a1a1a","#a0522d","#d8c9a8"], 12),
    longHair: ((h >>> 15) & 1) === 1, bun: (h >>> 16) % 7 === 0, glasses: older || (h >>> 17) % 5 === 0,
    phone: !staff && !older && (h >>> 18) % 3 === 0, bag: !staff && (h >>> 19) % 3 === 0 ? pick(["#6b3f2a","#2b2b2b","#a0522d","#7a2f4f"], 20) : null,
    sleeves: staff || ((h >>> 22) & 1) === 1, older: !staff && older,
    coat: outfit.coat, apron: outfit.apron, vest: outfit.vest, scrubs: outfit.scrubs, hardHat: outfit.hardHat, headset: outfit.headset,
  };
}
