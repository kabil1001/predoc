# specs/002-voice-intake/spec.md — User Story 2 (P2).
Feature: Capture the structured detail and pertinent negatives a doctor needs

  Background:
    Given a patient in "hi" who has started the interview

  @INT-FR-004
  Scenario: A duration already stated is not asked again
    When the patient says "do din se bukhar hai"
    Then the fever duration is recorded from the opening sentence
    And the duration question for fever is never asked

  @INT-FR-015
  Scenario: "No" to a pertinent-negative question is a negative finding
    Given the patient has reported chest pain and answered its follow-ups
    When they are asked about sweating and say "nahi"
    Then a negative finding for sweating is recorded, linked to that answer

  @INT-FR-017
  Scenario: The concern answer is recorded in the patient's words
    Given the interview has reached the concern question
    When the patient answers the concern question
    Then it is recorded as a concern finding, translated, and linked to that turn

  @INT-FR-003
  Scenario: An off-topic symptom is captured and the pending question asked again
    Given the patient has reported a fever and is asked how long
    When the patient instead says "aur mujhe chakkar bhi aate hain"
    Then dizziness is recorded
    And the fever duration question is asked again
