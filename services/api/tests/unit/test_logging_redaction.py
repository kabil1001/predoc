"""No patient data in logs (Constitution Article V, T056): run a whole entry flow, including
search terms and spoken audio, and check nothing identifying reaches the log output."""

import json
import logging

from app.common.logging import JsonFormatter
from tests.conftest import Patient, stt

# Distinctive values only: a short number like an age would also match timings such as duration_ms.
SECRETS = ["Ramesh Kumar", "Mehta", "meh", "Mere bete", "haan theek", "Zyxwv"]


def test_flow_logs_contain_no_patient_data(patient: Patient, caplog) -> None:  # type: ignore[no-untyped-def]
    caplog.set_level(logging.INFO)
    patient.scan()
    patient.choose_language("hi")
    patient.post("/speaker", files={"audio": ("a.webm", stt("Mere bete ke liye"), "audio/webm")})
    patient.post("/consent", data={"given": "true", "method": "voice"},
                 files={"audio": ("c.webm", stt("haan theek hai"), "audio/webm")})
    patient.get("/doctors", params={"q": "meh"})
    patient.pick_doctor("DR-0002")
    patient.post("/demographics", json={"name": "Ramesh Kumar Zyxwv", "age": 52, "sex": "male"})

    formatter = JsonFormatter()
    lines = [formatter.format(r) for r in caplog.records]
    assert any('"event": "funnel"' in line for line in lines)
    assert any('"route": "/api/p/sessions/{session_id}/doctors"' in line for line in lines)
    blob = "\n".join(lines)
    for secret in SECRETS + [patient.id, patient.headers["X-Session-Token"]]:
        leaking = [(r.name, r.threadName, r.getMessage()[:80]) for r in caplog.records if secret in formatter.format(r)]
        assert secret not in blob, (secret, leaking)
    for line in lines:
        assert set(json.loads(line)) <= {"ts", "level", "logger", "msg", "event", "method", "route", "status",
                                          "duration_ms", "session_status", "count", "stage", "exc_type"}


def test_formatter_drops_unknown_fields() -> None:
    record = logging.LogRecord("predoc", logging.INFO, __file__, 1, "x", None, None)
    record.fields = {"event": "x", "patient_name": "Ramesh", "stage": "STARTED"}  # type: ignore[attr-defined]
    out = json.loads(JsonFormatter().format(record))
    assert "patient_name" not in out and out["stage"] == "STARTED"
