// Scoring rules: legal balls, overs, run rate, chase maths, prediction buckets and points.
import { describe, expect, it } from "vitest";
import { SIM_GAMES, bucketOf, buildBall, emptyScore, pointsFor, oversText } from "../src/cricket";
import { replayBalls } from "./helpers";

describe("buildBall", () => {
  const base = { matchId: "demo", game: 1, innings: 1, battingTeam: "A", bowlingTeam: "B", before: emptyScore(), target: null };

  it("counts a wide as an extra, not a legal ball", () => {
    const b = buildBall({ ...base, delivery: { o: 0, b: "X", ns: "Y", bw: "Z", rb: 0, re: 1, x: { wides: 1 } } });
    expect(b.legal).toBe(false);
    expect(b.event).toBe("wide");
    expect(b.score).toMatchObject({ runs: 1, legalBalls: 0, overs: "0.0" });
  });

  it("counts a six off a legal ball and updates the run rate", () => {
    const b = buildBall({ ...base, delivery: { o: 0, b: "X", ns: "Y", bw: "Z", rb: 6, re: 0 } });
    expect(b.event).toBe("six");
    expect(b.score).toMatchObject({ runs: 6, wickets: 0, legalBalls: 1, overs: "0.1", runRate: 36 });
  });

  it("does not count a retirement as a wicket", () => {
    const b = buildBall({ ...base, delivery: { o: 0, b: "X", ns: "Y", bw: "Z", rb: 0, re: 0, w: { k: "retired hurt", p: "X", f: [] } } });
    expect(b.event).not.toBe("wicket");
    expect(b.score.wickets).toBe(0);
  });

  it("works out the required rate in a chase", () => {
    const b = buildBall({ ...base, innings: 2, target: 151, delivery: { o: 0, b: "X", ns: "Y", bw: "Z", rb: 1, re: 0 } });
    expect(b.target).toBe(151);
    expect(b.requiredRunRate).toBeCloseTo((150 * 6) / 119, 2);
  });
});

describe("a full replayed innings", () => {
  const balls = replayBalls(1);
  const last = balls.at(-1)!;
  const inn = SIM_GAMES[0].innings[0].balls;

  it("adds up runs from every delivery", () => {
    expect(last.score.runs).toBe(inn.reduce((n, d) => n + d.rb + d.re, 0));
  });

  it("counts only legal balls in the overs", () => {
    const legal = inn.filter((d) => !d.x?.wides && !d.x?.noballs).length;
    expect(last.score.legalBalls).toBe(legal);
    expect(last.score.overs).toBe(oversText(legal));
  });

  it("matches the real final's first-innings total (155/8 in 20 overs)", () => {
    expect(`${last.score.runs}/${last.score.wickets}`).toBe("155/8");
    expect(last.score.overs).toBe("20.0");
  });
});

describe("predictions", () => {
  it("puts runs into the right bucket", () => {
    expect([0, 5, 6, 10, 11, 30].map(bucketOf)).toEqual(["0-5", "0-5", "6-10", "6-10", "11+", "11+"]);
  });

  it("scores 10 for the right bucket, 3 for the next one, 0 otherwise", () => {
    expect(pointsFor("6-10", "6-10")).toBe(10);
    expect(pointsFor("0-5", "6-10")).toBe(3);
    expect(pointsFor("11+", "6-10")).toBe(3);
    expect(pointsFor("0-5", "11+")).toBe(0);
  });
});
