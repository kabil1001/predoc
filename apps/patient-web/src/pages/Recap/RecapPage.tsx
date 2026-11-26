// FR-011: the recap is read back; the patient confirms or changes something (one correction turn,
// then the recap is read again).
import { useState } from "react";
import { BigButton } from "../../components/BigButton";
import { Screen, type Voice } from "../../components/Screen";
import { api, type InterviewOut, type SessionRef } from "../../services/apiClient";
import { t } from "../../services/prompts";

export function RecapPage(props: { voice: Voice; session: SessionRef; recap: InterviewOut["recap"]; onStatus: (out: InterviewOut) => void }) {
  const { voice, session } = props;
  const [busy, setBusy] = useState(false);
  const answer = async (confirmed: boolean) => {
    setBusy(true);
    try {
      props.onStatus(await api.confirmRecap(session, confirmed));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen voice={voice} caption={props.recap?.caption ?? ""}>
      <div className="yes-no" data-testid="recap">
        <BigButton tone="yes" disabled={busy} onClick={() => void answer(true)} data-testid="recap-confirm">
          ✅ {t(voice.lang, "confirm")}
        </BigButton>
        <BigButton tone="no" disabled={busy} onClick={() => void answer(false)} data-testid="recap-correct">
          ✏️ {t(voice.lang, "correct_something")}
        </BigButton>
      </div>
    </Screen>
  );
}
