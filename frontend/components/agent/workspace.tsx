"use client";

import Image from "next/image";
import Link from "next/link";
import { ProjectLibrary } from "@/components/dashboard/project-library";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type Ref } from "react";
import {
  ArrowRightIcon, ArrowUpIcon, CaretLeftIcon, CaretRightIcon, ChatCircleTextIcon,
  FlowArrowIcon, FolderSimpleIcon, GlobeIcon, MagnifyingGlassIcon, PlusIcon,
  SidebarSimpleIcon, StopIcon, XIcon,
} from "@phosphor-icons/react";
import { useAuth } from "@/components/auth-provider";
import { ModelPicker, type PickerModel } from "@/components/ui/model-picker";
import ProximitySidebar from "@/components/ui/proximity-sidebar";
import { StreamingResponse } from "@/components/ui/streaming-response";
import { WebSearch } from "@/components/ui/web-search";
import { layoutGeneratedModel } from "@/lib/model-layout";
import { ChatReplyError, streamChat, type ChatMode } from "@/services/ai";
import type { AuthUser } from "@/services/auth";
import type { SimulationModel } from "@/types/simulation";
import { accountHistoryKey, conversationTitle, guestHistoryKey, readHistory, type Conversation, type Turn } from "./conversations";
import { ConversationHistory, FadingTitle } from "./conversation-history";
import { readSidebarWidth, SidebarResize } from "./sidebar-resize";
import { Mascot, type MascotState } from "./mascot";
import { ModelPreview, previewWidths } from "./model-preview";
import { ProfileAvatar } from "./profile-photo";
import { useSendOnEnter } from "./chat-preferences";

const models: PickerModel[] = [{ id: "gemini", name: "Gemini", icon: <Image src="/google-gemini-icon.svg" width={16} height={16} alt="" /> }];
const suggestions = [
  { icon: FlowArrowIcon, label: "Model an ER", description: "Build a patient flow", prompt: "Build a simulation of an emergency department with triage, a waiting queue, and two doctors.", mode: "build" },
  { icon: ChatCircleTextIcon, label: "Explore bottlenecks", description: "Find what slows a process", prompt: "How can I tell which step is a bottleneck in an operational process?", mode: "auto" },
  { icon: GlobeIcon, label: "Research a process", description: "Find examples and sources", prompt: "Find sources on modeling warehouse picking and packing with discrete-event simulation.", mode: "search" },
] as const;
const MAX_PROMPT = 6000;

function chatFromLocation(chats: Conversation[]) {
  if (typeof window === "undefined") return;
  const id = new URLSearchParams(window.location.search).get("chat");
  return chats.find((chat) => chat.id === id)?.id;
}

type ProjectsLocation = { projectId?: string };

function readProjectsLocation(): ProjectsLocation | null {
  if (typeof window === "undefined") return null;
  const query = new URLSearchParams(window.location.search);
  const projectId = query.get("project") || undefined;
  return query.get("view") === "projects" || projectId ? { projectId } : null;
}

function writeWorkspaceLocation(id?: string, projects?: ProjectsLocation, replace = false) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("chat", id);
  else url.searchParams.delete("chat");
  if (projects) url.searchParams.set("view", "projects");
  else url.searchParams.delete("view");
  if (projects?.projectId) url.searchParams.set("project", projects.projectId);
  else url.searchParams.delete("project");
  url.hash = "";
  if (url.href === window.location.href) return;
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
}

function NavigationControls({ open, buttonRef, onToggle, onBack, onForward, busy }: {
  open: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onToggle: () => void;
  onBack: () => void;
  onForward: () => void;
  busy: boolean;
}) {
  const toggleLabel = open ? "Hide sidebar" : "Show sidebar";
  return (
    <div className="agent-navigation-controls" role="group" aria-label="Navigation">
      <button ref={buttonRef} className="agent-icon-button" type="button" aria-label={toggleLabel} title={toggleLabel}
        aria-controls="agent-sidebar" aria-expanded={open} onClick={onToggle}><SidebarSimpleIcon size={18} /></button>
      <button className="agent-icon-button" type="button" aria-label="Go back" title="Go back" onClick={onBack} disabled={busy}>
        <CaretLeftIcon size={17} />
      </button>
      <button className="agent-icon-button" type="button" aria-label="Go forward" title="Go forward" onClick={onForward} disabled={busy}>
        <CaretRightIcon size={17} />
      </button>
    </div>
  );
}

