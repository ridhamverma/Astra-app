import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import type { FloorFinish } from "@/lib/scene3d-types";

const finishes: Record<FloorFinish, [string, string]> = {
  oak: ["#c59e74", "#8d684a"], tile: ["#e2e9e7", "#b0bcbb"],
  carpet: ["#879aab", "#61778d"], concrete: ["#b5b9b6", "#818881"],
  epoxy: ["#788f89", "#5d756e"], terrazzo: ["#e2dbcb", "#9d9d92"],
};

export function floorTexture(finish: FloorFinish, width: number, depth: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const [ground, grain] = finishes[finish];
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, 128, 128);
  let seed = 34931;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  ctx.fillStyle = grain;
  if (finish === "oak" || finish === "tile" || finish === "concrete") {
    const plank = finish === "oak", pitch = plank ? 16 : finish === "tile" ? 32 : 64;
    ctx.globalAlpha = .52;
    for (let row = 0; row < 128; row += pitch) {
      ctx.fillRect(0, row, 128, 1.5);
      if (plank) ctx.fillRect((row * 3) % 128, row, 1, pitch);
      else ctx.fillRect(row, 0, 1.5, 128);
    }
  }
  for (let i = 0; i < (finish === "terrazzo" ? 950 : 1800); i++) {
    ctx.globalAlpha = random() * (finish === "terrazzo" ? .65 : .24);
    ctx.fillRect(random() * 128, random() * 128, finish === "oak" ? 4 + random() * 21 : 1 + random(), 1 + random());
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.repeat.set(width / 4, depth / 4);
  texture.anisotropy = 4;
  return texture;
}
