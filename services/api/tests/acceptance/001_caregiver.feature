# specs/001-qr-entry-consent/spec.md — User Story 3 (P3).
Feature: Someone else answers, or consent can't be given directly

  @ENT-FR-006 @ENT-FR-007
  Scenario: A parent consents and answers for a child
    Given a session in "hi"
    When the speaker says they are speaking for their young child as "mother"
    And the parent gives consent
    Then the intake continues with questions about the child
    And the record shows "Answered by: mother"

  @ENT-FR-007 @SC-003
  Scenario: No one can consent for the patient
    Given a session in "hi"
    When the patient cannot answer for themselves and no family member is present
    Then they are told to see the doctor as usual
    And nothing about the patient is collected

  @ENT-FR-007 @SC-003
  Scenario: A minor answering for themselves is stopped at age
    Given a session in "en" where the patient answers for themselves and consents
    When they give an age of 15
    Then they are told a parent or guardian must answer
    And nothing about the patient is collected
