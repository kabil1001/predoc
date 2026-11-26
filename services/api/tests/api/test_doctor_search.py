"""Contract: GET /sessions/{id}/doctors?q= (FR-012, FR-016, FR-017)."""

from tests.conftest import Patient


def test_list_shape_and_filtering(patient: Patient) -> None:
    patient.through_consent()
    body = patient.get("/doctors").json()
    assert set(body) == {"doctors", "sorted_by", "eligible_count"}
    assert body["eligible_count"] == 3
    d = body["doctors"][0]
    assert set(d) == {"doctor_id", "full_name", "department", "room_no"}
    names = {x["full_name"] for x in body["doctors"]}
    assert not names & {"Dr. Suresh Iyer", "Dr. Priya Nair", "Dr. Vikram Singh"}  # inactive/unpublished/hidden


def test_search_by_name_or_department(patient: Patient) -> None:
    patient.through_consent()
    assert [d["full_name"] for d in patient.get("/doctors", params={"q": "khan"}).json()["doctors"]] == ["Dr. Farah Khan"]
    assert len(patient.get("/doctors", params={"q": "general"}).json()["doctors"]) == 3
    no_hits = patient.get("/doctors", params={"q": "zzz"}).json()
    assert no_hits["doctors"] == [] and no_hits["eligible_count"] == 3  # "no matches" ≠ "no doctors"


def test_requires_consent(patient: Patient) -> None:
    patient.scan()
    assert patient.get("/doctors").status_code == 409
