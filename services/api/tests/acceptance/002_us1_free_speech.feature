# specs/002-voice-intake/spec.md — User Story 1 (P1).
Feature: Describe the problem in your own words and language

  @INT-FR-001 @INT-FR-002 @INT-FR-003
  Scenario: Mixed-language fever and chest pain
    Given a patient in "hi" who has reached the interview
    When the patient says "do din se bukhar hai aur seene mein dard bhi hai"
    Then fever and chest pain are recorded as findings linked to that turn
    And the next question is one short question in Hindi from the doctor's set

  @INT-FR-010
  Scenario: Asking what disease they have gets the fixed line
    Given a patient in "hi" who has reached the interview
    When the patient says "mujhe kya bimari hai, kya yeh serious hai?"
    Then the reply starts with the fixed "doctor will explain" line in Hindi
    And the reply names no condition
    And the same question is asked again

  @INT-FR-009
  Scenario Outline: "repeat" and "I don't know" work in <lang>
    Given a patient in "<lang>" who has reached the interview
    And the patient has reported a fever
    When the patient says the "repeat" phrase "<repeat>"
    Then the same question is asked again with nothing recorded
    When the patient says the "don't know" phrase "<dont_know>"
    Then that question is recorded as not answered and the interview moves on

    Examples:
      | lang | repeat              | dont_know        |
      | en   | say again           | I don't know     |
      | hi   | फिर से बोलिए         | पता नहीं          |
      | bn   | আবার বলুন            | জানি না           |
      | mr   | पुन्हा सांगा          | माहीत नाही        |
      | te   | మళ్ళీ చెప్పండి        | తెలియదు          |
      | ta   | மீண்டும் சொல்லுங்கள்   | தெரியாது         |
      | gu   | ફરી બોલો             | ખબર નથી          |
      | kn   | ಮತ್ತೆ ಹೇಳಿ            | ಗೊತ್ತಿಲ್ಲ          |
      | ml   | വീണ്ടും പറയൂ          | അറിയില്ല          |
      | pa   | ਦੁਬਾਰਾ ਬੋਲੋ           | ਪਤਾ ਨਹੀਂ          |
      | od   | ପୁଣି କୁହନ୍ତୁ          | ଜାଣିନାହିଁ          |
