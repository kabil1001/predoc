// Loads the bundled, static question-set JSON (ported from seed/starter-sets/*.yaml — see
// question_sets/starter.py's `load_into_set` for the original id->key mapping this mirrors)
// into the same LoadedSet/QuestionDef shape app/intake/question_set.py used to build from the DB.
import generalMedicineRaw from "./question-set-general-medicine.json";
import { demoConversation, demoQuestionTurns, type DemoTurn } from "./demoConversation";
import type { LoadedSet, QuestionDef } from "../types";

interface RawQuestion {
  id: string;
  group: string;
  symptom_keys?: string[];
  fact_key: string;
  answer_type: string;
  choices?: string[] | null;
  always_ask?: boolean;
  locked?: boolean;
  condition?: QuestionDef["condition"];
  priority?: number;
  text: Record<string, string>;
}
interface RawSet {
  _meta: { key: string };
  history_relevance?: Record<string, string[]>;
  questions: RawQuestion[];
}

function toLoadedSet(raw: RawSet): LoadedSet {
  return {
    key: raw._meta.key,
    history_relevance: raw.history_relevance ?? {},
    questions: raw.questions.map((q): QuestionDef => ({
      key: q.id,
      group: q.group,
      symptom_keys: q.symptom_keys ?? null,
      fact_key: q.fact_key,
      answer_type: q.answer_type as QuestionDef["answer_type"],
      choices: q.choices ?? null,
      always_ask: q.always_ask ?? false,
      locked: q.locked ?? false,
      condition: q.condition ?? null,
      priority: q.priority ?? 100,
      text: q.text,
    })),
  };
}

/** The demo set is not a file of its own any more: it is the `question` half of
 * demo-conversation.json, the one table that also holds the scripted answers. Mapping it onto the
 * same RawQuestion shape keeps a single `toLoadedSet` for both sets. */
function demoRawQuestion(t: DemoTurn): RawQuestion {
  return {
    id: t.id,
    group: t.group!,
    fact_key: t.fact_key!,
    answer_type: t.answer_type!,
    always_ask: t.always_ask,
    locked: t.locked,
    priority: t.priority,
    text: t.question!,
  };
}

const SETS: Record<string, LoadedSet> = {
  "general-medicine": toLoadedSet(generalMedicineRaw as RawSet),
  [demoConversation._meta.key]: toLoadedSet({
    _meta: { key: demoConversation._meta.key },
    history_relevance: demoConversation.history_relevance,
    questions: demoQuestionTurns().map(demoRawQuestion),
  }),
};

export function loadQuestionSet(key: string): LoadedSet {
  const set = SETS[key];
  if (!set) throw new Error(`unknown question set: ${key}`);
  return set;
}
