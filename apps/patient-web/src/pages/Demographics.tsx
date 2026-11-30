// Step 5 (FR-008): name, age, sex — one question per screen, mic first (transcribed and shown
// for confirmation before it's used — Retry re-records), with a text field, number pad and sex
// buttons as fallback; "Back" between these three freely (nothing is sent to the server until
// the final submit, so unlike the interview, editing an earlier sub-step here is always safe);
// read back once before saving. Questions address the caregiver when one is answering.
import { useState } from "react";
import { BigButton } from "../components/BigButton";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MicButton } from "../components/MicButton";
import { ScriptedCaptureBox } from "../components/ScriptedCaptureBox";
import { Screen, type Voice } from "../components/Screen";
import { VoicePreviewCard } from "../components/VoicePreview";
import { ChevronLeftIcon } from "../components/icons";
import { api, type DemographicsOut, type SessionRef } from "../services/apiClient";
import { phrase, promptId, type Speaker } from "../services/promptPhrasing";
import { t } from "../services/prompts";
import { useVoiceAnswer } from "../services/useVoiceAnswer";

type Sex = "male" | "female" | "other";
type Step = "name" | "age" | "sex" | "confirm";
const STEP_ORDER: Step[] = ["name", "age", "sex"];

function ageLabel(lang: string, years: number): string {
  return years < 1 ? `${Math.round(years * 12)} ${t(lang, "months")}` : `${years} ${t(lang, "years")}`;
}

