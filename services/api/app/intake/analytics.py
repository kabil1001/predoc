"""Intake funnel events for SC-001 (≥85% of consenting patients reach the interview).

Events carry only the stage name: no session id, name, language or doctor (Article V). CloudWatch
metric filters count `event=funnel` by `stage` (PREDOC_TECHNICAL_SPEC.md §13).
"""

import enum

from app.common.logging import log_event


class FunnelStage(enum.StrEnum):
    STARTED = "STARTED"
    CONSENTED = "CONSENTED"
    DECLINED = "DECLINED"
    NO_CAREGIVER = "NO_CAREGIVER"
    DOCTOR_SELECT = "DOCTOR_SELECT"
    NEEDS_GUARDIAN = "NEEDS_GUARDIAN"
    DEMOGRAPHICS = "DEMOGRAPHICS"
    INTERVIEW = "INTERVIEW"
    RECAP = "RECAP"
    COMPLETE = "COMPLETE"


def record_funnel(stage: FunnelStage) -> None:
    log_event("funnel", stage=stage.value)
