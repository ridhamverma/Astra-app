"use client";

import { useState, type ReactNode, type RefObject } from "react";
import { ArrowsInSimpleIcon, ArrowsOutSimpleIcon, XIcon } from "@phosphor-icons/react";
import { ImageGenerationLoader } from "@/components/ui/image-generation-loader";
import { SimulatorWorkspace } from "@/components/simulator/workspace";
import type { SimulationModel } from "@/types/simulation";
import type { Turn } from "./conversations";
import { Mascot } from "./mascot";
import { SidebarResize } from "./sidebar-resize";

export const previewWidths = { min: 380, max: 1050, preferred: 520 };

interface ProjectPreview { id: string; draft?: SimulationModel; dirty?: boolean }

function EmbeddedModel({ initial, actions, onDraftChange, onSaved, onBusyChange }: {
  initial: { projectId?: string; draft?: SimulationModel; dirty?: boolean };
  actions: ReactNode;
  onDraftChange: (model: SimulationModel, dirty: boolean) => void;
  onSaved: (projectId: string, model: SimulationModel) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [snapshot] = useState(() => initial);
  return <div className="agent-simulator">
    <SimulatorWorkspace projectId={snapshot.projectId} embedded={{
      ...snapshot,
      actions,
      onDraftChange,
      onSaved,
      onBusyChange,
    }} />
  </div>;
}

export function ModelPreview({
  draftTurn, project, building, busy, full, width, boundary, onExpand, onClose,
  onResize, onResizeEnd, onDraftChange, onSaved, onBusyChange,
}: {
  draftTurn?: Turn;
  project?: ProjectPreview;
  building: boolean;
  busy: boolean;
  full: boolean;
  width: number;
  boundary: RefObject<HTMLDivElement | null>;
  onExpand: () => void;
  onClose: () => void;
  onResize: (width: number) => void;
  onResizeEnd: (width: number) => void;
  onDraftChange: (id: string, model: SimulationModel, dirty: boolean) => void;
  onSaved: (id: string, projectId: string, model: SimulationModel) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const actions = <div className="agent-preview-actions">
    <button type="button" className="agent-icon-button" aria-label={full ? "Restore split view" : "Expand simulator to full screen"}
      title={full ? "Restore split view" : "Full screen"} aria-pressed={full} onClick={onExpand}>
      {full ? <ArrowsInSimpleIcon size={18} /> : <ArrowsOutSimpleIcon size={18} />}
    </button>
    <button type="button" className="agent-icon-button" aria-label="Close simulator" title="Close simulator" disabled={busy} onClick={onClose}>
      <XIcon size={18} />
    </button>
  </div>;

  return <section className="agent-preview" id="agent-simulator-panel" aria-label="Simulation workspace">
    {!full && <SidebarResize width={width} onResize={onResize} onCommit={onResizeEnd} edge="start" boundary={boundary}
      minimum={previewWidths.min} maximum={previewWidths.max} reserved={260} label="Resize simulator panel" controls="agent-simulator-panel" />}
    {building ? (
      <div className="agent-preview-loading">
        <div className="agent-preview-loading-tools">{actions}</div>
        <ImageGenerationLoader effect="scale-wave" easing="ease-in-out" text="BUILDING" cellSize={3}
          gap={1} bandHeight={48} colors={["var(--text-2)", "var(--surface-raised)"]} />
        <div className="agent-preview-loader-status" role="status">
          <Mascot state="think" size={180} interactive={false} />
          <strong>Building your model</strong>
        </div>
      </div>
    ) : project || draftTurn?.draft ? (
      <EmbeddedModel key={project ? "project:" + project.id : draftTurn!.id}
        initial={project ? { projectId: project.id, draft: project.draft, dirty: project.dirty }
          : { projectId: draftTurn!.projectId, draft: draftTurn!.draft!.model, dirty: draftTurn!.draftDirty }}
        actions={actions} onDraftChange={(model, dirty) => onDraftChange(project?.id ?? draftTurn!.id, model, dirty)}
        onSaved={(projectId, model) => onSaved(project?.id ?? draftTurn!.id, projectId, model)} onBusyChange={onBusyChange} />
    ) : (
      <div className="agent-preview-loading">
        <div className="agent-preview-loading-tools">{actions}</div>
        <div className="agent-preview-loader-status">
          <Mascot state="idle" size={180} />
          <strong>No model available</strong>
        </div>
      </div>
    )}
  </section>;
}
