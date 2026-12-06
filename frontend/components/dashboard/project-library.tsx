"use client";

import { Menu } from "@base-ui/react/menu";
import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon, DotsThreeIcon, FolderSimpleIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useAuth } from "@/components/auth-provider";
import { ProjectStarters } from "@/components/project-starters";
import { defaultFilters, filterProjects, projectTypes, statusLabels, type LibraryFilters } from "@/lib/project-library";
import { projectsApi, type ProjectSummary } from "@/services/projects";

export function ProjectLibrary({ selected, disabled, onOpen }: {
  selected?: string;
  disabled?: boolean;
  onOpen: (projectId: string) => void;
}) {
  const { user } = useAuth();
  const filterKey = `astra:library:${user?.id}`;
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [filters, setFilters] = useState<LibraryFilters>(() => {
    try { return { ...defaultFilters, ...JSON.parse(sessionStorage.getItem(filterKey) || "null") }; }
    catch { return defaultFilters; }
  });
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [action, setAction] = useState<{ project: ProjectSummary; kind: "rename" | "delete" } | null>(null);
  const [name, setName] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  useEffect(() => {
    if (disabled) return;
    let cancelled = false;
    projectsApi.list().then(items => { if (!cancelled) { setProjects(items); setError(""); } })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load projects."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [retry, selected, disabled]);
  useEffect(() => { if (action) dialog.current?.showModal(); }, [action]);

  function changeFilters(next: LibraryFilters) {
    setFilters(next);
    try { sessionStorage.setItem(filterKey, JSON.stringify(next)); } catch { /* Browser storage is optional. */ }
  }

  function closeAction() {
    if (submitting.current) return;
    dialog.current?.close();
    const id = action?.project.id;
    setAction(null);
    requestAnimationFrame(() => {
      const trigger = id ? document.getElementById(`project-actions-${id}`) : null;
      (trigger ?? searchInput.current)?.focus();
    });
  }

  async function applyAction() {
    if (!action || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setActionError("");
    try {
      if (action.kind === "rename") {
        const updated = await projectsApi.rename(action.project.id, name.trim());
        setProjects(items => items.map(item => item.id === updated.id ? updated : item));
      } else {
        await projectsApi.remove(action.project.id);
        setProjects(items => items.filter(item => item.id !== action.project.id));
      }
      submitting.current = false;
      closeAction();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not update project.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const visible = filterProjects(projects, filters);
  return <section className="agent-projects" aria-labelledby="agent-projects-title">
    <header className="agent-projects-header">
      <h1 id="agent-projects-title">Projects</h1>
      <ProjectStarters disabled={disabled} onCreate={onOpen} />
    </header>
    <div className="agent-projects-tools">
      <label className="agent-projects-search"><MagnifyingGlassIcon size={16} aria-hidden="true" />
        <input ref={searchInput} type="search" aria-label="Search projects" placeholder="Search projects" value={filters.search}
          onChange={event => changeFilters({ ...filters, search: event.target.value })} />
      </label>
      <select aria-label="Sort projects" value={filters.sort}
        onChange={event => changeFilters({ ...filters, sort: event.target.value as LibraryFilters["sort"] })}>
        <option value="updated">Recently updated</option><option value="created">Recently created</option>
        <option value="name_asc">Name A–Z</option><option value="name_desc">Name Z–A</option><option value="runs">Most runs</option>
      </select>
    </div>
    <details className="agent-projects-filters">
      <summary>Filters</summary>
      <div>
        <label>Status<select value={filters.status} onChange={event => changeFilters({ ...filters, status: event.target.value as LibraryFilters["status"] })}>
          <option value="all">All statuses</option>{Object.entries(statusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Type<select value={filters.type} onChange={event => changeFilters({ ...filters, type: event.target.value as LibraryFilters["type"] })}>
          <option value="all">All types</option>{projectTypes.map(type => <option key={type}>{type}</option>)}
        </select></label>
        <label>Last updated<select value={filters.updated} onChange={event => changeFilters({ ...filters, updated: event.target.value as LibraryFilters["updated"] })}>
          <option value="all">Any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        </select></label>
        <button type="button" onClick={() => changeFilters(defaultFilters)}>Reset filters</button>
      </div>
    </details>
    {error && <div role="alert" className="agent-projects-message">{error} <button type="button" onClick={() => {
      setLoading(true); setError(""); setRetry(value => value + 1);
    }}>Try again</button></div>}
    {loading ? <p className="agent-projects-message" role="status">Loading projects…</p> :
      !error && !visible.length ? <p className="agent-projects-message">{projects.length ? "No matching projects." : "No saved projects yet."}</p> : null}
    <ul className="agent-project-list">
      {visible.map(project => <li key={project.id} data-selected={selected === project.id}>
        <button className="agent-project-open" type="button" disabled={disabled} aria-current={selected === project.id ? "true" : undefined}
          onClick={() => onOpen(project.id)}>
          <FolderSimpleIcon size={18} aria-hidden="true" />
          <span><strong>{project.name}</strong><small>{statusLabels[project.status] ?? "Saved"} · {project.run_count ?? 0} {project.run_count === 1 ? "run" : "runs"}</small></span>
          <ArrowRightIcon size={15} aria-hidden="true" />
        </button>
        <Menu.Root modal={false}>
          <Menu.Trigger id={`project-actions-${project.id}`} className="agent-project-actions"
            aria-label={`Actions for ${project.name}`} disabled={disabled || selected === project.id}>
            <DotsThreeIcon size={21} aria-hidden="true" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner className="agent-chat-menu-positioner" align="end" sideOffset={5} collisionPadding={8}>
              <Menu.Popup className="agent-chat-menu agent-project-menu" finalFocus={false}>
                {(["rename", "delete"] as const).map(kind => <Menu.Item key={kind} onClick={() => {
                  setName(project.name); setActionError(""); setAction({ kind, project });
                }}>{kind === "rename" ? "Rename project" : "Delete project"}</Menu.Item>)}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </li>)}
    </ul>
    <dialog ref={dialog} className="agent-project-dialog" aria-labelledby="agent-project-dialog-title"
      onCancel={event => { event.preventDefault(); closeAction(); }}>
      <form onSubmit={event => { event.preventDefault(); void applyAction(); }}>
        <h2 id="agent-project-dialog-title">{action?.kind === "delete" ? "Delete project?" : "Rename project"}</h2>
        {action?.kind === "delete" ? <p>Delete “{action.project.name}” and its scenarios and runs? This cannot be undone.</p> :
          <label>Project name<input required maxLength={200} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label>}
        {actionError && <p role="alert">{actionError}</p>}
        <footer><button type="button" disabled={busy} onClick={closeAction}>Cancel</button>
          <button type="submit" disabled={busy || (action?.kind === "rename" && !name.trim())}>
            {busy ? "Saving…" : action?.kind === "delete" ? "Delete project" : "Save name"}
          </button>
        </footer>
      </form>
    </dialog>
  </section>;
}
