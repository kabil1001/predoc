// Reuses the real patient app's source unmodified (apps/patient-web), lazy-loaded so its
// stylesheet and bundle only ever load when the patient view is actually chosen — keeping it
// fully isolated from the doctor view's CSS (see doctorEntry.tsx).
//
// Wraps it in <ScriptedDemoProvider> for the one canonical journey (same chest-pain case, same
// steps, in every offered language — see ../data/demoScript.ts). Every capture inside <App/>
// below is transparently fed the predetermined line *for the step being answered, in the language
// currently selected* instead of whatever was actually recorded — see
// patient-web/src/services/ScriptedDemoContext.tsx for why this is fully inert everywhere else
// (standalone patient-web, any real deployment), and for why the provider deliberately has no
// language of its own to pick or switch. There is no on-screen "Say: …" presenter cue any more
// (removed by request) — the presenter speaks from the script file itself.
import "../../../patient-web/src/styles.css";
import { App } from "../../../patient-web/src/App";
import { ScriptedDemoProvider } from "../../../patient-web/src/services/ScriptedDemoContext";
import { demoScript } from "../data/demoScript";

export default function PatientDemoEntry() {
  return (
    <ScriptedDemoProvider steps={demoScript}>
      <App />
    </ScriptedDemoProvider>
  );
}