export function Demographics(props: { voice: Voice; session: SessionRef; speaker: Speaker; onDone: (out: DemographicsOut) => void }) {
  const { voice, session, speaker } = props;
  const lang = voice.lang;
  const [step, setStep] = useState<Step>("name");
  const [name, setName] = useState("");
  // Kept beside the spoken name so the clinician's view and the patient's identity are both
  // language-independent — see DemoSession.patientNameEn.
  const [nameEn, setNameEn] = useState<string | null>(null);
  const [ageText, setAgeText] = useState("");
  const [inMonths, setInMonths] = useState(false);
  const [sex, setSex] = useState<Sex | null>(null);

  const age = ageText ? Number(ageText) / (inMonths ? 12 : 1) : NaN;

  const va = useVoiceAnswer<void>({
    session,
    stepKey: step === "confirm" ? null : `demographics.${step}`,
    lang,
    commit: async (clip) => {
      if (step === "confirm") return;
      const parsed = await api.parseDemographic(session, step, clip);
      if (parsed.value === null || parsed.value === undefined) return; // keep the fallback controls
      if (step === "name") {
        setName(String(parsed.value));
        setNameEn(parsed.value_en === null || parsed.value_en === undefined ? null : String(parsed.value_en));
      }
      if (step === "age") {
        const years = Number(parsed.value);
        setInMonths(years < 1);
        setAgeText(String(years < 1 ? Math.round(years * 12) : years));
      }
      if (step === "sex") {
        const sexValue = parsed.value as Sex;
        setSex(sexValue);
        if (va.scripted) {
          // Name and age were each already individually voice-confirmed, and sex is being
          // confirmed right now — reading the whole bundle back a second time for one more
          // Yes/No is one confirmation too many. The real (non-scripted) app keeps that final
          // review: a manually-typed field never went through its own confirm step, so this is
          // its only chance to catch a typo before it's submitted.
          if (name && !Number.isNaN(age)) {
            props.onDone(await api.demographics(session, {
              name, age: Math.round(age * 100) / 100, sex: sexValue, name_en: nameEn,
            }));
          }
        } else {
          setStep("confirm");
        }
      }
    },
  });

  const goBack = () => {
    const i = STEP_ORDER.indexOf(step);
    if (i > 0) setStep(STEP_ORDER[i - 1]);
  };

  const submit = async () => {
    if (!sex || !name || Number.isNaN(age)) return;
    props.onDone(await api.demographics(session, {
      name, age: Math.round(age * 100) / 100, sex, name_en: nameEn,
    }));
  };

  if (step === "confirm") {
    const caption = t(lang, "demographics_confirm", { name, age: ageLabel(lang, age) });
    return (
      <Screen voice={voice} session={session} caption={caption}>
        <ConfirmDialog lang={lang} onYes={() => void submit()} onNo={() => setStep("name")} />
      </Screen>
    );
  }

  const capturing = Boolean(va.preview) || (va.scripted && va.phase !== "idle");
  // Once this step's own value has already been captured, the field + Next button are the only
  // way forward — the capture control must not linger and offer another tap. For the scripted
  // demo this is not just visual clutter: a stray extra tap would pull the *next* line out of the
  // fixed script queue (meant for a later question) and misattribute it to this field, which is
  // exactly the repeat/desync this guards against. "sex" normally advances `step` to "confirm"
  // immediately, so this branch rarely matters for it — except after going Back to revisit an
  // already-answered sex screen, where it's needed just as much as name/age.
  const capturedForStep =
    (step === "name" && name.trim() !== "") || (step === "age" && ageText !== "") || (step === "sex" && sex !== null);
  const id = `${step}_question`;
  return (
    <Screen voice={voice} session={session} promptId={promptId(id, speaker)} caption={phrase(lang, id, speaker)}>
      {!capturedForStep && (
        va.scripted ? (
          <ScriptedCaptureBox
            lang={lang}
            phase={va.phase}
            text={va.preview?.text}
            busy={va.busy}
            onStart={() => void va.runScripted()}
            onConfirm={() => void va.confirm()}
            onRetry={va.retry}
          />
        ) : va.preview ? (
          <VoicePreviewCard lang={lang} text={va.preview.text} busy={va.busy} onConfirm={() => void va.confirm()} onRetry={va.retry} />
        ) : (
          <MicButton lang={lang} onClip={va.onClip} busy={va.busy} />
        )
      )}
      {!capturing && step === "name" && (
        <>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} readOnly={va.scripted}
            placeholder={t(lang, "name_placeholder")} aria-label={t(lang, "name_placeholder")} data-testid="name" />
          <BigButton tone="primary" disabled={!name.trim()} onClick={() => setStep("age")} data-testid="next">
            {t(lang, "continue")} →
          </BigButton>
        </>
      )}
      {!capturing && step === "age" && (
        <>
          <div className="age-row">
            <input className="field" inputMode="decimal" value={ageText} readOnly={va.scripted}
              onChange={(e) => setAgeText(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder={t(lang, "age_placeholder")} aria-label={t(lang, "age_placeholder")} data-testid="age" />
            {!va.scripted && (
              <>
                <BigButton tone={inMonths ? "neutral" : "primary"} className="age-unit-btn" onClick={() => setInMonths(false)}>{t(lang, "years")}</BigButton>
                <BigButton tone={inMonths ? "primary" : "neutral"} className="age-unit-btn" onClick={() => setInMonths(true)}>{t(lang, "months")}</BigButton>
              </>
            )}
          </div>
          <BigButton tone="primary" disabled={Number.isNaN(age) || age < 0 || age >= 130} onClick={() => setStep("sex")} data-testid="next">
            {t(lang, "continue")} →
          </BigButton>
        </>
      )}
      {/* The sex buttons are a tap-only alternative to voice — fine for the real app, but in a
          scripted demo they'd let a stray tap set the value without ever consuming the matching
          line from the fixed script queue, desyncing every question after it (the exact failure
          this is guarding against: a reused scripted answer resurfacing under a later, unrelated
          question). Scripted mode has no need for them — ScriptedCaptureBox already advances
          `step` to "confirm" itself once sex is captured by voice. */}
      {!capturing && step === "sex" && !va.scripted && (
        <div className="grid-3">
          {(["male", "female", "other"] as Sex[]).map((s) => (
            <BigButton key={s} tone="primary" onClick={() => { setSex(s); setStep("confirm"); }} data-testid={`sex-${s}`}>
              {t(lang, s)}
            </BigButton>
          ))}
        </div>
      )}
      {!capturing && step !== "name" && (
        <button className="link-button" onClick={goBack} data-testid="demographics-back">
          <ChevronLeftIcon size={14} /> {t(lang, "nav_back")}
        </button>
      )}
    </Screen>
  );
}
