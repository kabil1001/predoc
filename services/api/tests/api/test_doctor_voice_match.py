"""Contract: POST /sessions/{id}/doctors/voice-match (FR-013, SC-004)."""

from pathlib import Path

import pytest
import yaml

from tests.conftest import DOCTOR_NAMES, Patient, stt

VARIANTS = yaml.safe_load((Path(__file__).parents[1] / "fixtures" / "doctor_name_variants.yaml").read_text("utf-8"))
CASES = [(code, v["text"], v["lang"]) for code, vs in VARIANTS.items() for v in vs]


def test_fixture_has_five_variants_per_eligible_doctor() -> None:
    assert set(VARIANTS) == {"DR-0001", "DR-0002", "DR-0003"}
    assert all(len(v) >= 5 for v in VARIANTS.values())


@pytest.mark.parametrize("code,spoken,lang", CASES)
def test_variant_surfaces_intended_doctor_in_top_3(patient: Patient, code: str, spoken: str, lang: str) -> None:
    patient.through_consent(lang)
    r = patient.post("/doctors/voice-match", files={"audio": ("a.webm", stt(spoken, lang), "audio/webm")})
    assert r.status_code == 200
    matches = r.json()["matches"]
    assert len(matches) <= 3
    assert DOCTOR_NAMES[code] in [m["full_name"] for m in matches], (spoken, matches)
    assert set(matches[0]) == {"doctor_id", "full_name", "department", "room_no", "score"}


def test_no_good_match_returns_empty(patient: Patient) -> None:
    patient.through_consent()
    r = patient.post("/doctors/voice-match", files={"audio": ("a.webm", stt("Sharma ji"), "audio/webm")})
    assert r.json() == {"matches": []}


def test_never_matches_ineligible_doctors(patient: Patient) -> None:
    patient.through_consent()
    for spoken in ("Iyer doctor", "Priya Nair", "Vikram Singh"):
        r = patient.post("/doctors/voice-match", files={"audio": ("a.webm", stt(spoken), "audio/webm")})
        names = [m["full_name"] for m in r.json()["matches"]]
        assert not {"Dr. Suresh Iyer", "Dr. Priya Nair", "Dr. Vikram Singh"} & set(names)
