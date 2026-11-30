// Merge the model's FindingUpdates into Finding rows — 1:1 port of
// services/api/app/intake/findings.py (now over a plain in-memory array instead of DB rows).
//
// - A `negative` is only recorded for the question that was actually asked (an explicit "no"),
//   never inferred from silence or volunteered speech.
// - `unclear` is only recorded for the pending question, and even then never stored per turn —
//   the 3rd one is (see unclear escalation in session.ts).
// - Same fact, same value: the turn is appended to `source_turn_ids` (re-confirmed).
// - Same fact, different value: a new row is written and the old one gets `superseded_by`.
import type { Finding, FindingUpdate } from "./types";

export interface MergeResult {
  created: Finding[];
  reconfirmed: Finding[];
  superseded: Finding[];
  answeredPending: boolean;
  unclearPending: boolean;
}

// Finding ids are derived from the turn that produced them, never from a module-level counter.
// A counter resets to 1 whenever the module is re-evaluated — i.e. on every page reload — while
// the findings restored from localStorage still carry `f1`, `f2`, … , so the ids handed out after
// a reload collided with existing ones and `superseded_by` then pointed at an ambiguous row.
// `turnId` is a per-session value that is itself persisted, so `<turnId>#<n>` is unique for the
// life of the session, reload or not.
function newId(turnId: string, n: number): string {
  return `${turnId}#${n}`;
}

export function mergeFindings(
  active: Finding[],
  updates: FindingUpdate[],
  opts: { turnId: string; pendingFact: string | null },
): MergeResult {
  const out: MergeResult = { created: [], reconfirmed: [], superseded: [], answeredPending: false, unclearPending: false };
  const byFact = new Map<string, Finding>();
  for (const f of active) if (f.superseded_by === null) byFact.set(f.fact_key, f);

  let seq = 0;
  for (const u of updates) {
    const isPending = opts.pendingFact !== null && u.fact_key === opts.pendingFact;
    if (u.kind === "negative" && !isPending) continue;
    if (u.status === "unclear") {
      if (isPending && !updates.some((x) => x.fact_key === opts.pendingFact && x.status !== "unclear")) {
        out.unclearPending = true;
      }
      continue; // an unclear reading is never stored per turn
    }
    if (isPending) out.answeredPending = true;
    const old = byFact.get(u.fact_key);
    if (old && old.value === u.value && old.status === u.status) {
      if (!old.source_turn_ids.includes(opts.turnId)) old.source_turn_ids = [...old.source_turn_ids, opts.turnId];
      out.reconfirmed.push(old);
      continue;
    }
    const fresh: Finding = {
      id: newId(opts.turnId, seq++), fact_key: u.fact_key, kind: u.kind, value: u.value, value_text_en: u.value_text_en,
      status: u.status, source_turn_ids: [opts.turnId], superseded_by: null,
    };
    out.created.push(fresh);
    if (old) {
      old.superseded_by = fresh.id;
      out.superseded.push(old);
    }
    byFact.set(u.fact_key, fresh);
  }
  return out;
}
