"use client";

import { Menu } from "@base-ui/react/menu";
import {
  ArchiveIcon, ArrowCounterClockwiseIcon, CaretRightIcon, ChatCircleTextIcon, CheckCircleIcon, CircleIcon, CopySimpleIcon, DotsThreeIcon, DownloadSimpleIcon, LinkSimpleIcon,
  PencilSimpleIcon, PushPinIcon, PushPinSlashIcon, TrashIcon,
} from "@phosphor-icons/react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Conversation } from "./conversations";

export function FadingTitle({ title }: { title: string }) {
  const frame = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const box = frame.current;
    const text = content.current;
    if (!box || !text) return;
    const measure = () => setOverflows(text.offsetWidth > box.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(text);
    measure();
    return () => observer.disconnect();
  }, []);

  return <span ref={frame} className="agent-fading-title" data-overflows={overflows} title={title}>
    <span ref={content}>{title}</span>
  </span>;
}

type ChatChanges = Partial<Pick<Conversation, "archived" | "pinned" | "title" | "unread">>;
type PendingAction = { chat: Conversation; kind: "rename" | "delete" };

function downloadConversation(chat: Conversation) {
  const body = chat.turns.map((turn) => {
    const draft = turn.draft;
    const parts = [`## ${turn.role === "user" ? "You" : "Astra"}`, turn.text];
    if (draft) {
      parts.push(`**Simulation model:** ${draft.model.name}`);
      if (draft.assumptions?.length) parts.push("**Assumptions**\n" + draft.assumptions.map((item) => `- ${item}`).join("\n"));
    }
    if (turn.sources?.length) parts.push("**Sources**\n" + turn.sources.map(({ title, url }) => `- ${title}: ${url}`).join("\n"));
    return parts.filter(Boolean).join("\n\n");
  });
  const url = URL.createObjectURL(new Blob([`# ${chat.title}\n\n${body.join("\n\n---\n\n")}\n`], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${chat.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim().slice(0, 100) || "Astra chat"}.md`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ConversationHistory({ chats, selected, disabled, query, guest, onSelect, onChange, onDelete, onDuplicate }: {
  chats: Conversation[];
  selected?: string;
  disabled: boolean;
  query: string;
  guest: boolean;
  onSelect: (id: string) => void;
  onChange: (id: string, changes: ChatChanges) => void;
  onDelete: (id: string) => void;
  onDuplicate: (chat: Conversation) => void;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const dialog = useRef<HTMLDialogElement>(null);
  const historyNav = useRef<HTMLElement>(null);
  const focusAfterDialog = useRef<HTMLElement | null>(null);
  const term = query.trim().toLocaleLowerCase();
  const matches = term ? chats.filter((chat) => chat.title.toLocaleLowerCase().includes(term)
    || chat.turns.some((turn) => turn.text.toLocaleLowerCase().includes(term))) : chats;
  const visible = matches.filter((chat) => !chat.archived).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const archived = matches.filter((chat) => chat.archived);

  function openDialog(chat: Conversation, kind: PendingAction["kind"], trigger: HTMLElement | null) {
    focusAfterDialog.current = trigger;
    setName(chat.title);
    setAction({ chat, kind });
  }

  useLayoutEffect(() => {
    if (action && !dialog.current?.open) dialog.current?.showModal();
  }, [action]);

  function restoreFocus() {
    setAction(null);
    const trigger = focusAfterDialog.current;
    (trigger?.isConnected ? trigger : historyNav.current)?.focus();
  }

  async function copyLocalLink(chat: Conversation) {
    const url = new URL("/", window.location.origin);
    url.searchParams.set("chat", chat.id);
    try {
      await navigator.clipboard.writeText(url.href);
      setNotice({ text: "Link copied. Opens in this browser." });
    } catch {
      setNotice({ text: "Couldn’t copy the chat link.", error: true });
    }
  }

  function row(chat: Conversation) {
    return <ConversationRow
      key={chat.id}
      chat={chat}
      guest={guest}
      onCopyLink={() => void copyLocalLink(chat)}
      onDuplicate={() => onDuplicate(chat)}
      onDownload={() => {
        downloadConversation(chat);
        setNotice({ text: "Chat download started." });
      }}
      selected={selected === chat.id}
      disabled={disabled}
      onSelect={() => onSelect(chat.id)}
      onChange={(changes) => {
        onChange(chat.id, changes);
        if (changes.archived !== undefined) {
          setNotice({ text: changes.archived ? "Chat moved to Archived." : "Chat restored." });
          window.requestAnimationFrame(() => historyNav.current?.focus());
        }
      }}
      onAction={(kind, trigger) => openDialog(chat, kind, trigger)}
    />;
  }

  if (guest && !chats.length) return <div className="agent-history" />;

  const hasPinned = visible.some((chat) => chat.pinned);
  const firstUnpinned = visible.findIndex((chat) => !chat.pinned);
  return <>
    <nav ref={historyNav} className="agent-history" aria-label="Conversations" tabIndex={-1}>
      <h2>{term ? "Search results" : hasPinned ? "Pinned" : guest ? "Guest chat" : "Conversations"}</h2>
      {matches.length === 0 && <p>{term ? "No matching conversations." : "Your chats will appear here."}</p>}
      {!term && matches.length > 0 && visible.length === 0 && <p>No active conversations.</p>}
      {visible.map((chat, index) => (
        <Fragment key={chat.id}>
          {!term && hasPinned && index === firstUnpinned && <h2>Conversations</h2>}
          {row(chat)}
        </Fragment>
      ))}
      {archived.length > 0 && (
        <div className="agent-archive">
          {term ? <div className="agent-archive-heading">Archived</div> : <button type="button" className="agent-archive-toggle"
            aria-expanded={showArchived} aria-controls="agent-archived-conversations"
            onClick={() => setShowArchived(!showArchived)}>
            <CaretRightIcon size={14} /> Archived <span className="agent-archive-count">{archived.length}</span>
          </button>}
          <div id="agent-archived-conversations" aria-label="Archived conversations" hidden={!term && !showArchived}>{archived.map(row)}</div>
        </div>
      )}
      <dialog ref={dialog} className="agent-chat-dialog" aria-labelledby="agent-chat-dialog-title" onClose={restoreFocus}>
        {action && <form onSubmit={(event) => {
          event.preventDefault();
          if (disabled || (action.kind === "rename" && !name.trim())) return;
          if (action.kind === "rename") onChange(action.chat.id, { title: name.trim() });
          else onDelete(action.chat.id);
          dialog.current?.close();
        }}>
          <h2 id="agent-chat-dialog-title">{action.kind === "rename" ? "Rename chat" : "Delete chat?"}</h2>
          {action.kind === "rename" ? (
            <label>Chat name<input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label>
          ) : <p>This permanently deletes the conversation from this browser. Saved simulation projects stay in Projects.</p>}
          <div className="agent-chat-dialog-actions">
            <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" data-destructive={action.kind === "delete"} disabled={disabled || (action.kind === "rename" && !name.trim())}>
              {action.kind === "rename" ? "Save name" : "Delete chat"}
            </button>
          </div>
        </form>}
      </dialog>
    </nav>
    <div className="agent-history-notice" role="status">
      {notice && <span data-error={!!notice.error}>{!notice.error && <CheckCircleIcon size={16} />} {notice.text}</span>}
    </div>
  </>;
}

function ConversationRow({ chat, selected, disabled, guest, onSelect, onChange, onAction, onCopyLink, onDownload, onDuplicate }: {
  chat: Conversation;
  selected: boolean;
  disabled: boolean;
  guest: boolean;
  onCopyLink: () => void;
  onDownload: () => void;
  onDuplicate: () => void;
  onSelect: () => void;
  onChange: (changes: ChatChanges) => void;
  onAction: (kind: PendingAction["kind"], trigger: HTMLElement | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const opensDialog = useRef(false);
  const rowLabel = [chat.title, chat.unread && "Unread", chat.pinned && "Pinned"].filter(Boolean).join(", ");

  return (
    <div className="agent-chat-row" data-selected={selected} data-unread={!!chat.unread} data-pinned={!!chat.pinned}>
      <button type="button" className="agent-chat-link" onClick={onSelect} aria-current={selected ? "page" : undefined}
        aria-label={rowLabel} disabled={disabled}>
        {chat.pinned ? <PushPinIcon className="agent-row-icon" size={15} weight="fill" /> : <ChatCircleTextIcon className="agent-row-icon" size={16} />}
        <FadingTitle title={chat.title} />
        {chat.unread && <span className="agent-unread-dot" aria-hidden="true" />}
      </button>
      <Menu.Root modal={false} onOpenChange={(open) => { if (open) opensDialog.current = false; }}>
        <Menu.Trigger ref={trigger} className="agent-chat-more" aria-label={`Actions for ${chat.title}`} disabled={disabled}>
          <DotsThreeIcon size={19} weight="bold" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="agent-chat-menu-positioner" align="end" sideOffset={5} collisionPadding={8}>
            <Menu.Popup className="agent-chat-menu" finalFocus={() => !opensDialog.current}>
              {!guest && <>
                <Menu.Item onClick={() => { opensDialog.current = true; onAction("rename", trigger.current); }}>
                  <PencilSimpleIcon size={16} /> Rename
                </Menu.Item>
                <Menu.Item onClick={() => onChange({ pinned: !chat.pinned })}>
                  {chat.pinned ? <PushPinSlashIcon size={16} /> : <PushPinIcon size={16} />}
                  {chat.pinned ? "Unpin" : "Pin"}
                </Menu.Item>
                <Menu.Item onClick={() => onChange({ unread: !chat.unread })}>
                  <CircleIcon size={16} weight={chat.unread ? "regular" : "fill"} />
                  {chat.unread ? "Mark as read" : "Mark as unread"}
                </Menu.Item>
                <Menu.Item onClick={() => onChange({ archived: !chat.archived })}>
                  {chat.archived ? <ArrowCounterClockwiseIcon size={16} /> : <ArchiveIcon size={16} />}
                  {chat.archived ? "Unarchive" : "Archive"}
                </Menu.Item>
                <Menu.Separator />
                <Menu.Item onClick={onDuplicate}><CopySimpleIcon size={16} /> Duplicate chat</Menu.Item>
                <Menu.Item onClick={onCopyLink}><LinkSimpleIcon size={16} /> Copy local link</Menu.Item>
              </>}
              <Menu.Item onClick={onDownload}><DownloadSimpleIcon size={16} /> Download Markdown</Menu.Item>
              {!guest && <>
                <Menu.Separator />
                <Menu.Item className="agent-menu-delete" onClick={() => { opensDialog.current = true; onAction("delete", trigger.current); }}>
                  <TrashIcon size={16} /> Delete
                </Menu.Item>
              </>}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
