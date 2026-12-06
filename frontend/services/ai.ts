import { ApiRequestError, json, request, requestStream } from "./api";
import type { SimulationModel } from "@/types/simulation";
export interface GeneratedDraft { model: SimulationModel; assumptions: string[] }
export interface ExplanationFact { id: string; label: string; value: number | string | null; unit: string; run_id: string; path: string }
export interface ExplanationFinding { id: string; text: string; evidence: ExplanationFact[] }
export interface ResultExplanation { run_id: string; baseline_run_id: string | null; model_version: number; findings: ExplanationFinding[]; explanation: string; method: string }
export const resultsAiApi = { explain: (runId: string, baselineRunId?: string) => request<ResultExplanation>("/api/v1/ai/explain-results", json({ run_id: runId, baseline_run_id: baselineRunId ?? null })) };
export const aiApi = { generate: (prompt: string) => request<GeneratedDraft>("/api/v1/ai/generate-model", json({ prompt })) };

export interface ChatSource { id: string; title: string; url: string }
export type ChatMode = "auto" | "build" | "search" | "answer";
export interface ChatMessage { role: "user" | "assistant"; text: string }
export type ChatEvent =
  | { type: "building" | "searching" | "done" }
  | { type: "text" | "out_of_scope"; text: string }
  | { type: "draft"; draft: GeneratedDraft }
  | { type: "sources"; sources: ChatSource[] }
  | { type: "error"; message: string; retry_without_search?: boolean };

export class ChatReplyError extends ApiRequestError {
  constructor(message: string, public readonly retryWithoutSearch: boolean) {
    super(message);
  }
}

export async function streamChat(
  guest: boolean,
  messages: ChatMessage[],
  mode: ChatMode,
  model: SimulationModel | undefined,
  signal: AbortSignal,
  onEvent: (event: ChatEvent) => void,
) {
  let finished = false;
  await requestStream(guest ? "/api/v1/ai/chat/guest" : "/api/v1/ai/chat", {
    ...json({ messages, mode, model }),
    signal,
  }, (line) => {
    let event: ChatEvent;
    try { event = JSON.parse(line) as ChatEvent; }
    catch { throw new ApiRequestError("Astra returned an unreadable reply."); }
    if (event.type === "error") throw new ChatReplyError(event.message, event.retry_without_search === true);
    if (event.type === "done") finished = true;
    onEvent(event);
  });
  if (!finished) throw new ApiRequestError("The reply was interrupted. Try again.");
}
