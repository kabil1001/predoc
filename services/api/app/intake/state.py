"""Pre-interview state machine (specs/001-qr-entry-consent/data-model.md).

Each status names the last step completed. `require` guards an endpoint to the states it may
run from; `NEXT_PROMPT` tells the patient app which fixed prompt to play next on resume.
"""

from fastapi import HTTPException, status

from app.intake.models import IntakeSession, SessionStatus

S = SessionStatus

NEXT_PROMPT: dict[str, str] = {
    S.STARTED: "welcome",
    S.LANGUAGE: "speaker_question",
    S.SPEAKER_ROLE: "consent",
    S.CONSENT: "doctor_question",
    S.DOCTOR_SELECT: "name_question",
    S.DEMOGRAPHICS: "ready_for_interview",
    S.DECLINED: "see_doctor_as_usual",
    S.EXPIRED: "session_expired",
    S.INTERVIEW: "interview",
    S.RECAP: "recap",
    S.COMPLETE: "token",
    S.ABANDONED: "session_ended",
}

# States in which the patient has consented (Article IV gate for anything mic-dependent).
CONSENTED = {S.CONSENT, S.DOCTOR_SELECT, S.DEMOGRAPHICS}
PRE_CONSENT = {S.STARTED, S.LANGUAGE, S.SPEAKER_ROLE}


def require(session: IntakeSession, allowed: set[SessionStatus], action: str) -> None:
    if session.status not in allowed:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {"error": "wrong_state", "action": action, "status": session.status},
        )


def next_prompt(session: IntakeSession) -> str:
    return NEXT_PROMPT.get(session.status, "ready_for_interview")
