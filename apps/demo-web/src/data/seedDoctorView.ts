// Gives the doctor view something real to show the first time it is opened.
//
// Why this exists: there is no backend, so apps/doctor-web reads completed intakes straight out
// of the localStorage the patient app writes (see doctor-web/src/services/apiClient.ts). On a
// fresh browser that store is empty, so anyone who picks "Doctor view" from the landing page
// before walking the patient journey lands on "No completed intakes yet" — the one screen that
// shows least about what PreDoc actually produces.
//
// seed-intake.json is not hand-written sample data: it is the exact record the real engine wrote
// at the end of a full scripted journey (Suresh Pawar, chest pain, Dr. Siddarth Menon), captured
// verbatim. So the seeded view and a view reached by actually doing the interview show the same
// thing, because they are the same thing.
//
// It is deliberately conservative:
//  - it writes nothing if ANY completed intake already exists, so a real journey is never
//    overwritten and a judge who does the interview first sees only their own run;
//  - it is demo-web only (called from entries/doctorEntry.tsx). Standalone apps/doctor-web and
//    any real deployment never import it and keep their genuinely-empty empty state;
//  - it does not touch the token registry, so a later real journey still allocates its own token
//    normally. That journey is the same patient, so the doctor list collapses the two into one
//    row (completedFor() de-duplicates on the patient and keeps the newest) rather than showing
//    the seed twice.
import seed from "./seed-intake.json";

const STATE_PREFIX = "predoc.session-state.";
const SEED_SESSION_ID = "seed-0000-demo-intake";

/** How long before "now" the seeded intake claims to have been completed. Far enough back to read
 * as "waiting in the queue", close enough that the timestamp is today's date. */
const COMPLETED_MINUTES_AGO = 12;

export function seedDoctorViewIfEmpty(): void {
  let store: Storage;
  try {
    store = window.localStorage;
  } catch {
    return; // storage blocked (private mode) — the empty state is the honest outcome
  }

  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(STATE_PREFIX)) continue;
      const raw = store.getItem(key);
      if (raw && (JSON.parse(raw) as { status?: string }).status === "COMPLETE") return;
    }

    store.setItem(
      STATE_PREFIX + SEED_SESSION_ID,
      JSON.stringify({ ...seed, lastActivityAt: Date.now() - COMPLETED_MINUTES_AGO * 60_000 }),
    );
  } catch {
    /* a full or unwritable store must not stop the doctor view from rendering */
  }
}
