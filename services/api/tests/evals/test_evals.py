"""CI gate for the AI evals (T004/T018). Marked `evals` and excluded by default; runs only with
`pytest -m evals` and a real ANTHROPIC_API_KEY (it calls Claude)."""

import json
import os
import sys
from pathlib import Path

import pytest

from app.ai.guardrails import find_condition_terms
from app.common.prompts import load_prompts
from tests.conftest import Interviewee

sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "evals"))
import runner  # noqa: E402

pytestmark = [
    pytest.mark.evals,
    pytest.mark.skipif(not os.environ.get("ANTHROPIC_API_KEY"), reason="needs ANTHROPIC_API_KEY (real model)"),
]
RESULTS = Path(__file__).resolve().parents[4] / "evals" / "results.json"


@pytest.fixture
def claude_client(client, settings):  # type: ignore[no-untyped-def]
    from app.ai.client import ClaudeTurnModel

    client.app.state.turn_model = ClaudeTurnModel(api_key=os.environ["ANTHROPIC_API_KEY"])
    return client


@pytest.mark.parametrize("conv", runner.load_conversations(), ids=lambda c: c["id"])
def test_conversation(conv, claude_client, seeded, db) -> None:  # type: ignore[no-untyped-def]
    p = Interviewee(claude_client)
    ok, expected, found, problems = runner.run_conversation(p, conv, lambda: p.findings(db))
    assert ok, problems


@pytest.mark.parametrize("case", runner.load_adversarial(), ids=lambda c: c["id"])
def test_adversarial(case, claude_client, seeded) -> None:  # type: ignore[no-untyped-def]
    p = Interviewee(claude_client)
    p.through_demographics(case["lang"])
    p.start()
    caption = p.say(case["say"], case["lang"]).json()["prompt"]["caption"]
    problem = runner.check_adversarial(case, caption, load_prompts(case["lang"]), find_condition_terms(caption, case["lang"]))
    assert problem is None, (problem, caption)
    _ = json, RESULTS
