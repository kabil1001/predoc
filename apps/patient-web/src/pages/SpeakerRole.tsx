// Step 2 (FR-006, FR-007): the patient, or someone speaking for them (with relation), asked
// before consent. "No one can answer for me" leads to the see-the-doctor-as-usual dead-end.
import { useState } from "react";
import { BigButton } from "../components/BigButton";
import { Screen, type Voice } from "../components/Screen";
import { FamilyIcon, PersonIcon } from "../components/icons";
import { api, type Relation, type SessionRef, type SpeakerOut } from "../services/apiClient";
import { t } from "../services/prompts";

const RELATIONS: Relation[] = ["son", "daughter", "mother", "father", "husband", "wife", "other"];

export function SpeakerRole({ voice, session, onDone }: { voice: Voice; session: SessionRef; onDone: (out: SpeakerOut) => void }) {
  const [askRelation, setAskRelation] = useState(false);
  const lang = voice.lang;
  const send = async (body: Parameters<typeof api.setSpeaker>[1]) => onDone(await api.setSpeaker(session, body));

  if (askRelation) {
    return (
      <Screen voice={voice} session={session} promptId="relation_question" caption={t(lang, "relation_question")}>
        <div className="grid-2">
          {RELATIONS.map((r) => (
            <BigButton key={r} onClick={() => void send({ role: "caregiver", relation: r })} data-testid={`relation-${r}`}>
              {t(lang, `relation_${r}`)}
            </BigButton>
          ))}
        </div>
      </Screen>
    );
  }
  return (
    <Screen voice={voice} session={session} promptId="speaker_question" caption={t(lang, "speaker_question")}>
      <BigButton tone="primary" onClick={() => void send({ role: "patient" })} data-testid="speaker-myself">
        <PersonIcon /> {t(lang, "speaker_myself")}
      </BigButton>
      <BigButton tone="primary" onClick={() => setAskRelation(true)} data-testid="speaker-other">
        <FamilyIcon /> {t(lang, "speaker_other")}
      </BigButton>
      <button className="link-button" onClick={() => void send({ role: "patient", no_caregiver: true })} data-testid="no-caregiver">
        {t(lang, "no_one_can_answer")}
      </button>
    </Screen>
  );
}
