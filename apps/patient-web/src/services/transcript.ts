// Turns the raw turn-by-turn transcript (GET /sessions/{id}/transcript) into question/answer
// pairs for the interview's back/forward review and the final answers summary. Used by both
// InterviewPage (seeds history on mount, so a reload during the interview doesn't lose it) and
// RecapPage (the final summary, fetched independently so it's correct even on a fresh resume).
import type { TranscriptTurnOut } from "./apiClient";

export interface QA {
  questionId: string;
  caption: string;
  answerText: string;
}

export function buildHistoryFromTranscript(turns: TranscriptTurnOut[]): QA[] {
  const out: QA[] = [];
  let pending: { questionId: string; caption: string } | null = null;
  for (const turn of turns) {
    if (turn.speaker === "predoc") {
      // "recap"/"correction" are meta-turns (the read-back, the "what would you like to
      // change?" prompt), not a real question with its own answer slot.
      pending = turn.question_id === "recap" || turn.question_id === "correction"
        ? null
        : { questionId: turn.question_id ?? "", caption: turn.text };
    } else if (pending) {
      out.push({ ...pending, answerText: turn.text });
      pending = null;
    }
  }
  return out;
}
