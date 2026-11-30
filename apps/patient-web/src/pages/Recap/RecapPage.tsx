// FR-011: the last screen of the interview. Every question and the answer given to it is listed,
// the patient checks the lot and submits. The spoken caption summarises the symptoms and then asks
// them to check and submit; the detail is the list, not the sentence. The list is fetched fresh
// from the transcript — resume-safe, same as the interview's own history.
//
// Submit is the only action: the "Change something" button was removed by request, so FR-011's one
// correction turn is no longer offered. A patient who spots a mistake has to tell the doctor.
import { useEffect, useState } from "react";
import { BigButton } from "../../components/BigButton";
import { Screen, type Voice } from "../../components/Screen";
import { CheckIcon } from "../../components/icons";
import { api, type InterviewOut, type SessionRef } from "../../services/apiClient";
import { t } from "../../services/prompts";
import { buildHistoryFromTranscript, type QA } from "../../services/transcript";

export function RecapPage(props: {
  voice: Voice;
  session: SessionRef;
  recap: InterviewOut["recap"];
  onStatus: (out: InterviewOut) => void;
}) {
  const { voice, session } = props;
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<QA[]>([]);

  useEffect(() => {
    void api.transcript(session).then((out) => setAnswers(buildHistoryFromTranscript(out.turns)));
  }, [session]);

  const answer = async (confirmed: boolean) => {
    setBusy(true);
    try {
      props.onStatus(await api.confirmRecap(session, confirmed));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen voice={voice} session={session} caption={props.recap?.caption ?? ""}>
      {answers.length > 0 && (
        <div className="summary-list" data-testid="summary-list">
          {answers.map((a, i) => (
            <div className="summary-item" key={i}>
              <p className="q">{a.caption}</p>
              <p className="a">{a.answerText}</p>
            </div>
          ))}
        </div>
      )}
      {/* Submit is the only action here by request — the "Change something" button is gone, so
          the one correction turn is no longer reachable from the UI. The engine still implements
          it (DemoSession.confirmRecap(false)); nothing calls it with false any more. */}
      <div className="yes-no single" data-testid="recap">
        <BigButton tone="primary" disabled={busy} onClick={() => void answer(true)} data-testid="recap-confirm">
          <CheckIcon /> {t(voice.lang, "submit")}
        </BigButton>
      </div>
    </Screen>
  );
}
