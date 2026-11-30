// Typed access to demo-conversation.json — THE single source of truth for the scripted live-demo
// conversation. One row per turn, holding the question, its answer(s) and every offered language's
// wording side by side.
//
// It replaces a split that had to be hand-synced through a bare id string: questions lived in
// question-set-demo-chest-pain.json (11 languages) and answers in apps/demo-web/src/data/
// demoScript.ts (5 languages), so you could never read a question next to the answer it gets.
//
// Two consumers derive from this file; neither owns a copy:
//   - ./questionSets.ts  takes the `question` half and builds the engine's LoadedSet.
//   - apps/demo-web/src/data/demoScript.ts  takes the `answers` half and builds ScriptStep[].
//
// Answer wording is load-bearing, not decorative: every line is chosen to parse under
// ../offlineTurnModel.ts (yes/no tokens, duration units, the 0–10 scale) and to steer clear of the
// guardrail cue phrases, because a cue hit SUPPRESSES the finding and re-asks the question. Every
// question is answered straight, on the first ask. Each answer's `note` records what the line has
// to mean; read it before editing one.
import raw from "./demo-conversation.json";

export interface DemoAnswer {
  /** Why this line is worded the way it is — including what it must parse to. */
  note: string;
  /** English twin, shown to the clinician whatever language the patient spoke. */
  text_en: string;
  /** What the patient "says", per offered language. */
  text: Record<string, string>;
}

export interface DemoTurn {
  /** Question id (`q01`…`q14`), or the screen key for a pre-interview row (`doctor`, `demographics.name`). */
  id: string;
  /** True for pre-interview screens: they have a scripted answer but no question-set entry,
   * because the app supplies those prompts from prompts/*.json. Skipped by questionSets.ts. */
  scripted_only: boolean;
  note?: string;
  /** A list because the engine and ScriptedDemoProvider both support a step answered more than
   * once (a re-ask after an unparsed or deflected reply). Every question in the scripted journey
   * is answered straight on the first ask, so each step carries exactly one line today. */
  answers: DemoAnswer[];
  // Present only when `scripted_only` is false:
  group?: string;
  fact_key?: string;
  answer_type?: string;
  priority?: number;
  always_ask?: boolean;
  locked?: boolean;
  question?: Record<string, string>;
}

export interface DemoConversation {
  _meta: {
    key: string;
    version: number;
    offered_languages: string[];
    needs_review_languages: string[];
    source: string;
  };
  history_relevance: Record<string, string[]>;
  turns: DemoTurn[];
}

export const demoConversation = raw as DemoConversation;

/** The interview questions only, in table order — pre-interview screens dropped. */
export function demoQuestionTurns(): DemoTurn[] {
  return demoConversation.turns.filter((t) => !t.scripted_only);
}
