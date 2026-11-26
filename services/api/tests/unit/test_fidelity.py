"""T024 fidelity check (research.md §3): numbers, durations and drug names survive translation."""

import pytest

from app.ai.guardrails import check_fidelity


@pytest.mark.parametrize("original,english", [
    ("teen din se bukhar hai", "I have had fever for three days"),
    ("तीन दिन से बुखार है", "Fever for 3 days"),
    ("2 hafte se khansi, crocin le raha hoon", "Cough for 2 weeks, I am taking crocin"),
    ("seene mein dard hai", "I have chest pain"),
    ("haan", "yes"),
    ("dard 7 hai", "The pain is 7"),
])
def test_faithful(original: str, english: str) -> None:
    assert check_fidelity(original, english, "hi").ok


def test_english_session_words_are_not_hindi_numbers() -> None:
    assert check_fidelity("the one on the left hurts, do you need more?", "the one on the left hurts, do you need more?", "en").ok


@pytest.mark.parametrize("original,english,reason", [
    ("teen din se bukhar hai", "Fever for four days", "numbers"),
    ("2 hafte se khansi", "Cough for 2 days", "duration_units"),
    ("crocin le raha hoon", "I take paracetamol", "drug_names"),
    ("bukhar hai", "Fever since 5 days", "numbers"),
    ("metformin aur amlodipine", "I take metformin", "drug_names"),
])
def test_mismatch_flagged(original: str, english: str, reason: str) -> None:
    result = check_fidelity(original, english)
    assert not result.ok and reason in result.reasons
