import { Eye, ScanLine } from "lucide-react";
import { PACKS } from "@/lib/scene3d-industries";
import type { IndustryId } from "@/lib/scene3d-types";
import type { ReactNode } from "react";

export function FloorViewOptions({
  style, resolvedLabel, onStyle, area, areas, onFocus, children,
}: {
  style: IndustryId | null;
  resolvedLabel: string;
  onStyle: (value: IndustryId | null) => void;
  area: string;
  areas: { id: string; name: string }[];
  onFocus: (id: string) => void;
  children?: ReactNode;
}) {
  return (
    <details className="scene3d-view-options" onKeyDown={(event) => {
      if (event.key !== "Escape" || !event.currentTarget.open) return;
      event.stopPropagation();
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }}>
      <summary className="scene3d-button"><Eye size={15} aria-hidden="true" /> View</summary>
      <div className="scene3d-view-popover">
        <label>Floor appearance
          <select aria-label="Scene style" value={style ?? "auto"} onChange={event =>
            onStyle(event.target.value === "auto" ? null : event.target.value as IndustryId)}>
            <option value="auto">Automatic ({resolvedLabel})</option>
            {Object.values(PACKS).map(pack => <option key={pack.id} value={pack.id}>{pack.label}</option>)}
          </select>
        </label>
        {!!areas.length && <>
          <label>Focus on an area
            <select aria-label="Camera view" value={area} onChange={event => onFocus(event.target.value)}>
              <option value="">Whole site</option>
              {areas.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <button type="button" className="scene3d-button" aria-label="Reset camera to whole site" onClick={() => onFocus("")}>
            <ScanLine size={15} aria-hidden="true" /> Fit whole site
          </button>
        </>}
        {children}
      </div>
    </details>
  );
}
