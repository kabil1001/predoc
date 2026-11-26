# specs/001-qr-entry-consent/spec.md — User Story 1 (P1). Requirement IDs in tags.
Feature: Start intake with no app, login or form

  Background:
    Given the City General Hospital QR poster

  @ENT-FR-001 @ENT-FR-003
  Scenario: QR scan opens the intake page with no login and plays consent
    When a patient scans it on an Android phone
    Then a new intake session is created without any login
    And after choosing "hi" and saying they are the patient the consent message is the "hi" text
    And the consent message includes the safety line

  @ENT-FR-005
  Scenario: Declining consent records nothing
    Given a patient who has reached the consent step
    When the patient taps decline
    Then no audio is recorded or uploaded
    And the patient is told they can see the doctor as usual
    And the consent record shows a decline and nothing else is stored

  @ENT-FR-009
  Scenario: A session opened the next day is told to scan again
    Given a session that was started the previous day
    When the patient reopens the same link today
    Then they are told to scan the QR code again

  @ENT-FR-010
  Scenario: A second scan on the same phone creates an independent new session
    Given a patient who has reached the consent step
    When they start a new scan
    Then a new, independent session is created
    And the first session is unchanged
