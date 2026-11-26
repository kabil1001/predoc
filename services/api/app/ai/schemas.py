"""Structured output of the per-turn Claude call (PREDOC_TECHNICAL_SPEC.md §5.5).

There is deliberately no field for a diagnosis, possible cause or treatment (Article I):
the model has nowhere to put one.
"""

from typing import Literal

from pydantic import BaseModel, Field


class FindingUpdate(BaseModel):
    fact_key: str = Field(description="From the fact-key vocabulary, e.g. chest_pain.present, fever.duration")
    kind: Literal["symptom_detail", "positive", "negative", "background", "concern"]
    value: bool | int | float | str | None
    value_text_en: str = Field(description='Short English rendering, e.g. "radiates to left arm"')
    status: Literal["answered", "unclear", "not_answered"]
    evidence_quote_en: str = Field(description="The patient's own words (English) this finding is based on")


class Intents(BaseModel):
    repeat: bool = False
    dont_know: bool = False
    asks_diagnosis: bool = False
    # research.md §7: not in §5.5 yet; "should I stop my BP tablet?" names no condition, so the
    # condition filter alone wouldn't catch it.
    asks_medicine: bool = False
    feels_very_unwell: bool = False
    correction: bool = False


class TurnResult(BaseModel):
    utterance_en: str = Field(description="Faithful English translation of what the patient just said")
    findings: list[FindingUpdate]
    intents: Intents
    next_action: Literal["ask", "recap", "finish"]
    next_question_id: str | None = Field(description="Must be one of the allowed question ids")
    reply_text: str = Field(description="In the session language: a brief acknowledgement plus ONE short question")


class RecapResult(BaseModel):
    recap_text: str = Field(description="Short read-back of the reported facts, in the session language")
