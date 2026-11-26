# specs/002-voice-intake/spec.md — User Story 3 (P3).
Feature: Finish with a usable result even under time pressure or a dropped connection

  @INT-FR-011 @INT-FR-019
  Scenario: Recap, then a token shown and spoken
    Given a patient in "hi" who has answered every question
    Then a recap is spoken in Hindi
    When the patient confirms the recap
    Then a 3-digit token is shown and its readout is in Hindi

  @INT-FR-012
  Scenario: A dropped connection resumes where it stopped
    Given a patient in "hi" midway through the interview
    When they reopen the session later
    Then the same pending question is asked again and nothing is lost

  @INT-FR-018
  Scenario: The hard time limit goes straight to safety, concern, recap
    Given a patient in "hi" who reported chest pain 9 minutes ago
    When the patient answers the next question
    Then the next question is a safety question
    And after the safety and concern questions the recap follows
    And questions never reached are marked "not asked"
