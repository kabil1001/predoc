// The scripted patient answers, DERIVED — not authored here.
//
// The single source of truth is
// apps/patient-web/src/engine/data/demo-conversation.json, where each row holds a question, its
// answer(s) and every offered language's wording together. This file only reshapes the `answers`
// half into the ScriptStep[] that ScriptedDemoProvider consumes; the question half is reshaped by
// patient-web's engine/data/questionSets.ts. Edit the JSON, never this file.
//
// What the old hand-written version got wrong, and why the merge happened:
//   * Questions and answers lived in two files joined only by a bare id string ("q02"), so you
//     could never read a question beside the answer it receives — which is how a question that
//     was answered twice came to look like a question/answer misalignment.
//   * Before that, two flat per-language arrays were walked by one shared counter, which is how a
//     Tamil UI ended up showing a Hindi answer, and how any stray tap shifted every later answer.
//
// `step` is still the join key, never a position: a question can only receive a line written for
// that question. Every question is answered straight on the first ask, so each step has exactly
// one line today; where a step has several they are kept in order and ScriptedDemoContext's
// per-step counter says how many have been used. There is deliberately no cross-language
// fallback — a missing entry means no scripted line, never another language's text on screen.
import { demoConversation } from "../../../patient-web/src/engine/data/demoConversation";
import type { ScriptStep } from "../../../patient-web/src/services/ScriptedDemoContext";

export const demoScript: ScriptStep[] = demoConversation.turns.flatMap((turn) =>
  turn.answers.map((answer): ScriptStep => ({
    step: turn.id,
    gloss: answer.note,
    text_en: answer.text_en,
    text: answer.text as ScriptStep["text"],
  })),
);