export function AgentWorkspace() {
  const { user, loading } = useAuth();
  if (loading) return <main className="agent-session-status" aria-busy="true"><span>Astra</span></main>;
  return <Workspace key={user?.id ?? "guest"} user={user} />;
}

function Workspace({ user }: { user: AuthUser | null }) {
  const router = useRouter();
  const identity = user?.id ?? "guest";
  const sendOnEnter = useSendOnEnter(identity);
  const historyKey = user ? accountHistoryKey(user.id) : guestHistoryKey;
  const previewWidthKey = `astra:simulator-width:v1:${identity}`;
  const sidebarWidthKey = `astra:sidebar-width:v1:${identity}`;
  const onboardingKey = `astra:termi:v1:${identity}`;
  const [chats, setChats] = useState(() => readHistory(historyKey));
  const history = useRef(chats);
  const [selected, setSelected] = useState(() => chatFromLocation(chats) ?? (!user ? chats[0]?.id : undefined));
  const [projects, setProjects] = useState(() => user ? readProjectsLocation() : null);
  const accountDialog = useRef<HTMLDialogElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const [accountReason, setAccountReason] = useState<"continue" | "projects" | "model">("continue");
  const [projectDrafts, setProjectDrafts] = useState(() => new Map<string, SimulationModel>());
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [macShortcuts] = useState(() => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<ChatMode>("auto");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(() => readSidebarWidth(sidebarWidthKey));
  const [preview, setPreview] = useState<{ id?: string } | null>(null);
  const [previewFull, setPreviewFull] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(() => readSidebarWidth(previewWidthKey, previewWidths));
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<{ chatId: string; turnId: string; phase: "thinking" | "searching" | "building" } | null>(null);
  const [feedback, setFeedback] = useState<{ turnId?: string; state: MascotState }>({ state: "idle" });
  const [storageError, setStorageError] = useState(false);
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const navButton = useRef<HTMLButtonElement>(null);
  const closeNavButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const reopenSimulator = useRef<HTMLButtonElement>(null);
  const followTail = useRef(true);

  const chat = chats.find((item) => item.id === selected);
  const turns = chat?.turns;
  const latestDraft = turns?.findLast((turn) => turn.draft);
  const draftTurn = preview?.id ? turns?.find((turn) => turn.id === preview.id) : latestDraft;
  const active = pending?.chatId === selected ? pending : null;
  const building = active?.phase === "building" && !!preview && !preview.id;
  const empty = !turns?.length;
  const guestFinished = !user && chats.some((item) => item.turns.some((turn) => turn.status === "done"));
  const guestChatId = !user ? chats[0]?.id : undefined;
  const returnQuery = new URLSearchParams();
  if (guestChatId) returnQuery.set("chat", guestChatId);
  const requestedProjects = !user ? readProjectsLocation() : null;
  if (requestedProjects) {
    returnQuery.set("view", "projects");
    if (requestedProjects.projectId) returnQuery.set("project", requestedProjects.projectId);
  }
  function authLink(path: "/login" | "/register", openProjectLibrary = false) {
    const query = new URLSearchParams(returnQuery);
    if (openProjectLibrary) query.set("view", "projects");
    const returnPath = query.size ? `/?${query}` : "/";
    return `${path}?next=${encodeURIComponent(returnPath)}`;
  }

  function promptForAccount(reason: typeof accountReason = "continue") {
    setAccountReason(reason);
    if (!accountDialog.current?.open) accountDialog.current?.showModal();
  }

  const resetChatView = useCallback((id?: string) => {
    savingRef.current = false;
    setSaving(false);
    setSelected(id);
    setPreview(null);
    setPreviewFull(false);
    setInput("");
    setMode("auto");
    followTail.current = true;
  }, []);

  useEffect(() => {
    function syncChat() {
      const location = user ? readProjectsLocation() : null;
      setProjects(location);
      setPreviewFull(false);
      const id = chatFromLocation(history.current) ?? (!user ? history.current[0]?.id : undefined);
      if (id === selected) return;
      request.current?.abort();
      resetChatView(id);
      setSidebarOpen(false);
      setSearchOpen(false);
      setSearch("");
    }
    window.addEventListener("popstate", syncChat);
    return () => window.removeEventListener("popstate", syncChat);
  }, [selected, resetChatView, user]);

  const animateMascot = useCallback((state: MascotState, duration: number, turnId?: string) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ state, turnId });
    feedbackTimer.current = setTimeout(() => setFeedback({ state: "idle" }), duration);
  }, []);

  useEffect(() => {
    let firstLaunch = false;
    try { firstLaunch = !localStorage.getItem(onboardingKey); } catch { /* Session can run without browser storage. */ }
    const start = window.requestAnimationFrame(() => {
      if (!firstLaunch) return;
      try { localStorage.setItem(onboardingKey, "1"); } catch { /* Session can run without browser storage. */ }
      animateMascot("jump", 1390);
    });
    return () => {
      window.cancelAnimationFrame(start);
      request.current?.abort();
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    };
  }, [animateMascot, onboardingKey]);

  useEffect(() => {
    if (!empty || active || feedback.state !== "idle") return;
    let idleTimer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => animateMascot("look", 2600), 8000);
    };
    reset();
    window.addEventListener("pointermove", reset, { passive: true });
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(idleTimer);
      window.removeEventListener("pointermove", reset);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [empty, active, feedback.state, animateMascot]);

  useEffect(() => {
    const thread = threadRef.current;
    if (!thread || !followTail.current) return;
    const content = thread.firstElementChild;
    if (!content) return;
    const follow = () => { if (followTail.current) thread.scrollTop = thread.scrollHeight; };
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    follow();
    return () => observer.disconnect();
  }, [selected, empty, preview]);

  const sections = useMemo(() => (turns ?? [])
    .filter((turn) => turn.role === "user")
    .slice(-8)
    .map((turn) => ({ id: `turn-${turn.id}`, label: conversationTitle(turn.text), kind: "body" as const })), [turns]);

  function updateHistory(update: (current: Conversation[]) => Conversation[], persist = false) {
    const next = update(history.current);
    history.current = next;
    setChats(next);
    if (persist) {
      try {
        (user ? localStorage : sessionStorage).setItem(historyKey, JSON.stringify(next));
        setStorageError(false);
      } catch { setStorageError(true); }
    }
  }

  function updateTurn(chatId: string, turnId: string, update: (turn: Turn) => Turn, persist = false) {
    updateHistory((items) => items.map((item) => item.id !== chatId ? item : {
      ...item, turns: item.turns.map((turn) => turn.id === turnId ? update(turn) : turn),
    }), persist);
  }

  function selectChat(id?: string, keepSidebarOpen = false) {
    if (request.current || savingRef.current) return;
    if (!user && !id && history.current.length) {
      if (guestFinished) promptForAccount();
      else selectChat(history.current[0].id);
      return;
    }
    writeWorkspaceLocation(id, undefined, keepSidebarOpen);
    setProjects(null);
    resetChatView(id);
    if (id && history.current.some((item) => item.id === id && item.unread)) {
      changeChat(id, { unread: false });
    }
    if (!keepSidebarOpen) {
      setSidebarOpen(false);
      setSearchOpen(false);
      setSearch("");
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  function toggleSearch(open: boolean) {
    setSearchOpen(open);
    if (!open) setSearch("");
    window.requestAnimationFrame(() => (open ? searchInput : searchButton).current?.focus());
  }

  const handleShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest(".agent-simulator")) return;
    const primary = macShortcuts ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!primary || event.altKey || event.shiftKey || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    const key = event.key.toLowerCase();
    if (key !== "n" && (key !== "k" || !user)) return;
    if (document.querySelector('dialog[open], :is([role="dialog"], [role="alertdialog"])[aria-modal="true"]')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (key === "n") {
      selectChat();
    } else if (user) {
      if (window.matchMedia("(max-width: 1000px)").matches) setSidebarOpen(true);
      else setSidebarHidden(false);
      toggleSearch(true);
    }
  });

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) { handleShortcut(event); }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function changeChat(id: string, changes: Partial<Pick<Conversation, "archived" | "pinned" | "title" | "unread">>) {
    if (request.current || savingRef.current) return;
    updateHistory((items) => items.map((item) => item.id === id ? { ...item, ...changes } : item), true);
  }

  function duplicateChat(source: Conversation) {
    if (!user || request.current || savingRef.current) return;
    const copy: Conversation = {
      id: crypto.randomUUID(),
      title: `${source.title.slice(0, 193)} (copy)`,
      turns: source.turns.map((turn) => ({
        ...turn, id: crypto.randomUUID(), projectId: undefined, draftDirty: !!turn.draft,
      })),
    };
    updateHistory((items) => [copy, ...items], true);
    selectChat(copy.id);
  }

  function deleteChat(id: string) {
    if (request.current || savingRef.current) return;
    updateHistory((items) => items.filter((item) => item.id !== id), true);
    if (id === selected) selectChat(undefined, true);
  }

  function toggleSidebar(open: boolean) {
    if (window.matchMedia("(max-width: 1000px)").matches) setSidebarOpen(open);
    else setSidebarHidden(!open);
    window.requestAnimationFrame(() => (open ? closeNavButton : navButton).current?.focus());
  }

  async function submit(prompt: string, kind: ChatMode, retry?: Turn) {
    const text = prompt.trim();
    if (!text || text.length > MAX_PROMPT || request.current || savingRef.current) return;

    if (guestFinished) { promptForAccount(); return; }

    const chatId = chat?.id ?? crypto.randomUUID();
    const turnId = retry?.id ?? crypto.randomUUID();
    const userTurn: Turn = { id: crypto.randomUUID(), role: "user", text, mode: kind };
    const assistantTurn: Turn = { id: turnId, role: "assistant", text: "", status: "pending" };
    const existing = chat?.turns ?? [];
    // Reuse the user turn ID so retrying with another mode never duplicates the message.
    const previousUserTurn = retry ? existing.at(-2) : undefined;
    const preceding = previousUserTurn
      ? [...existing.slice(0, -2), { ...previousUserTurn, mode: kind }]
      : [...existing, userTurn];
    const controller = new AbortController();
    request.current = controller;
    const priorModel = preceding.findLast((turn) => turn.draft)?.draft?.model;
    updateHistory((items) => [{
      ...items.find((item) => item.id === chatId),
      id: chatId, title: chat?.title ?? conversationTitle(text), unread: false, turns: [...preceding, assistantTurn],
    }, ...items.filter((item) => item.id !== chatId)], true);
    followTail.current = true;
    writeWorkspaceLocation(chatId);
    setProjects(null);
    setSelected(chatId);
    setPending({ chatId, turnId, phase: "thinking" });
    if (retry?.draft) setPreview(null);
    setInput("");
    setMode("auto");

    const messages = preceding.filter((turn) => turn.text.trim() && turn.status !== "error").slice(user ? -24 : -1);
    let outOfScope = false;
    try {
      await streamChat(!user, messages.map(({ role, text }) => ({ role, text: text.slice(0, 24_000) })), kind, user ? priorModel : undefined, controller.signal, (event) => {
        if (controller.signal.aborted) return;
        switch (event.type) {
          case "building":
            setPending({ chatId, turnId, phase: "building" });
            if (user) setPreview({});
            break;
          case "searching":
            setPending({ chatId, turnId, phase: "searching" });
            updateTurn(chatId, turnId, (turn) => ({ ...turn, searched: true }));
            break;
          case "out_of_scope":
            outOfScope = true;
            updateTurn(chatId, turnId, (turn) => ({ ...turn, text: event.text }));
            break;
          case "text":
            updateTurn(chatId, turnId, (turn) => ({ ...turn, text: turn.text + event.text }));
            break;
          case "draft":
            updateTurn(chatId, turnId, (turn) => ({
              ...turn, draft: { ...event.draft, model: layoutGeneratedModel(event.draft.model) },
            }), true);
            setPending({ chatId, turnId, phase: "thinking" });
            setPreview((current) => current && !current.id ? { id: turnId } : current);
            break;
          case "sources":
            updateTurn(chatId, turnId, (turn) => ({ ...turn, sources: event.sources }));
            break;
        }
      });
      controller.signal.throwIfAborted();
      updateTurn(chatId, turnId, (turn) => ({ ...turn, status: outOfScope ? "out_of_scope" : "done" }), true);
      if (!outOfScope) {
        animateMascot("party", 2500, turnId);
        if (!user) promptForAccount();
      }
    } catch (error) {
      const stopped = controller.signal.aborted;
      setPreview((current) => current?.id ? current : null);
      updateTurn(chatId, turnId, (turn) => ({
        ...turn,
        status: stopped ? "stopped" : "error",
        error: stopped ? undefined : error instanceof Error ? error.message : "The request could not be completed.",
        retryWithoutSearch: !stopped && error instanceof ChatReplyError && error.retryWithoutSearch,
      }), true);
      if (!stopped) animateMascot("error", 2000, turnId);
    } finally {
      request.current = null;
      setPending(null);
    }
  }

  function retryTurn(turn: Turn, modeOverride?: ChatMode) {
    const previous = turns?.at(-2);
    if (turn.id === turns?.at(-1)?.id && previous?.role === "user") {
      void submit(previous.text, modeOverride ?? previous.mode ?? "auto", turn);
    }
  }

  function saveDraftSnapshot(id: string, model: SimulationModel, dirty: boolean, projectId?: string) {
    if (!selected) return;
    updateTurn(selected, id, (turn) => turn.draft ? {
      ...turn, draft: { ...turn.draft, model }, draftDirty: dirty,
      projectId: projectId ?? turn.projectId,
    } : turn, true);
  }

  function openProjects(projectId?: string, replace = false) {
    if (request.current || savingRef.current) return;
    if (!user) { promptForAccount("projects"); return; }
    const location = { projectId };
    writeWorkspaceLocation(selected, location, replace);
    setProjects(location);
    setPreviewFull(false);
    setSidebarOpen(false);
  }

  function saveProjectDraft(id: string, model: SimulationModel, dirty: boolean) {
    setProjectDrafts(current => {
      if (!dirty && !current.has(id)) return current;
      const next = new Map(current);
      if (dirty) next.set(id, model);
      else next.delete(id);
      return next;
    });
  }

  const projectId = projects?.projectId;
  const previewOpen = projects ? !!projectId : !!preview;
  const projectPreview = projectId ? { id: projectId, draft: projectDrafts.get(projectId), dirty: projectDrafts.has(projectId) } : undefined;
  function closePreview() {
    if (projectId) { openProjects(undefined, true); return; }
    setPreview(null);
    setPreviewFull(false);
    window.requestAnimationFrame(() => (reopenSimulator.current ?? inputRef.current)?.focus());
  }

  function openSettings() {
    if (request.current || savingRef.current) return;
    const { pathname, search } = window.location;
    router.push(`/settings?${new URLSearchParams({ next: pathname + search })}`);
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(input, mode);
  }

  function handleComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing &&
        (sendOnEnter || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit(input, mode);
    }
  }

  const shortcutPrefix = macShortcuts ? "⌘" : "Ctrl+";
  const shortcutModifier = macShortcuts ? "Meta" : "Control";
  const composer = (
    <form className="agent-composer" onSubmit={send} aria-label="Chat composer">
      <textarea
        ref={inputRef}
        aria-label="Message"
        placeholder="Describe a process or ask a question…"
        rows={2}
        value={input}
        maxLength={MAX_PROMPT}
        onChange={(event) => setInput(event.target.value)}
        onKeyDown={handleComposerKey}
      />
      <div className="agent-composer-tools">
        <div className="agent-composer-modes">
          <button type="button" title="Build a simulation model" aria-pressed={mode === "build"} onClick={() => setMode(mode === "build" ? "auto" : "build")}>
            <FlowArrowIcon size={16} /> <span>Build</span>
          </button>
          <button type="button" title="Search the web" aria-pressed={mode === "search"} onClick={() => setMode(mode === "search" ? "auto" : "search")}>
            <GlobeIcon size={16} /> <span>Web search</span>
          </button>
        </div>
        <div className="agent-composer-actions">
          <ModelPicker className="agent-model-picker" models={models} searchable={false} />
          <button className={active ? "agent-stop" : "agent-send"} type={active ? "button" : "submit"}
            aria-label={active ? "Stop response" : "Send message"}
            disabled={!active && (!input.trim() || saving)}
            onClick={active ? () => request.current?.abort() : undefined}>
            {active ? <StopIcon size={15} weight="fill" /> : <ArrowUpIcon size={18} weight="bold" />}
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="agent-shell tw-scope" data-sidebar-open={sidebarOpen} data-sidebar-hidden={sidebarHidden} data-guest={!user}
      data-preview-open={previewOpen} data-preview-full={previewOpen && previewFull} style={{
        "--agent-sidebar-width": `${sidebarWidth}px`, "--agent-preview-width": `${previewWidth}px`,
      } as CSSProperties}>
      <aside id="agent-sidebar" className="agent-sidebar" aria-label="Conversation sidebar">
        <div className="agent-sidebar-top">
          <span className="agent-wordmark"><Image src="/astra-logo.svg" width={22} height={22} alt="" />Astra</span>
          <NavigationControls open buttonRef={closeNavButton} onToggle={() => toggleSidebar(false)}
            onBack={() => router.back()} onForward={() => router.forward()} busy={!!pending || saving} />
        </div>
        <nav aria-label="Workspace" className="agent-nav">
          <button type="button" onClick={() => selectChat()} disabled={!!pending || saving}
            aria-keyshortcuts={`${shortcutModifier}+N`} title={`New conversation (${shortcutPrefix}N)`}>
            <PlusIcon size={18} /> New chat <kbd aria-hidden="true">{shortcutPrefix}N</kbd>
          </button>
          {user && <button ref={searchButton} type="button" aria-expanded={searchOpen} aria-controls="agent-chat-search"
            aria-keyshortcuts={`${shortcutModifier}+K`} title={`Search conversations (${shortcutPrefix}K)`}
            onClick={() => toggleSearch(!searchOpen)}>
            <MagnifyingGlassIcon size={17} /> Search <kbd aria-hidden="true">{shortcutPrefix}K</kbd>
          </button>}
          <button type="button" aria-current={projects ? "page" : undefined} disabled={!!pending || saving} onClick={() => openProjects()}><FolderSimpleIcon size={17} /> Projects</button>
        </nav>
        <div id="agent-chat-search" className="agent-chat-search" hidden={!searchOpen}>
          <input ref={searchInput} type="search" aria-label="Search conversations" placeholder="Search conversations…"
            value={search} onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") toggleSearch(false); }} />
        </div>
        <ConversationHistory chats={chats} selected={selected} disabled={!!pending || saving} query={search} guest={!user}
          onSelect={selectChat} onChange={changeChat} onDelete={deleteChat} onDuplicate={duplicateChat} />
        {(user || storageError) && <div className="agent-account">
          {storageError && <p role="alert">Browser storage is full or unavailable. New chats may be lost after you leave.</p>}
          {user && <button type="button" className="agent-profile-button" title="Open settings"
            aria-label={`Open settings for ${user.display_name || user.email}`} disabled={!!pending || saving} onClick={openSettings}>
            <ProfileAvatar userId={user.id} name={user.display_name || user.email} />
            <span className="agent-account-name">{user.display_name || user.email}</span>
          </button>}
        </div>}
        <SidebarResize width={sidebarWidth} onResize={setSidebarWidth} onCommit={(width) => {
          try { localStorage.setItem(sidebarWidthKey, String(width)); } catch { /* Width is optional. */ }
        }} />
      </aside>

      <main className="agent-main" data-welcome={empty && !projects}>
        <header className="agent-topbar">
          <div>
            <div className="agent-open-nav">
              <NavigationControls open={false} buttonRef={navButton} onToggle={() => toggleSidebar(true)}
                onBack={() => router.back()} onForward={() => router.forward()} busy={!!pending || saving} />
            </div>
            {!projects && chat && <FadingTitle title={chat.title} />}
            {!chat && !projects && <span className="agent-compact-wordmark"><Image src="/astra-logo.svg" width={22} height={22} alt="" />Astra</span>}
          </div>
          {!user && <div className="agent-auth-actions">
            <Link className="agent-auth-secondary" href={authLink("/login")}>Sign in</Link>
            <Link className="agent-auth-primary" href={authLink("/register")}>Sign up</Link>
          </div>}
          {user && !projects && !preview && (latestDraft || active?.phase === "building") && (
            <button ref={reopenSimulator} className="agent-preview-toggle" onClick={() => setPreview(active?.phase === "building" ? {} : { id: latestDraft?.id })}>
              <FlowArrowIcon size={16} /> <span>Simulation model</span>
            </button>
          )}
        </header>

        <div ref={workspaceRef} className="agent-workspace">
          <div className="agent-chat">
            {projects ? <ProjectLibrary selected={projectId} disabled={saving} onOpen={openProjects} /> : empty ? (
              <div className="agent-empty">
                <div className="agent-hero">
                  <Mascot state={feedback.state} size="var(--hero-mascot-size)" />
                  <h1>What are we modeling?</h1>
                  {composer}
                  <div className="agent-suggestions" aria-label="Suggested prompts">
                    {suggestions.map(({ icon: Icon, label, description, prompt, mode }) => (
                      <button key={label} aria-label={label} aria-describedby={`suggestion-${mode}`} onClick={() => {
                        setInput(prompt);
                        setMode(mode);
                        inputRef.current?.focus();
                      }}>
                        <span className="agent-suggestion-icon"><Icon size={17} /></span>
                        <span className="agent-suggestion-label"><strong>{label}</strong><small id={`suggestion-${mode}`}>{description}</small></span>
                        <ArrowRightIcon size={15} className="agent-suggestion-arrow" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div ref={threadRef} className="agent-thread" aria-label="Chat messages" onScroll={(event) => {
                  const element = event.currentTarget;
                  followTail.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
                }}>
                  <div className="agent-thread-inner">
                    {turns?.map((turn) => turn.role === "user" ? (
                      <div key={turn.id} id={`turn-${turn.id}`} className="agent-user-turn"><p>{turn.text}</p></div>
                    ) : (
                      <article key={turn.id} className="agent-assistant-turn" aria-label="Assistant reply">
                        <Mascot
                          size={48}
                          state={active?.turnId === turn.id ? "think" : feedback.turnId === turn.id ? feedback.state : "idle"}
                          interactive={false}
                        />
                        <div className="agent-reply">
                          {turn.searched && (turn.sources?.length || turn.status === "pending") ? (
                            <WebSearch
                              status={turn.status === "pending" && !turn.sources ? "searching" : "done"}
                              sources={turn.sources ?? []}
                              defaultOpen={false}
                            />
                          ) : null}
                          {!turn.text && turn.status === "pending" && !turn.searched && (
                            <p className="agent-turn-status" role="status">{active?.phase === "building" ? "Building the simulation model…" : "Thinking…"}</p>
                          )}
                          {turn.text && <StreamingResponse text={turn.text} speed={24} status={turn.status === "pending" ? "streaming" : "done"} actions={turn.status === "done"} />}
                          {turn.searched && turn.status === "done" && !turn.sources?.length && <p className="agent-turn-status">Gemini returned no web sources.</p>}
                          {turn.draft && <button className="agent-draft-action" title={turn.draft.model.name} disabled={saving} onClick={() => user ? setPreview({ id: turn.id }) : promptForAccount("model")}>
                            <FlowArrowIcon size={16} aria-hidden="true" /> <span className="agent-draft-action-title">{turn.draft.model.name}</span> <ArrowRightIcon size={15} aria-hidden="true" />
                          </button>}
                          {(turn.error || turn.status === "stopped") && (
                            <div className="agent-turn-issue">
                              <p role={turn.error ? "alert" : "status"}>{turn.error ?? "Response stopped."}</p>
                              {turn.id === turns.at(-1)?.id && (
                                <div className="agent-turn-retry">
                                  {(turn.retryWithoutSearch ?? turn.searched) && <button onClick={() => retryTurn(turn, "answer")} disabled={!!active || saving}>Try without web search</button>}
                                  <button onClick={() => retryTurn(turn)} disabled={!!active || saving}>Try again</button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
                {sections.length > 1 && <ProximitySidebar sections={sections} side="right" ariaLabel="Jump to an earlier message" className="agent-thread-index" />}
                <div className="agent-compose-dock">{guestFinished ? (
                  <div className="agent-guest-continuation">
                    <span>Your guest reply is ready.</span>
                    <button ref={continueButton} type="button" className="agent-auth-primary" onClick={() => promptForAccount()}>
                      Continue chatting <ArrowRightIcon size={16} />
                    </button>
                  </div>
                ) : composer}</div>
              </>
            )}
          </div>
          {previewOpen && (
            <ModelPreview draftTurn={projects ? undefined : draftTurn} project={projectPreview} building={!projects && building} busy={saving} full={previewFull} width={previewWidth}
              boundary={workspaceRef} onExpand={() => setPreviewFull((full) => !full)} onClose={closePreview}
              onResize={setPreviewWidth} onResizeEnd={(width) => {
                try { localStorage.setItem(previewWidthKey, String(width)); } catch { /* Width is optional. */ }
              }}
              onDraftChange={projects ? saveProjectDraft : saveDraftSnapshot}
              onSaved={(id, savedId, model) => projects ? saveProjectDraft(id, model, false) : saveDraftSnapshot(id, model, false, savedId)}
              onBusyChange={(busy) => { savingRef.current = busy; setSaving(busy); }} />
          )}
        </div>
      </main>
      {!user && <dialog ref={accountDialog} className="agent-chat-dialog agent-auth-dialog"
        aria-labelledby="agent-auth-heading" aria-describedby="agent-auth-description"
        onClose={() => { if (document.activeElement === document.body) continueButton.current?.focus(); }}>
        <button type="button" className="agent-icon-button agent-auth-close" aria-label="Close sign-in prompt"
          onClick={() => accountDialog.current?.close()}><XIcon size={18} /></button>
        <Image src="/astra-logo.svg" width={36} height={36} alt="" />
        <h2 id="agent-auth-heading">{accountReason === "projects" ? "Open your projects" : accountReason === "model" ? "Open your simulation model" : "Keep going with Astra"}</h2>
        <p id="agent-auth-description">{guestChatId
          ? "Sign in or create an account to keep this conversation and continue in your workspace."
          : "Sign in or create an account to save and open simulation projects."}</p>
        <div className="agent-auth-dialog-actions">
          <Link className="agent-auth-primary" href={authLink("/register", accountReason === "projects")}>Create an account</Link>
          <Link className="agent-auth-secondary" href={authLink("/login", accountReason === "projects")}>Sign in</Link>
        </div>
      </dialog>}
    </div>
  );
}
