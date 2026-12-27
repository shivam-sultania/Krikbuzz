// AI guardrails: grounded context, rule-based answers that never invent numbers, refusals, fallbacks and moderation.
import { describe, expect, it } from "vitest";
import { askAi, matchContext, summarizeInnings } from "../src/ai";
import { answerQuestion } from "../src/ask";
import { moderate } from "../src/moderation";
import { statsFrom } from "../../shared/stats";
import { replayBalls, stateOf } from "./helpers";

const noKey = { GEMINI_API_KEY: "" } as unknown as Env;

describe("rule-based Ask (the AI's fallback)", () => {
  const balls = replayBalls(1, 60);
  const state = stateOf(balls);
  const { batting } = statsFrom(balls);
  const top = [...batting].sort((a, b) => b.runs - a.runs)[0];

  it("answers the top scorer from the stored balls", () => {
    expect(answerQuestion("who is the top scorer?", balls, state)).toContain(`${top.name}`);
    expect(answerQuestion("who is the top scorer?", balls, state)).toContain(`${top.runs} run`);
  });

  it("refuses what the data can't answer instead of guessing", () => {
    expect(answerQuestion("what is Kohli's favourite food?", balls, state)).toMatch(/can't answer/i);
  });

  it("says so when no ball has been bowled", () => {
    expect(answerQuestion("score?", [], state)).toMatch(/no balls/i);
  });
});

describe("AI context and fallbacks", () => {
  const balls = replayBalls(1, 30);

  it("gives the model only balls bowled so far (no later deliveries, no result)", () => {
    const ctx = matchContext(balls, stateOf(balls));
    const later = replayBalls(1).slice(30).map((b) => b.label);
    expect(ctx).toContain(`Last ball: ${balls.at(-1)!.label}`);
    expect(ctx).not.toContain(`Last ball: ${later.at(-1)}`);
    expect(ctx).not.toMatch(/won by/i);
  });

  it("falls back to rule-based answers without an AI key", async () => {
    const r = await askAi(noKey, "who is the top scorer?", balls, stateOf(balls));
    expect(r.source).toBe("rules");
    expect(r.answer).toMatch(/top scorer/);
  });

  it("builds a 3-highlight innings summary without the AI", async () => {
    const all = replayBalls(1);
    const s = await summarizeInnings(noKey, all, stateOf(all), 1, 1);
    expect(s.source).toBe("rules");
    expect(s.highlights).toHaveLength(3);
    expect(s.score).toBe("155/8 (20.0 ov)");
    expect(s.highlights[0]).toMatch(/\d+ off \d+ balls/);
  });
});

describe("chat moderation word filter (runs before the AI moderator)", () => {
  it("blocks abuse, including stretched spellings", async () => {
    for (const text of ["you idiot", "fuuuck off", "go die", "kys"]) {
      expect((await moderate(noKey, text, false)).allowed, text).toBe(false);
    }
  });

  it("allows cricket talk and criticism of play", async () => {
    for (const text of ["What a shot!", "terrible bowling from Siraj", "🔥🔥"]) {
      expect((await moderate(noKey, text, false)).allowed, text).toBe(true);
    }
  });
});
