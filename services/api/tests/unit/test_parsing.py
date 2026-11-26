"""Spoken-answer parsers for the scripted steps (research.md §6; PREDOC_PROTOTYPE_BUILDER_PROMPT.md §3)."""

import pytest

from app.intake.parsing import parse_age, parse_name, parse_sex, parse_speaker, parse_yes_no


@pytest.mark.parametrize("text,expected", [
    ("Bawan saal", 52), ("बावन साल", 52), ("fifty two", 52), ("Fifty-two years", 52), ("52", 52),
    ("Paanch mahine ka hai", 0.42), ("5 months", 0.42), ("dedh saal", 1.5), ("डेढ़ साल", 1.5),
    ("main 34 saal ka hoon", 34), ("৫২", 52), ("௫௨ வயது", 52), ("seventy", 70), ("sau", 100),
    ("pachpan", 55), ("chhiyasi", 86), ("sattar saal", 70),
])
def test_parse_age(text: str, expected: float) -> None:
    assert parse_age(text) == expected


@pytest.mark.parametrize("text", ["", "pata nahi", "hmm", "200 saal"])
def test_parse_age_unclear(text: str) -> None:
    assert parse_age(text) is None


@pytest.mark.parametrize("text,expected", [
    ("Haan", True), ("theek hai", True), ("Ok", True), ("ji", True), ("हाँ", True), ("ஆம்", True),
    ("Nahi", False), ("No", False), ("mat karo", False), ("नहीं", False), ("ಇಲ್ಲ", False),
    ("haan nahi", None), ("hmm", None),
])
def test_parse_yes_no(text: str, expected: bool | None) -> None:
    assert parse_yes_no(text) is expected


@pytest.mark.parametrize("text,expected", [
    ("Main khud", ("patient", None)), ("myself", ("patient", None)),
    ("Mere bete ke liye", ("caregiver", "son")), ("Maa ke liye", ("caregiver", "mother")),
    ("For my father", ("caregiver", "father")), ("मेरी बेटी के लिए", ("caregiver", "daughter")),
    ("என் அம்மா", ("caregiver", "mother")), ("hmm", None),
])
def test_parse_speaker(text: str, expected: tuple | None) -> None:
    assert parse_speaker(text) == expected


@pytest.mark.parametrize("text,expected", [
    ("purush", "male"), ("Male", "male"), ("महिला", "female"), ("ladki hai", "female"), ("பெண்", "female"),
    ("hmm", None),
])
def test_parse_sex(text: str, expected: str | None) -> None:
    assert parse_sex(text) == expected


def test_parse_name_strips_filler() -> None:
    assert parse_name("Mera naam Ramesh Kumar hai") == "Ramesh Kumar"
    assert parse_name("my name is anita") == "Anita"
    assert parse_name("मेरा नाम रमेश है") == "रमेश"
