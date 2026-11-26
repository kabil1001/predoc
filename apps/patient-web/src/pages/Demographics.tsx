// Step 5 (FR-008): name, age, sex — mic first, with a text field, number pad and sex buttons as
// fallback; read back once before saving. Questions address the caregiver when one is answering.
import { useCallback, useState } from "react";
import { BigButton } from "../components/BigButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MicButton } from "../components/MicButton";
import { Screen, type Voice } from "../components/Screen";
import { api, type DemographicsOut, type SessionRef } from "../services/apiClient";
import { phrase, promptId, type Speaker } from "../services/promptPhrasing";
import { t } from "../services/prompts";

type Sex = "male" | "female" | "other";
type Step = "name" | "age" | "sex" | "confirm";

function ageLabel(lang: string, years: number): string {
  return years < 1 ? `${Math.round(years * 12)} ${t(lang, "months")}` : `${years} ${t(lang, "years")}`;
}

export function Demographics(props: { voice: Voice; session: SessionRef; speaker: Speaker; onDone: (out: DemographicsOut) => void }) {
  const { voice, session, speaker } = props;
  const lang = voice.lang;
  const [step, setStep] = useState<Step>("name");
  const [name, setName] = useState("");
  const [ageText, setAgeText] = useState("");
  const [inMonths, setInMonths] = useState(false);
  const [sex, setSex] = useState<Sex | null>(null);
  const [busy, setBusy] = useState(false);

  const age = ageText ? Number(ageText) / (inMonths ? 12 : 1) : NaN;

  const onClip = useCallback(
    async (clip: Blob) => {
      if (step === "confirm") return;
      setBusy(true);
      try {
        const parsed = await api.parseDemographic(session, step, clip);
        if (parsed.value === null || parsed.value === undefined) return; // keep the fallback controls
        if (step === "name") setName(String(parsed.value));
        if (step === "age") {
          const years = Number(parsed.value);
          setInMonths(years < 1);
          setAgeText(String(years < 1 ? Math.round(years * 12) : years));
        }
        if (step === "sex") {
          setSex(parsed.value as Sex);
          setStep("confirm");
        }
      } finally {
        setBusy(false);
      }
    },
    [session, step],
  );

  const submit = async () => {
    if (!sex || !name || Number.isNaN(age)) return;
    props.onDone(await api.demographics(session, { name, age: Math.round(age * 100) / 100, sex }));
  };

  if (step === "confirm") {
    const caption = t(lang, "demographics_confirm", { name, age: ageLabel(lang, age) });
    return (
      <Screen voice={voice} caption={caption}>
        <ConfirmDialog lang={lang} onYes={() => void submit()} onNo={() => setStep("name")} />
      </Screen>
    );
  }

  const id = `${step}_question`;
  return (
    <Screen voice={voice} promptId={promptId(id, speaker)} caption={phrase(lang, id, speaker)}>
      <MicButton lang={lang} onClip={(c) => void onClip(c)} busy={busy} />
      {step === "name" && (
        <>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)}
            placeholder={t(lang, "name_placeholder")} aria-label={t(lang, "name_placeholder")} data-testid="name" />
          <BigButton tone="primary" disabled={!name.trim()} onClick={() => setStep("age")} data-testid="next">
            {t(lang, "continue")} →
          </BigButton>
        </>
      )}
      {step === "age" && (
        <>
          <input className="field" inputMode="decimal" value={ageText} onChange={(e) => setAgeText(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder={t(lang, "age_placeholder")} aria-label={t(lang, "age_placeholder")} data-testid="age" />
          <div className="grid-2">
            <BigButton tone={inMonths ? "neutral" : "primary"} onClick={() => setInMonths(false)}>{t(lang, "years")}</BigButton>
            <BigButton tone={inMonths ? "primary" : "neutral"} onClick={() => setInMonths(true)}>{t(lang, "months")}</BigButton>
          </div>
          <BigButton tone="primary" disabled={Number.isNaN(age) || age < 0 || age >= 130} onClick={() => setStep("sex")} data-testid="next">
            {t(lang, "continue")} →
          </BigButton>
        </>
      )}
      {step === "sex" && (
        <div className="grid-3">
          {(["male", "female", "other"] as Sex[]).map((s) => (
            <BigButton key={s} tone="primary" onClick={() => { setSex(s); setStep("confirm"); }} data-testid={`sex-${s}`}>
              {t(lang, s)}
            </BigButton>
          ))}
        </div>
      )}
    </Screen>
  );
}
