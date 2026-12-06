import type { ReactNode } from "react";
import { SiteChrome } from "@/components/site-chrome";

import "./simulator/simulator.css";
import "./simulator/builder.css";
import "./simulator/workspace.css";
import "@/components/agent/workspace.css";
import "@/components/agent/model-workspace.css";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <SiteChrome><div className="agent-route">{children}</div></SiteChrome>;
}
