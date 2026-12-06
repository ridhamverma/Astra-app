import { MeshStandardMaterial } from "three";

const materials = new Map<string, MeshStandardMaterial>();
export function mat(color: string, roughness = .8, doubleSide = false) {
  const key = color + "|" + roughness + "|" + doubleSide;
  let material = materials.get(key);
  if (!material) {
    material = new MeshStandardMaterial({ color, roughness, side: doubleSide ? 2 : 0 });
    materials.set(key, material);
  }
  return material;
}
