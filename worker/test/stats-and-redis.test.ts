// Batting/bowling stats and over grouping from balls, and the Redis wire-protocol parser used by the G1 hubs.
import { describe, expect, it } from "vitest";
import { groupOvers, statsFrom } from "../../shared/stats";
import { Parser, encodeCommand } from "../src/redis-protocol";
import { replayBalls } from "./helpers";

describe("stats from balls", () => {
  const balls = replayBalls(1);
  const { batting, bowling } = statsFrom(balls);

  it("batters' runs plus extras equal the team total", () => {
    const extras = balls.reduce((n, b) => n + b.runs.extras, 0);
    expect(batting.reduce((n, p) => n + p.runs, 0) + extras).toBe(balls.at(-1)!.score.runs);
  });

  it("bowlers' wickets never exceed the team's wickets", () => {
    expect(bowling.reduce((n, p) => n + p.wickets, 0)).toBeLessThanOrEqual(balls.at(-1)!.score.wickets);
  });

  it("groups balls into 20 overs, newest first", () => {
    const overs = groupOvers(balls);
    expect(overs).toHaveLength(20);
    expect(overs.map((o) => o.over)).toEqual([...Array(20).keys()].reverse()); // newest first
  });
});

describe("Redis protocol", () => {
  const dec = new TextDecoder();

  it("encodes commands as RESP arrays of bulk strings", () => {
    expect(dec.decode(encodeCommand(["PUBLISH", "ch", "hé"]))).toBe("*3\r\n$7\r\nPUBLISH\r\n$2\r\nch\r\n$3\r\nhé\r\n");
  });

  it("parses replies split across TCP chunks", () => {
    const p = new Parser();
    const bytes = new TextEncoder().encode("*3\r\n$7\r\nmessage\r\n$2\r\nch\r\n$5\r\nhello\r\n+OK\r\n");
    p.push(bytes.slice(0, 10));
    expect(p.take()).toBeUndefined();
    p.push(bytes.slice(10));
    expect(p.take()).toEqual(["message", "ch", "hello"]);
    expect(p.take()).toBe("OK");
    expect(p.take()).toBeUndefined();
  });

  it("turns Redis errors into Error values", () => {
    const p = new Parser();
    p.push(new TextEncoder().encode("-WRONGPASS invalid\r\n"));
    expect(p.take()).toBeInstanceOf(Error);
  });
});
