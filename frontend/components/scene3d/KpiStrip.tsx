import { kpis, type LiveFloor, type Tone } from "@/lib/scene3d-copy";
import type { IndustryPack } from "@/lib/scene3d-types";
import { Activity, Clock3, UsersRound, CircleCheck } from "lucide-react";

const icons = [UsersRound, Clock3, CircleCheck, Activity];

export function KpiStrip({ message, live, pack }: { message: { text: string; tone: Tone }; live: LiveFloor; pack: IndustryPack }) {
  return <div className="scene3d-overview">
    <p className="scene3d-headline" data-tone={message.tone}><i aria-hidden="true" />{message.text}</p>
    <dl className="scene3d-kpis">
      {kpis(live, pack).map(({ label, value, note, tone }, i) => {
        const Icon = icons[i];
        return <div className="scene3d-kpi" key={label} data-tone={tone}>
          <dt><Icon size={14} aria-hidden="true" />{label}</dt>
          <dd><strong>{value}</strong><small>{note}</small></dd>
        </div>;
      })}
    </dl>
  </div>;
}
