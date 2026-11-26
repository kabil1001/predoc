# Native-speaker review — patient-facing text (T072, PREDOC_TECHNICAL_SPEC.md §16)

English and Hindi are master text (PREDOC_PROTOTYPE_BUILDER_PROMPT.md §2). The other nine
languages were machine-drafted in simple spoken style and **must be reviewed by a native speaker
(hospital staff) before real patients use them.** Correct the files directly; no code changes needed.

Files to review per language:
- `seed/prompts/<lang>.json` — fixed lines (consent text, safety line, recap/token, tap labels)
- `seed/starter-sets/general-medicine.yaml` — the 15 starter questions (`text.<lang>`)
- `seed/guardrails/condition-terms.yaml` — condition names that must never appear in PreDoc's replies
- `seed/guardrails/control-phrases.yaml` — "repeat" / "I don't know"

Check for: plain everyday words (not formal/literary), correct consent meaning (AI outside India,
no training, 6-month deletion, only the chosen doctor sees it), common English words kept (BP,
sugar, tablet), and no medical judgement in any line.

| Language | Reviewer | Date | Prompts | Questions | Condition terms | Control phrases | Notes |
|---|---|---|---|---|---|---|---|
| bn | | | ☐ | ☐ | ☐ | ☐ | |
| mr | | | ☐ | ☐ | ☐ | ☐ | |
| te | | | ☐ | ☐ | ☐ | ☐ | |
| ta | | | ☐ | ☐ | ☐ | ☐ | |
| gu | | | ☐ | ☐ | ☐ | ☐ | |
| kn | | | ☐ | ☐ | ☐ | ☐ | |
| ml | | | ☐ | ☐ | ☐ | ☐ | |
| pa | | | ☐ | ☐ | ☐ | ☐ | |
| od | | | ☐ | ☐ | ☐ | ☐ | |
