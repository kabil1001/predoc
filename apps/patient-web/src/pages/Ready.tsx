// Handoff to feature 002's interview. Until 002 ships, this is the end of the entry flow.
import { Screen, type Voice } from "../components/Screen";
import { t } from "../services/prompts";

export function Ready({ voice }: { voice: Voice }) {
  return (
    <Screen voice={voice} promptId="ready_for_interview" caption={t(voice.lang, "ready_for_interview")}>
      <div className="dead-end-icon" aria-hidden="true" data-testid="ready">✅</div>
    </Screen>
  );
}
