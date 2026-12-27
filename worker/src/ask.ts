// Answers "Ask the match" questions from stored balls only; refuses anything the data can't answer.
import type { Ball, MatchState } from "../../shared/live";
import { statsFrom } from "../../shared/stats";

const overs = (legal: number) => `${Math.floor(legal / 6)}.${legal % 6}`;
const list = (names: string[]) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function answerQuestion(question: string, balls: Ball[], state: MatchState): string {
  const q = question.toLowerCase();
  if (!balls.length) return "No balls have been bowled in this game yet, so there is nothing to answer from.";
  const { batting, bowling } = statsFrom(balls);
  const last = balls.at(-1)!;

  if (/top scorer|most runs|highest (individual )?score|leading run/.test(q)) {
    const max = Math.max(...batting.map((p) => p.runs));
    const top = batting.filter((p) => p.runs === max);
    return `${list(top.map((p) => `${p.name} (${p.team})`))} ${top.length > 1 ? "are" : "is"} the top scorer with ${max} run${max === 1 ? "" : "s"}${top.length === 1 ? ` off ${top[0].balls} balls` : ""}.`;
  }
  if (/most wickets|top wicket|best bowl|leading wicket/.test(q)) {
    const max = Math.max(...bowling.map((p) => p.wickets));
    if (max === 0) return "No bowler has taken a wicket in this game yet.";
    const top = bowling.filter((p) => p.wickets === max);
    return `${list(top.map((p) => `${p.name} (${p.team})`))} ${top.length > 1 ? "have" : "has"} the most wickets: ${max}${top.length === 1 ? ` for ${top[0].runs} runs in ${overs(top[0].legal)} overs` : ""}.`;
  }
  if (/most sixes|sixes/.test(q)) {
    const max = Math.max(...batting.map((p) => p.sixes));
    if (max === 0) return "Nobody has hit a six in this game yet.";
    return `${list(batting.filter((p) => p.sixes === max).map((p) => p.name))} ha${max > 1 ? "ve" : "s"} hit the most sixes: ${max}.`;
  }
  if (/most fours|fours|boundar/.test(q)) {
    const max = Math.max(...batting.map((p) => p.fours));
    if (max === 0) return "Nobody has hit a four in this game yet.";
    return `${list(batting.filter((p) => p.fours === max).map((p) => p.name))} ha${max > 1 ? "ve" : "s"} hit the most fours: ${max}.`;
  }
  if (/required|need|target|chase/.test(q)) {
    if (last.target === null) return `${last.battingTeam} are batting first, so there is no target yet.`;
    const need = last.target - last.score.runs;
    const left = 120 - last.score.legalBalls;
    return `${last.battingTeam} need ${need} run${need === 1 ? "" : "s"} from ${left} ball${left === 1 ? "" : "s"} (target ${last.target}${last.requiredRunRate !== null ? `, required rate ${last.requiredRunRate}` : ""}).`;
  }
  if (/run rate|\brr\b/.test(q)) {
    return `${last.battingTeam}'s run rate is ${last.score.runRate} (${last.score.runs} in ${last.score.overs} overs).`;
  }
  if (/score|how many runs|total/.test(q)) {
    return state.innings.map((i) => `${i.team} ${i.score.runs}/${i.score.wickets} (${i.score.overs} ov)`).join("; ") + ".";
  }
  if (/who.*(batting|at the crease|on strike)/.test(q)) {
    return `${last.batter} and ${last.nonStriker} are batting for ${last.battingTeam}.`;
  }
  if (/who.*bowling|current bowler/.test(q)) {
    return `${last.bowler} bowled the last ball for ${last.bowlingTeam}.`;
  }
  return "I can't answer that from this match's ball-by-ball data. Try asking about the top scorer, most wickets, sixes, fours, the score, run rate or the target.";
}
