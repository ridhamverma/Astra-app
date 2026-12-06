import { ArrowUpRight, X } from "lucide-react";
import type { Explanation } from "@/lib/scene3d-copy";

function Details({ rows }: { rows: Explanation["now"] }) {
  return <dl>{rows.map(([key, value], i) => <div key={key + i}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
}

export function ExplainPanel({ details, visit, follow, onClose, onFollow }: { details: Explanation; visit: boolean; follow: boolean; onClose: () => void; onFollow: (() => void) | undefined }) {
  return <aside className="scene3d-panel" aria-label={visit ? "Visit details" : "Area details"} onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
  }}>
    <header>
      <h3>{details.title}</h3>
      <button type="button" className="scene3d-icon-button" onClick={onClose} aria-label="Close details"><X size={17} /></button>
    </header>
    {!visit && <h4>What happens here</h4>}
    <p>{details.what}</p>
    {onFollow && <button type="button" className="scene3d-button scene3d-follow" onClick={onFollow} aria-pressed={follow}><ArrowUpRight size={14} />{follow ? "Stop following" : "Follow on floor"}</button>}
    <h4>{visit ? "This visit" : "Right now"}</h4>
    <Details rows={details.now} />
    {!!details.run?.length && <><h4>{visit ? "Stops so far" : "Over the whole run"}</h4><Details rows={details.run} /></>}
    {details.tip && <div className="scene3d-tip"><h4>What you could do</h4><p>{details.tip}</p></div>}
  </aside>;
}
