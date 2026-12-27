// Chat moderation (M5): a fast word filter first, then the AI moderator (Gemini); if the AI is unavailable the filter decides.
import { moderateAi } from "./ai";

const BLOCKED = [/\bf+u+c+k+/i, /\bs+h+i+t+\b/i, /\bb+i+t+c+h+/i, /\bc+u+n+t+/i, /\bidiot\b/i, /\bmoron\b/i, /\bkill (you|yourself)\b/i, /\b(go|should) die\b/i, /\bkys\b/i, /\bretard/i, /\bpiece of (garbage|trash|shit)\b/i];

export type Verdict = { allowed: true; by: "ai" | "filter" } | { allowed: false; reason: string; by: "ai" | "filter" };

export async function moderate(env: Env, text: string, allowAi = true): Promise<Verdict> {
  if (BLOCKED.some((r) => r.test(text))) return { allowed: false, reason: "Message blocked: please keep the chat friendly", by: "filter" };
  const ai = allowAi ? await moderateAi(env, text) : null;
  if (ai && !ai.allowed) return { allowed: false, reason: `Message blocked: ${ai.reason}`, by: "ai" };
  return { allowed: true, by: ai ? "ai" : "filter" };
}
