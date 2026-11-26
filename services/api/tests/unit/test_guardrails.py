"""T023 guardrails (PREDOC_TECHNICAL_SPEC.md §5.3): condition filter, script check."""

from app.ai.guardrails import find_condition_terms, in_session_script, reply_is_safe


def test_condition_names_blocked() -> None:
    assert not reply_is_safe("यह शायद हार्ट अटैक है। क्या पसीना आता है?", "hi", "")
    assert not reply_is_safe("This could be dengue. Since when?", "en", "")
    assert find_condition_terms("Maybe a viral fever", "en") == {"viral fever"}


def test_doctors_own_wording_is_allowed() -> None:
    q = "क्या आपको कभी हार्ट अटैक या लकवा हुआ है?"
    assert reply_is_safe("ठीक है। क्या आपको कभी हार्ट अटैक या लकवा हुआ है?", "hi", q)


def test_plain_question_is_safe() -> None:
    assert reply_is_safe("समझ गया। क्या दर्द के साथ पसीना आता है?", "hi", "")
    assert reply_is_safe("Okay. Do you feel short of breath?", "en", "")


def test_symptom_words_are_not_conditions() -> None:
    assert find_condition_terms("Do you have fever or chest pain?", "en") == set()


def test_reply_must_be_in_session_script() -> None:
    assert in_session_script("க்யா", "ta") is True
    assert not reply_is_safe("Since when do you have the fever?", "hi", "")  # English reply in a Hindi session
    assert not reply_is_safe("", "en", "")
