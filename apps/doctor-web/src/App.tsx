import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type DoctorSummaryOut, type SessionDetailOut, type SessionListItem } from "./services/apiClient";
import { summarise } from "./services/summary";

function params(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

function pushParams(next: Record<string, string | null>): void {
  const p = params();
  for (const [k, v] of Object.entries(next)) {
    if (v === null) p.delete(k);
    else p.set(k, v);
  }
  window.history.replaceState(null, "", `${window.location.pathname}?${p.toString()}`);
}

function formatAge(age: number | null): string {
  if (age === null) return "—";
  if (age < 2) return `${Math.max(1, Math.round(age * 12))} mo`;
  return `${Math.round(age)}y`;
}

type DeepView = "none" | "questionnaire" | "transcript";

function SessionDetail({ detail }: { detail: SessionDetailOut }) {
  const summary = useMemo(() => summarise(detail), [detail]);
  const [deep, setDeep] = useState<DeepView>("none");

  return (
    <div className="detail">
      {detail.urgent && <div className="urgent-banner">⚠ Patient reported feeling very unwell during intake</div>}
      <header className="detail-header">
        <h2>{detail.patient_name ?? "(no name given)"}</h2>
        <div className="detail-meta">
          <span>{formatAge(detail.patient_age)}</span>
          <span>{detail.patient_sex ?? "—"}</span>
          {detail.speaker_role === "caregiver" && (
            <span>via caregiver{detail.caregiver_relation ? ` (${detail.caregiver_relation})` : ""}</span>
          )}
          <span>{detail.language?.toUpperCase() ?? "—"}</span>
          <span className="token-pill">Token {detail.token}</span>
        </div>
        <div className="detail-sub">
          {detail.doctor_name} · {detail.department}
          {detail.completed_at && <> · completed {new Date(detail.completed_at).toLocaleString()}</>}
        </div>
      </header>

      {/* Complaint, then symptoms, then health history — the order a doctor reads in. Emphasis
          is presentation only: see services/summary.ts. Nothing here is inference, a score or a
          suggestion, and each emphasised row says which rule put it there. */}
      <section className="summary" data-testid="summary">
        {summary.sections.map((section) => (
          <div className={`summary-section summary-${section.key}`} key={section.key}>
            <h3>
              {section.heading}
              {section.key === "complaint" && (
                <span className="summary-caveat">patient-reported · PreDoc does not diagnose</span>
              )}
            </h3>
            <ul>
              {section.rows.map((row, i) => (
                <li key={i} className={row.emphasis ? "summary-row emphasis" : "summary-row"}>
                  <span className="summary-row-label">{row.label}</span>
                  <span className="summary-row-value">{row.value}</span>
                  {row.why && <span className="summary-row-why">{row.why}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {/* The findings above are the summary. The questionnaire and the raw conversation are
          available on demand rather than always open — Article VI requires every finding to be
          traceable, not that the whole transcript sit in the way of reading the summary. */}
      <section className="deep-views">
        <div className="deep-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={deep === "questionnaire"}
            className={deep === "questionnaire" ? "active" : ""}
            onClick={() => setDeep(deep === "questionnaire" ? "none" : "questionnaire")}
            data-testid="show-questionnaire"
          >
            Full questionnaire ({detail.questionnaire.length})
          </button>
          <button
            role="tab"
            aria-selected={deep === "transcript"}
            className={deep === "transcript" ? "active" : ""}
            onClick={() => setDeep(deep === "transcript" ? "none" : "transcript")}
            data-testid="show-transcript"
          >
            Full conversation
          </button>
        </div>

        {deep === "questionnaire" && (
          <ol className="questionnaire" data-testid="questionnaire">
            {detail.questionnaire.map((qa, i) => (
              <li key={`${qa.question_id}-${i}`}>
                <span className="qa-question">{qa.question}</span>
                <span className={`qa-answer ${qa.answer === null ? "unanswered" : ""}`}>
                  {qa.answer ?? "not answered"}
                </span>
              </li>
            ))}
          </ol>
        )}

        {deep === "transcript" && (
          <ol className="transcript-list" data-testid="transcript">
            {detail.turns.map((t) => (
              <li key={t.seq} className={`turn turn-${t.speaker}`}>
                <span className="turn-speaker">{t.speaker === "patient" ? "Patient" : "PreDoc"}</span>
                <span className="turn-text">
                  {t.text_en === "(recap)" ? "(recap played back to the patient)" : t.text_en}
                  {t.language !== "en" && <span className="lang-tag"> [{t.language}]</span>}
                  {t.low_fidelity && <span className="low-fidelity-tag"> (low confidence)</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export function App() {
  const hospitalSlug = params().get("h") ?? "city-general";
  const [doctors, setDoctors] = useState<DoctorSummaryOut[] | null>(null);
  const [doctorsError, setDoctorsError] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<string | null>(params().get("doctor"));
  const [sessions, setSessions] = useState<SessionListItem[] | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(params().get("session"));
  const [detail, setDetail] = useState<SessionDetailOut | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [tokenQuery, setTokenQuery] = useState("");
  const [tokenMiss, setTokenMiss] = useState(false);

  useEffect(() => {
    api
      .doctors(hospitalSlug)
      .then(async (out) => {
        setDoctors(out.doctors);
        if (doctorId || !out.doctors.length) return;
        // Open on a doctor who actually has something to read. Defaulting to the alphabetically
        // first doctor meant the view opened empty even when an intake had just been completed
        // for someone else, which reads as "it's broken" rather than "pick a different doctor".
        for (const d of out.doctors) {
          const { sessions } = await api.sessions(d.doctor_id);
          if (sessions.length) return setDoctorId(d.doctor_id);
        }
        setDoctorId(out.doctors[0].doctor_id);
      })
      .catch((e: unknown) => setDoctorsError(e instanceof ApiError ? `${e.status}` : "network error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospitalSlug]);

  useEffect(() => {
    if (!doctorId) return;
    pushParams({ doctor: doctorId });
    setSessions(null);
    api.sessions(doctorId).then((out) => setSessions(out.sessions));
  }, [doctorId]);

  useEffect(() => {
    if (!sessionId) {
      setDetail(null);
      return;
    }
    pushParams({ session: sessionId });
    setDetailError(null);
    api
      .session(sessionId)
      .then(setDetail)
      .catch((e: unknown) => setDetailError(e instanceof ApiError ? `${e.status}` : "network error"));
  }, [sessionId]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>PreDoc — Doctor view</h1>
        <span className="hospital-tag">{hospitalSlug}</span>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <label className="doctor-picker">
            Doctor
            <select value={doctorId ?? ""} onChange={(e) => setDoctorId(e.target.value)}>
              {doctors?.map((d) => (
                <option key={d.doctor_id} value={d.doctor_id}>
                  {d.full_name} — {d.department}
                </option>
              ))}
            </select>
          </label>
          {doctorsError && <p className="error">Couldn't load doctors ({doctorsError}).</p>}

          {/* The token is what the patient is holding and what the desk calls out, so it is the
              fastest way in — faster than scanning a list of names for the right one. */}
          <form
            className="token-lookup"
            onSubmit={(e) => {
              e.preventDefault();
              if (!doctorId) return;
              const hit = api.byToken(doctorId, tokenQuery);
              setTokenMiss(!hit);
              if (hit) {
                setSessionId(hit.session_id);
                setTokenQuery("");
              }
            }}
          >
            <label htmlFor="token-input">Open by token</label>
            <div className="token-lookup-row">
              <input
                id="token-input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 001"
                value={tokenQuery}
                onChange={(e) => {
                  setTokenQuery(e.target.value);
                  setTokenMiss(false);
                }}
                data-testid="token-input"
              />
              <button type="submit" data-testid="token-go">Open</button>
            </div>
            {tokenMiss && (
              <p className="error" data-testid="token-miss">
                No completed intake with token {tokenQuery.trim()} for this doctor today.
              </p>
            )}
          </form>

          <div className="session-list">
            {sessions === null && <p className="muted">Loading…</p>}
            {sessions?.length === 0 && (
              <p className="muted">
                No completed intakes yet for this doctor. Finish one in the patient view and it
                appears here — both run in this browser, so nothing is shared between devices.
              </p>
            )}
            {sessions?.map((s) => (
              <button
                key={s.session_id}
                className={`session-card ${s.session_id === sessionId ? "selected" : ""} ${s.urgent ? "urgent" : ""}`}
                onClick={() => setSessionId(s.session_id)}
              >
                <span className="session-card-token">Token {s.token ?? "—"}</span>
                <span className="session-card-name">{s.patient_name ?? "(no name)"}</span>
                <span className="session-card-meta">
                  {formatAge(s.patient_age)} · {s.patient_sex ?? "—"}
                </span>
                {s.urgent && <span className="urgent-dot" title="Patient reported feeling very unwell" />}
              </button>
            ))}
          </div>
        </aside>

        <main className="main">
          {detailError && <p className="error">Couldn't load this session ({detailError}).</p>}
          {!detail && !detailError && <p className="muted placeholder">Select a patient on the left.</p>}
          {detail && <SessionDetail detail={detail} />}
        </main>
      </div>

      <footer className="disclaimer">
        PreDoc does not diagnose. This is patient-reported information, captured in the patient's own words, for
        the treating doctor's clinical judgement.
      </footer>
    </div>
  );
}
