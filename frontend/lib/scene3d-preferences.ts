import { industryIds } from "./scene3d-types";
import type { IndustryId } from "./scene3d-types";

const session = new Map<string, string>();
function read(key: string) {
  try { return session.get(key) ?? localStorage.getItem(key); }
  catch { return session.get(key); }
}
function write(key: string, value: string) {
  session.set(key, value);
  try { localStorage.setItem(key, value); }
  catch { /* Keep the preference for this session. */ }
}
const styleKey = (projectId?: string) => `astra-scene-style-${projectId || "draft"}`;
export function readSceneStyle(projectId?: string): IndustryId | null {
  const value = read(styleKey(projectId));
  return industryIds.find(id => id === value) ?? null;
}
export function writeSceneStyle(projectId: string | undefined, industry: IndustryId | null) {
  write(styleKey(projectId), industry ?? "");
}
export type PlaybackView = "3d" | "map";
const viewKey = "astra-playback-view";
export function readPlaybackView(): PlaybackView | null {
  const value = read(viewKey);
  return value === "3d" || value === "map" ? value : null;
}
export function writePlaybackView(view: PlaybackView) { write(viewKey, view); }

let webgl2: boolean | undefined;
export function supportsFloor() {
  if (webgl2 !== undefined) return webgl2;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return webgl2 = Boolean(context);
  } catch { return webgl2 = false; }
}
