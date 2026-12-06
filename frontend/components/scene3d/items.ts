import { BoxGeometry, CylinderGeometry, Group, Mesh } from "three";
import type { ItemKind } from "@/lib/scene3d-types";
import { mat } from "./materials";

const box = new BoxGeometry(1, 1, 1);
const gear = new CylinderGeometry(.23, .23, .12, 10);

export function createItem(kind: ItemKind) {
  const root = new Group();
  const block = (color: string, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new Mesh(box, mat(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    root.add(mesh);
  };
  switch (kind) {
    case "tray":
      block("#314f50", 0, .045, 0, .51, .09, .36);
      block("#f1d3a1", -.07, .14, 0, .28, .13, .21);
      block("#a8604c", .14, .11, .05, .11, .08, .12);
      break;
    case "part": {
      const part = new Mesh(gear, mat("#63848b", .44));
      part.position.y = .09;
      root.add(part);
      block("#a7b9b8", 0, .18, 0, .19, .08, .20);
      break;
    }
    case "ticket":
      block("#5395a6", 0, .04, 0, .39, .08, .27);
      block("#d4ebeb", -.04, .086, -.035, .24, .012, .028);
      block("#d4ebeb", -.09, .086, .035, .14, .012, .018);
      break;
    case "pallet":
      block("#85684a", 0, .05, 0, .49, .10, .41);
      block("#cda979", 0, .18, 0, .43, .19, .36);
      break;
    default:
      block("#c19263", 0, .16, 0, .38, .32, .34);
      block("#f3dbac", 0, .323, 0, .075, .015, .35);
      break;
  }
  return root;
}
