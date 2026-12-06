import type { ChatMessage, ChatMode, ChatSource, GeneratedDraft } from "@/services/ai";

export interface Turn extends ChatMessage {
  id: string;
  mode?: ChatMode;
  status?: "pending" | "done" | "out_of_scope" | "stopped" | "error";
  error?: string;
  retryWithoutSearch?: boolean;
  searched?: boolean;
  sources?: ChatSource[];
  draft?: GeneratedDraft;
  draftDirty?: boolean;
  projectId?: string;
}

export interface Conversation {
  id: string;
  title: string;
  turns: Turn[];
  archived?: boolean;
  pinned?: boolean;
  unread?: boolean;
}

export const guestHistoryKey = "astra:guest-conversation:v1";
export const accountHistoryKey = (id: string) => `astra:conversations:v1:${id}`;

export function readHistory(key: string): Conversation[] {
  try {
    const saved: unknown = JSON.parse((key === guestHistoryKey ? sessionStorage : localStorage).getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return (saved as Conversation[]).filter((chat) =>
      typeof chat?.id === "string" && typeof chat.title === "string" && Array.isArray(chat.turns)
    ).map((chat) => {
      const firstPrompt = chat.turns.find((turn) => turn.role === "user")?.text;
      const title = firstPrompt ? conversationTitle(firstPrompt) : chat.title;
      const oldTitle = title.length > 52 ? title.slice(0, 51).trimEnd() + "…" : title;
      return {
        ...chat,
        title: chat.title === oldTitle ? title : chat.title,
        turns: chat.turns.map((turn) => turn.status === "pending" ? { ...turn, status: "stopped" } : turn),
      };
    });
  } catch {
    return [];
  }
}

export function conversationTitle(prompt: string) {
  return prompt.trim().replace(/\s+/g, " ");
}

export function adoptGuestConversation(userId: string, chatId: string | null) {
  const guest = readHistory(guestHistoryKey).find((chat) => chat.id === chatId);
  if (!guest) return;
  const key = accountHistoryKey(userId);
  const history = readHistory(key);
  if (!history.some((chat) => chat.id === guest.id)) {
    localStorage.setItem(key, JSON.stringify([guest, ...history]));
  }
  sessionStorage.removeItem(guestHistoryKey);
}
