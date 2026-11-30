// Step 3 (FR-003–FR-005, Article IV): the consent message plays; Yes/No by tap. Microphone
// permission is requested for the first time only on a screen *after* this one.
import { Screen, type Voice } from "../components/Screen";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { api, type ConsentOut, type SessionRef } from "../services/apiClient";
import { t } from "../services/prompts";

export function Consent({ voice, session, onDone }: { voice: Voice; session: SessionRef; onDone: (out: ConsentOut) => void }) {
  const answer = async (given: boolean) => onDone(await api.consent(session, given));
  return (
    <Screen voice={voice} session={session} promptId="consent" caption={t(voice.lang, "consent")}>
      <ConfirmDialog lang={voice.lang} onYes={() => void answer(true)} onNo={() => void answer(false)} />
    </Screen>
  );
}
