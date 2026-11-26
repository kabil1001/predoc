# specs/001-qr-entry-consent/spec.md — User Story 2 (P2).
Feature: Choose the doctor you're visiting

  Background:
    Given a patient who has consented

  @ENT-FR-012 @ENT-FR-014 @ENT-FR-015
  Scenario: Typed partial-name search finds and confirms a doctor
    When they type "meh" into the search box
    Then a "Dr. Rajesh Mehta · General Medicine · Room 14" entry is shown
    And confirming it links the session to that doctor and their published question set

  @ENT-FR-013 @ENT-FR-014
  Scenario: Spoken doctor name returns ranked matches and requires confirmation
    When they say "Rao madam"
    Then the closest matching doctors are shown, best first, with "Dr. Anita Rao" first
    And the session is not linked to any doctor until they confirm
    And confirming the best match links the session to "Dr. Anita Rao"

  @ENT-FR-016
  Scenario: "I don't know" directs the patient to the registration desk
    When they choose "I don't know"
    Then they are told to ask at the registration desk and scan again
    And the session does not advance to doctor selection

  @ENT-FR-016
  Scenario: Only active, visible doctors with a published set, sorted by name
    When the doctor list is built
    Then it contains exactly "Dr. Anita Rao, Dr. Farah Khan, Dr. Rajesh Mehta" in that order

  @ENT-FR-017
  Scenario: No eligible doctors gives the same dead-end as "I don't know"
    Given no doctor at the hospital is eligible
    When the doctor list is built
    Then the eligible-doctor count is zero
    And they are told to ask at the registration desk and scan again

  @SC-002
  Scenario Outline: Doctor selection succeeds with no staff help in <lang>
    Given the session language is "<lang>"
    When they select a doctor by typing and, separately, by voice saying "<spoken>"
    Then both reach a confirmed doctor selection with zero staff-assist events

    Examples:
      | lang | spoken        |
      | hi   | मेहता जी      |
      | en   | Doctor Mehta  |
      | ta   | மேத்தா டாக்டர் |
      | bn   | মেহতা ডাক্তার  |
      | mr   | Mehta saheb   |
