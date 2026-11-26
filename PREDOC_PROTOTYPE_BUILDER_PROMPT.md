# PreDoc — Prompt for an AI App Builder

> **What this is:** a ready-to-paste prompt for an AI app builder (Lovable, Bolt, v0, Replit Agent or similar) to build a **working clickable prototype** of PreDoc.
> **How to use:** copy everything below the line into the builder. It is written so that two builders should produce nearly the same prototype: the screens, exact spoken lines, data and error handling are all specified.
> **Source specs:** `PREDOC_DEVELOPMENT_OBJECTIVE.md` (what) and `PREDOC_TECHNICAL_SPEC.md` (how). The prototype keeps their behaviour but simplifies the tech.

---

## PROMPT — copy from here

Build a working web prototype called **PreDoc**. It is a voice-based pre-consultation assistant for crowded outpatient clinics (OPDs) in India. While patients wait in the queue, they scan a QR code, talk to PreDoc in **their own language (English or any of 10 major Indian languages, including mixed speech like Hinglish or Tanglish)**, and answer the questions a nurse would ask. When the patient walks in, the doctor sees a one-screen **English** summary with red flags at the top.

**PreDoc never diagnoses.** It collects symptoms and history, highlights danger signs, and leaves every decision to the doctor.

Build **one web app with two parts**:
- **Patient app** at `/p/{hospitalSlug}`. Mobile-first, voice-first.
- **Doctor app** at `/d`. Desktop and phone, login required.

---

### 1. The Users

**Patients (and family members speaking for them)**
- Daily-wage workers, farmers, elderly people, parents with children. Many have limited reading ability. Assume the patient **cannot read** the screen: every step must work by listening and speaking alone. Text on screen is only a helper.
- They use cheap Android phones (sometimes iPhones) on a weak 4G connection, in a **noisy waiting hall**: crowds, announcements, children, fans.
- **Languages: 11 supported in the prototype.**

  | Code | Language | Name shown to patient | Speech locale |
  |---|---|---|---|
  | `en` | English (Indian) | English | `en-IN` |
  | `hi` | Hindi | हिंदी | `hi-IN` |
  | `bn` | Bengali | বাংলা | `bn-IN` |
  | `mr` | Marathi | मराठी | `mr-IN` |
  | `te` | Telugu | తెలుగు | `te-IN` |
  | `ta` | Tamil | தமிழ் | `ta-IN` |
  | `gu` | Gujarati | ગુજરાતી | `gu-IN` |
  | `kn` | Kannada | ಕನ್ನಡ | `kn-IN` |
  | `ml` | Malayalam | മലയാളം | `ml-IN` |
  | `pa` | Punjabi | ਪੰਜਾਬੀ | `pa-IN` |
  | `od` | Odia | ଓଡ଼ିଆ | `or-IN` |

  Expect:
  - **Mixing with English** in one sentence. This is normal, not an error:
    - Hinglish: *"Mujhe 3 days se fever hai aur chest mein pain ho raha hai."*
    - Tanglish: *"Enakku 3 days-aa fever irukku, chest-la pain."*
    - Bengali-English: *"Amar 2 din dhore fever, buke pain hocche."*
    - Similar mixing in Telugu, Kannada, Marathi and the rest.
  - **Mixing two Indian languages**, e.g. Hindi words in Marathi, or Urdu words in Hindi.
  - **Regional accents and dialects** within each language: Bhojpuri, Haryanvi or Rajasthani Hindi; Madurai or Kongu Tamil; Telangana or coastal Telugu; Sylheti-influenced Bengali. Also Indian English with any of these accents.
  - **Everyday words instead of medical words:** *bukhar / taap / jwar* (fever), *chhati / seena* (chest), *saans phoolna* (breathlessness), *chakkar* (dizziness), *ulti* (vomiting), *dast / loose motion* (diarrhoea), *sugar* (diabetes), *BP* (blood pressure), *goli* (tablet).
  - **Vague time words:** *parson se* (since the day before yesterday), *ek hafte se* (for a week), *kal raat se* (since last night), *kaafi din se* (for many days).
- A **family member** often speaks for the patient (a mother for a child, a son for an elderly parent).

**Doctors**
- OPD doctors seeing 100+ patients a day. They read **English**.
- Each doctor has their own login (Doctor ID + password), their own question list and their own red-flag rules.
- They want to understand a patient in about 10 seconds.

---

### 2. Seed Data (Create This on First Run)

**Hospital**
- Name: `City General Hospital`, slug: `city-general`, hospital sign-up code: `CGH-2026`.
- `languages`: all 11 codes above. `local_language`: `hi`, which the admin can change (e.g. `ta` for a Chennai hospital). The local language decides the greeting order in Step 1.

**Translations of fixed text**
- The tables below give every spoken line in **English and Hindi**. These are the master versions.
- At seed time, generate the same lines in the **other 9 languages** with the LLM, in simple spoken style (not formal or literary). Keep these unchanged: numbers, the token, doctor names, drug names, and common English words patients use (BP, sugar, tablet).
- Store all lines in a strings file per language (`/i18n/{code}.json`). Mark each generated line `needs_review: true` and show a "translations under review" badge on the admin `/qr` page. A native speaker can later correct the file without changing code.

**Doctors** (all General Medicine, password `demo1234`):

| Doctor ID | Name | Room |
|---|---|---|
| DR-0001 | Dr. Anita Rao | 12 |
| DR-0002 | Dr. Rajesh Mehta | 14 |
| DR-0003 | Dr. Farah Khan | 15 |

Each doctor starts with **their own copy** of the General Medicine question set and red-flag rules below. Question text is stored in English, with translations into all 11 languages generated the same way as the fixed text.

**General Medicine question set** (asked in this priority order; skip any already answered):

| # | Fact key | Group | English | Hindi |
|---|---|---|---|---|
| Q1 | `chief_complaint` | Opening | "Please tell me what problem brings you here today." | "बताइए, आज आप किस तकलीफ़ के लिए आए हैं?" |
| Q2 | `<symptom>.duration` | Symptom follow-up | "Since when have you had this?" | "यह तकलीफ़ कब से है?" |
| Q3 | `<symptom>.severity` | Symptom follow-up | "How bad is it, from 0 to 10? 10 is the worst." | "0 से 10 में कितना ज़्यादा है? 10 मतलब सबसे ज़्यादा।" |
| Q4 | `chest_pain.radiation` | Follow-up (only if chest pain) | "Does the pain go to your arm, jaw or back?" | "क्या दर्द हाथ, जबड़े या पीठ की तरफ़ जाता है?" |
| Q5 | `sweating.present` | Related symptom (chest pain) | "Are you sweating with the pain?" | "क्या दर्द के साथ पसीना आता है?" |
| Q6 | `breathlessness.present` | Related symptom (chest pain, cough, fever) | "Do you feel short of breath?" | "क्या साँस फूलती है?" |
| Q7 | `fever.temperature_known` | Follow-up (only if fever) | "Did you check the fever? How high was it?" | "क्या बुखार नापा था? कितना था?" |
| Q8 | `medicines.current` | **Safety (locked)** | "Are you taking any medicines right now?" | "क्या आप अभी कोई दवा ले रहे हैं?" |
| Q9 | `allergy.drug` | **Safety (locked)** | "Are you allergic to any medicine?" | "क्या किसी दवा से आपको एलर्जी है?" |
| Q10 | `pregnancy.current` | **Safety (locked)**, only women aged 12–50 | "Are you pregnant, or could you be?" | "क्या आप गर्भवती हैं, या हो सकती हैं?" |
| Q11 | `conditions.diabetes_bp` | Safety | "Do you have sugar or BP?" | "क्या आपको शुगर या बीपी है?" |
| Q12 | `history.heart_attack_stroke` | History | "Have you ever had a heart attack or stroke?" | "क्या आपको कभी हार्ट अटैक या लकवा हुआ है?" |
| Q13 | `history.surgery_admission` | History | "Have you had any operation or hospital stay before?" | "क्या पहले कभी ऑपरेशन हुआ या अस्पताल में भर्ती हुए?" |
| Q14 | `tobacco_alcohol` | History | "Do you smoke, chew tobacco or drink alcohol?" | "क्या आप बीड़ी-सिगरेट, तंबाकू या शराब लेते हैं?" |
| Q15 | `concern` | Concern | "What worries you most about this problem?" | "इस तकलीफ़ को लेकर आपको सबसे ज़्यादा किस बात की चिंता है?" |

**Red-flag rules** (evaluated by code after every answer, never by the AI alone):

| Type | Rule | Message shown to doctor |
|---|---|---|
| 🔴 Urgent | chest pain AND (radiates to arm/jaw OR sweating OR breathlessness) | Chest pain with spread / sweating / breathlessness |
| 🔴 Urgent | face drooping OR arm weakness OR slurred speech | Possible stroke signs reported (face/arm/speech) |
| 🔴 Urgent | heavy bleeding OR vomiting blood OR blood in stool | Heavy bleeding reported |
| 🔴 Urgent | fainting OR confusion | Fainting or confusion reported |
| 🔴 Urgent | patient age < 1 AND fever | Fever in an infant |
| 🔴 Urgent | thoughts of self-harm | Thoughts of self-harm reported |
| 🟠 History | previous heart attack/stroke AND chest pain | Previous heart attack/stroke with current chest pain |
| 🟠 History | age > 65 AND recent fall | Age over 65 with recent fall |
| 🟡 Safety | any drug allergy | Drug allergy: {drug} ({reaction}) |
| 🟡 Safety | takes blood thinner (warfarin, apixaban, clopidogrel, aspirin daily) | Takes blood thinner: {drug} |
| 🟡 Safety | pregnant | Pregnant |

The red-flag messages above are worded as **what the patient reported**, never as a diagnosis.

---

### 3. Patient App — The Voice Flow, Step by Step

**General rules for every step**
- PreDoc **speaks first** at every step (text-to-speech), and shows the same line as a large caption.
- One **big round mic button** fills the bottom third of the screen. Tap once to talk. Recording **stops automatically after 1.5 seconds of silence**, or after 30 seconds. While recording, the button pulses and shows a live sound-level ring.
- Every step also has **big tap buttons** as a fallback (yes / no / options).
- PreDoc speaks **one short question at a time**, slowly, in simple words.
- The **session language** is one of the 11 languages. PreDoc always replies in the session language, even if the patient mixes in English words. Common English words patients use (BP, sugar, tablet, X-ray, report) are kept as-is in replies.
- A small line is always visible at the top, in the session language: **"If you feel very unwell, tell the hospital staff now."** / **"अगर बहुत तबीयत खराब लगे, तो तुरंत अस्पताल के स्टाफ़ को बताइए।"**
- Progress is saved after every step. Reopening the link resumes where the patient stopped.

Below, **S:** is what PreDoc says. Lines are shown in Hindi / English; in other languages, use the same line from that language's strings file. **P:** shows examples of what patients say, and **→** is what happens.

#### Step 1 — Welcome & language
- **Screen:** hospital name, a large "🎤 Tap and speak" button, and a **grid of 11 language tiles**. Each tile shows the language name in its own script (table in §1) and has a speaker icon that says the name aloud. The hospital's local language, Hindi and English come first.
- **S:** a short greeting played in the **hospital's local language, then Hindi, then English** (skip duplicates). Hindi: "नमस्ते! मैं PreDoc हूँ। डॉक्टर से मिलने से पहले मैं आपकी तकलीफ़ समझने में मदद करूँगा। अपनी भाषा में बोलिए।" / English: "Hello! I'm PreDoc. I'll help understand your problem before you see the doctor. Speak in your own language."
- **P:** anything in any language, e.g. *"Haan bolo"*, *"Vanakkam"*, *"Namaskara"*, *"Hello"*, *"Doctor-ke dekhate eshechhi"*.
- **→** Detect the language from what they said, using the speech service's language identification across all 11 languages:
  - If they mixed English into an Indian language, the session language is the Indian language.
  - If confidence is low, or two languages are close (e.g. Hindi vs Marathi, Hindi vs Punjabi), **S** (in the top 2 candidate languages): "क्या आप हिंदी में बात करना चाहेंगे?" / "Would you like to speak in Marathi?" and highlight those tiles.
  - The patient can tap any tile at any time to change language.

#### Step 2 — Who is speaking
- **S:** "क्या आप खुद मरीज़ हैं, या किसी और के लिए बोल रहे हैं?" / "Are you the patient, or speaking for someone else?"
- **Buttons:** "मैं खुद / Myself" · "किसी और के लिए / For someone else"
- **P:** *"Main khud"*, *"Mere bete ke liye"*, *"Maa ke liye"*, *"For my father"*.
- **→** If for someone else, capture the relation (son, daughter, mother, father, husband, wife, other) and phrase every later question about **them**: "उन्हें / उनकी", "your father's…". The summary shows "Answered by: son".

#### Step 3 — Consent
- **S:** "आपकी बात डॉक्टर तक पहुँचाने के लिए मैं आपकी आवाज़ रिकॉर्ड करूँगा। सिर्फ़ आपके चुने हुए डॉक्टर ही इसे देखेंगे। बातचीत का लिखित हिस्सा एक AI सेवा भारत के बाहर पढ़ती है, जो इसे सीखने के लिए इस्तेमाल नहीं करती। सारा डेटा 6 महीने बाद मिटा दिया जाता है। क्या आप सहमत हैं? हाँ या नहीं बोलिए।"
  / "I'll record your voice to pass your details to the doctor. Only the doctor you choose will see it. The text of the conversation is read by an AI service outside India that doesn't use it for training. All data is deleted after 6 months. Do you agree? Say yes or no."
- **Buttons:** big green "हाँ / Yes", big grey "नहीं / No".
- **Microphone permission is requested only after Yes.** Until then, the yes/no is captured by tap, or by browser speech recognition without storing audio.
- **P:** *"Haan"*, *"Theek hai"*, *"Ok"*, *"Ji"* → yes. *"Nahi"*, *"No"*, *"Mat karo"* → no.
- **No → S:** "कोई बात नहीं। आप डॉक्टर से सामान्य तरीके से मिल सकते हैं।" / "No problem. You can see the doctor as usual." End the session. Nothing is stored except the "declined" record.

#### Step 4 — Choose the doctor
- **S:** "आप किस डॉक्टर से मिलने आए हैं? डॉक्टर का नाम बोलिए, या नीचे से चुनिए।" / "Which doctor are you here to see? Say the doctor's name, or choose below."
- **Screen:** a **searchable dropdown** listing every active doctor as **"Dr. Anita Rao · General Medicine · Room 12"**, a search box (matches name or department as you type), the mic button, and a button "मुझे नहीं पता / I don't know".
- **P:** *"Rao madam"*, *"Anita doctor"*, *"Mehta sahab"*, *"Room 14 wale doctor"*, *"Khan doctor"*.
- **→** Match the spoken name with fuzzy matching. Ignore the words doctor, dr, sahab, madam, ji, wale; match on first name, last name or room number; tolerate spelling and accent variants (Rao/Raao/Rav, Mehta/Mehata, Farah/Fara). Show the **top 3 matches** as big buttons and read the best one aloud.
- **S (confirm):** "आपने डॉक्टर अनीता राव, कमरा 12 चुना है। क्या यह सही है?" / "You chose Dr. Anita Rao, Room 12. Is that right?"
- **Yes →** link the session to that **Doctor ID**; from now on use **that doctor's** question set and rules.
- **"I don't know" → S:** "कृपया रिसेप्शन पर पूछिए कि आपको कौन से डॉक्टर दिखाएँगे, फिर QR कोड दोबारा स्कैन कीजिए।" / "Please ask at the registration desk which doctor you'll see, then scan the QR code again."

#### Step 5 — Name, age, sex
- **S:** "मरीज़ का नाम क्या है?" / "What is the patient's name?" → **S:** "उम्र कितनी है?" / "How old is the patient?" → **S:** "मरीज़ पुरुष हैं या महिला?" / "Is the patient male or female?"
- **Fallbacks:** a number pad for age; buttons for पुरुष / Male, महिला / Female, अन्य / Other.
- **P:** *"Ramesh Kumar"*, *"Bawan saal"* (52), *"Paanch mahine ka hai"* (5 months), *"Fifty two"*.
- **→** Convert spoken numbers in **any of the 11 languages** to digits (Hindi *bawan* = 52, *dedh saal* = 1.5 years; Tamil *aimbathi rendu* = 52; Bengali *bahanno* = 52; months for babies). Patients often say numbers in English inside another language, so accept both. Read the name and age back once: "रमेश कुमार, 52 साल — ठीक है?" / "Ramesh Kumar, 52 years — correct?"

#### Step 6 — The interview (AI-guided, using the doctor's questions)
- **S (opening, Q1):** "बताइए, आज आप किस तकलीफ़ के लिए आए हैं? अपने शब्दों में बताइए।" / "Tell me what problem brings you here today, in your own words."
- **P (example):** *"Mujhe teen din se bukhar hai aur seene mein dard hai, kabhi kabhi baayein haath mein bhi jaata hai."*
- **→ After every answer:**
  1. Speech-to-text, keeping the original words.
  2. The AI extracts **facts** (symptom, duration, severity, location, spread, yes/no answers), creates an **English translation** of the utterance, and links each fact to that utterance. From the example: fever = 3 days; chest pain = yes; radiation = left arm.
  3. The **red-flag rules run in code**.
  4. The next question is chosen: the highest-priority question from the doctor's list that **hasn't been answered yet**. Follow-ups are asked only for symptoms the patient mentioned; at most 3 symptoms are explored in detail.
  5. The AI may **rephrase** the chosen question naturally, but cannot invent new questions or change the meaning.
- **Natural acknowledgement before the next question** (short, warm, no medical opinion): "समझ गया।" / "Got it." · "ठीक है, धन्यवाद।" / "Okay, thank you."
- **Example continuation:**
  - **S:** "समझ गया। क्या दर्द के साथ पसीना आता है?" (Q5; Q4 was already answered by "left arm", so it is skipped)
  - **P:** *"Haan, thoda pasina aata hai."* → 🔴 urgent rule fires (see Step 7).
  - **S:** "क्या साँस फूलती है?" → **P:** *"Nahi"* → recorded as a **negative** finding (✘ no breathlessness).
  - **S:** "क्या आप अभी कोई दवा ले रहे हैं?" → **P:** *"Sugar ki goli, metformin"* → medicine: metformin; condition: diabetes.
  - **S:** "क्या किसी दवा से आपको एलर्जी है?" → **P:** *"Penicillin se daane nikle the"* → 🟡 safety flag: penicillin (rash).
  - **S:** "क्या आपको कभी हार्ट अटैक या लकवा हुआ है?" → **P:** *"2021 mein attack aaya tha"* → 🟠 history flag.
  - **S:** "इस तकलीफ़ को लेकर आपको सबसे ज़्यादा किस बात की चिंता है?" → **P:** *"Darr hai dil ki bimari na ho, bhai ko bhi thi."* → concern (English: "Afraid it is heart disease; his brother had it").
- **Interview length:** aim for under 5 minutes. After **8 minutes**, skip to any remaining safety questions, then the concern question, then the recap. Questions not reached are marked "not asked".

**Fixed replies the AI must use (never improvise these):**

Store these in every language's strings file. Hindi and English are the masters:

| Situation | Hindi | English |
|---|---|---|
| Patient asks "what disease do I have?" / "is it serious?" | "यह डॉक्टर ही बताएँगे। मैं आपकी बात उन तक पहुँचा रहा हूँ।" | "The doctor will explain that. I'm passing your details to them." |
| Patient asks about medicine ("should I take…?", "can I stop my BP tablet?") | "दवा के बारे में डॉक्टर से ही पूछिए। मैं यह बात उन्हें बता दूँगा।" | "Please ask the doctor about medicines. I'll let them know you asked." (The question is recorded for the doctor.) |
| Patient says "I don't know" | "कोई बात नहीं।" (move on, mark "not answered") | "That's okay." |
| Patient says "repeat" / "phir se bolo" / "kya?" | Repeat the last question slower | Same |

#### Step 7 — Urgent red flag during the interview
- When a 🔴 **urgent** rule fires, interrupt immediately, before the next question:
  - **Screen:** a full-width **red banner** that stays on screen: "कृपया अभी अस्पताल के स्टाफ़ को बताइए" / "Please tell the hospital staff now", with a pulsing icon.
  - **S (spoken twice):** "आपने जो बताया वह ज़रूरी है। कृपया अभी अस्पताल के स्टाफ़ या रिसेप्शन पर बताइए। आप चाहें तो बातचीत जारी रख सकते हैं।" / "What you told me is important. Please tell the hospital staff or reception now. You can continue the conversation if you want."
- Then **continue the interview**, so the doctor still gets a summary. The banner stays visible.
- 🟠 History and 🟡 Safety flags are **not** announced to the patient. Only the doctor sees them.

#### Step 8 — Recap
- **S:** "मैं दोहराता हूँ: आपको 3 दिन से बुखार है, सीने में दर्द है जो बाएँ हाथ में जाता है, पसीना आता है, साँस नहीं फूलती। आप शुगर की दवा मेटफ़ॉर्मिन लेते हैं और पेनिसिलिन से एलर्जी है। 2021 में हार्ट अटैक हुआ था। क्या यह सही है?" / "Let me repeat: fever for 3 days, chest pain going to the left arm, sweating, no breathlessness. You take metformin for sugar and are allergic to penicillin. You had a heart attack in 2021. Is that right?"
- **Buttons:** "हाँ, सही है / Yes, correct" · "कुछ बदलना है / Change something".
- **Change → S:** "क्या बदलना है? बोलिए।" / "What should I change? Please say it." → update the facts → short recap again.
- **The recap mentions only facts, never a diagnosis.**

#### Step 9 — Token
- **Screen:** a very large token number (3 digits, e.g. **042**), the doctor's name and room, and "Show this to the doctor".
- **S (spoken twice):** "धन्यवाद! आपका नंबर है: शून्य चार दो। जब डॉक्टर बुलाएँ, यह नंबर दिखाइए।" / "Thank you! Your number is zero four two. Show this number when the doctor calls you."
- The token stays on screen and is saved in the browser, so it is still there if the page is reopened the same day.

---

### 4. When Things Go Wrong

Handle every case below exactly as described. Keep track of retries **per question**.

#### 4.1 Noise
| Situation | Detection | What PreDoc does |
|---|---|---|
| Loud background before speaking | Mic level stays high for 2 s while idle | Show "🔊 बहुत शोर है / It's noisy" and **S:** "यहाँ शोर ज़्यादा है। फ़ोन को मुँह के पास रखकर बोलिए।" / "It's noisy here. Hold the phone close to your mouth and speak." |
| Nothing heard | No speech detected within 8 s of tapping | **S:** "मुझे आपकी आवाज़ नहीं आई। बटन दबाकर फिर से बोलिए।" / "I didn't hear you. Tap the button and speak again." |
| Speech mixed with other voices or announcements | Low speech-to-text confidence (< 0.6) or text unrelated to the question | Treat as **unclear** (4.4) |
| Very short or cut-off recording | Under 0.5 s of speech | Same as "nothing heard" |
| Patient walks away | No input for 2 minutes | Save progress; show "जारी रखने के लिए टैप करें / Tap to continue". Resume with the last question |

#### 4.2 Accents and dialects
- Use speech recognition in **Indian locales** (the 11 locales in §1), never US or UK models. Always pass the session language as a hint, but allow English words in the result.
- Before extraction, normalise common dialect and everyday words with a **synonym dictionary per language**, plus the LLM's own understanding. Seed at least these:

  | Meaning | Hindi | Bengali | Marathi | Telugu | Tamil | Gujarati | Kannada | Malayalam | Punjabi | Odia |
  |---|---|---|---|---|---|---|---|---|---|---|
  | fever | bukhar, taap, jwar | jor | taap, jwar | jwaram | kaichal, juram | taav | jvara | pani | bukhaar | jwara |
  | chest | seena, chhati | buk | chhaati | chaati, rommu | nenju | chhaati | ede | nenju | chhaati | chhati |

- Full Hindi list (use it as the model for the other languages; the LLM extends it):
  - fever: *bukhar, taap, jwar, garmi*
  - chest: *seena, chhati*
  - stomach: *pet*
  - head: *sar, mathha*
  - breathlessness: *saans phoolna, saans chadhna, dam ghutna*
  - dizziness: *chakkar, ghumri*
  - vomiting: *ulti, kai*
  - diarrhoea: *dast, loose motion, paani jaisa latrine*
  - weakness: *kamzori, thakaan*
  - diabetes: *sugar, madhumeh*
  - blood pressure: *BP, high BP*
  - tablet: *goli*
  - injection: *sui*
- Understand spoken numbers and time words: *ek, do, teen… bawan; dedh* (1.5), *dhai* (2.5); *kal* (yesterday or tomorrow, depending on context), *parson* (2 days ago), *hafte* (week), *mahine* (month), *saal* (year), *subah se* (since morning).
- Never ask the patient to "speak properly" or switch accent. If unsure, use the confirmation step (4.4).

#### 4.3 Mixed languages
- **Mixing is normal input:** an Indian language mixed with English (Hinglish, Tanglish, Benglish…), or two Indian languages mixed together. Extract facts from every language in the same sentence.
- **Reply in the session language**, but keep the English medical words the patient used (BP, sugar, tablet).
- **Language switch:** if **two answers in a row** are clearly in a different language than the session language (not just a few English words), ask once in the **new** language whether to switch, e.g. "நான் தமிழில் பேசட்டுமா?" ("Shall I speak in Tamil?"). Switch if they say yes. Patients can also tap a language tile at any time.
- **Scripts:** captions are shown in the session language's own script. Store each utterance in the script the speech service returns, plus the English translation.
- **Doctor names, drug names and numbers** are kept exactly as spoken (no translation). Drug names are matched to a small list of common Indian generics and brands (metformin, Glycomet, amlodipine, Telma, paracetamol, Dolo, Crocin, aspirin, Ecosprin, warfarin, clopidogrel, insulin).

#### 4.4 Misheard or unclear answers
| Case | What PreDoc does |
|---|---|
| **First unclear answer** | Rephrase more simply: "माफ़ कीजिए, समझ नहीं पाया। क्या आपको बुखार है? हाँ या नहीं बोलिए।" / "Sorry, I didn't catch that. Do you have fever? Say yes or no." For yes/no questions, also show big हाँ/नहीं buttons |
| **Second unclear answer** | Show **tap options** for the question (yes/no, 0–10 scale, duration chips: आज / 1–2 दिन / 3–7 दिन / 1 हफ़्ते से ज़्यादा / 1 महीने से ज़्यादा) and say "नीचे से चुनिए / Please choose below" |
| **Third unclear answer** | **S:** "कोई बात नहीं, आगे बढ़ते हैं।" / "That's okay, let's move on." Mark the item **unclear** and continue |
| **Important values heard with doubt** (durations, numbers, drug names, anything that triggers a red flag) | Confirm by reading back once: "तीन दिन से — सही?" / "Three days — correct?" Don't confirm low-risk answers, to keep the conversation short |
| **Patient corrects an earlier answer** ("nahi nahi, do din se") | Replace the old fact, keep both utterances, and mark the old one as corrected |
| **Answer doesn't fit the question** (asked about fever, patient talks about knee pain) | Record the new symptom, briefly acknowledge it ("घुटने का दर्द भी नोट कर लिया।" / "Noted the knee pain too."), then ask the pending question again |
| **Doctor name not matched** (score too low) | **S:** "मुझे यह नाम नहीं मिला। कृपया नीचे सूची से चुनिए।" / "I couldn't find that name. Please choose from the list below." Highlight the dropdown |
| **Speech recognition not available** (browser or permission denied) | Switch the whole flow to **tap mode** with buttons, and keep spoken prompts on |

---

### 5. Doctor App

#### 5.1 Login and sign-up
- **Login:** Doctor ID (or email) + password.
- **Sign-up:** full name, email, mobile, medical registration number, department, room number (optional), password, and the **hospital code** (`CGH-2026`). Without a valid code, the account is not created. On success, show the new **Doctor ID** (next free `DR-000X`) and copy the General Medicine starter set to this doctor.

#### 5.2 Today's patients
- A list of **only this doctor's** patients from today: token, name, age/sex, status (In progress / Complete), and a flag badge (🔴/🟠/🟡). Flagged patients come first, then the rest by time. Search by token or by name + age. Refresh every 10 seconds. Opened patients are marked "Seen".

#### 5.3 Summary screen — always in English
One screen, top to bottom. Sections A–C must be visible without scrolling on a laptop and on a phone.

| Section | Content | Example |
|---|---|---|
| Header | Name, age, sex, token, **language used**, "Answered by: patient / son…" | Ramesh Kumar · 52 M · Token 042 · Hindi · Answered by: patient |
| **A. Red flags** | 🔴 urgent, then 🟠 history, then 🟡 safety. Each with a one-line reason and what the patient said, in English | 🔴 Chest pain with spread to left arm and sweating — *"pain goes to my left arm, I sweat a little"* |
| **B. Snapshot** | One line | *52 M · fever 3 d, chest pain · diabetic on metformin · previous heart attack 2021* |
| **C. Patient's concern** | In English | *Afraid it is heart disease; his brother had it* |
| **D. Complaints** | One block per symptom: onset, duration, site, character, spread, severity, what makes it better/worse. Only answered fields | *Chest pain: left arm radiation, with sweating, severity 6/10* |
| **E. Positives & negatives** | ✔ present, ✘ asked and absent | ✔ sweating · ✘ no breathlessness |
| **F. Background** | Medicines, allergies (with reaction), conditions, past heart attack/stroke, surgery/admissions, tobacco/alcohol, pregnancy | Metformin · Penicillin allergy (rash) · Diabetes · Heart attack 2021 |
| **G. Gaps** | Unclear / not answered / not asked | Tobacco/alcohol: not asked |
| **H. Full conversation** | **Collapsed** by default. "Show full conversation" opens it in **English**; a toggle "Show original language" shows the patient's original words (any of the 11 languages, in its own script); a ▶ button plays each recorded answer | — |

- **Every item in A–F is clickable** and scrolls to the turn where the patient said it.
- **No diagnosis, no list of possible conditions, no treatment suggestions** anywhere on the screen.
- Footer: *"Based on what the patient reported. It may be incomplete. Not a substitute for clinical assessment."*

#### 5.4 My Questions, My Red Flags, My Profile
- **My Questions:** the doctor's own question list, grouped as Opening, Symptom follow-ups, Safety, History, Concern. The doctor can add, edit English wording, reorder (drag), turn on/off, mark required, and set a condition (sex, age range). Questions marked **locked** (medicines, allergies, pregnancy) can be reworded but not turned off. Each question shows its **auto-generated translations in all 11 languages** (a language dropdown), each with ▶ to hear it and a button to edit it.
- **My Red Flags:** a list of rules by type, with a simple form builder: *IF [fact] [is / is more than / includes] [value] AND/OR … THEN [🔴/🟠/🟡] message "…"*.
- **Draft and Publish:** edits are a draft. **Publish** makes them live for new patients who choose this doctor; patients already mid-interview continue with the old version. Publishing is **blocked** if a rule uses a question that is turned off, and the error names the rule.
- **My Profile:** name, room number, and a switch "Show me in the patient doctor list".

---

### 6. AI Behaviour (System Instructions for the LLM)

Use **Claude Opus 5.5** (`claude-opus-5-5`) if available, with structured JSON output. If it isn't available in the builder, use the best available model with JSON-schema output. Give the model these instructions:

> You are PreDoc's intake assistant in an Indian hospital OPD. You help collect symptoms and history before a doctor visit. You are **not** a doctor.
> 1. Never name a disease, never suggest what the condition might be, never say whether something is serious, and never give medicine advice. If asked, use the fixed reply provided.
> 2. Ask only the next question you are given (from the doctor's list). You may rephrase it in simple, polite, spoken language in the session language (English or any of the 10 Indian languages), but don't change its meaning or add questions.
> 3. Reply in the session language. Keep it to one short sentence of acknowledgement plus one question.
> 4. Understand English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi and Odia, including mixing with English or each other, regional accents, dialects and everyday words. Extract facts only from what the patient actually said. Never invent facts. If unsure, mark the item "unclear".
> 5. Translate every patient utterance into plain English. Keep numbers, durations and drug names exactly as spoken.
> 6. Record "no" answers to symptom questions as negative findings.

**Per-turn JSON the model must return:**

```json
{
  "utterance_en": "I have had fever for three days and chest pain that goes to my left arm.",
  "findings": [
    {"fact_key": "fever.present", "kind": "positive", "value": true, "text_en": "fever", "status": "answered"},
    {"fact_key": "fever.duration", "kind": "symptom_detail", "value": "3 days", "text_en": "for 3 days", "status": "answered"},
    {"fact_key": "chest_pain.present", "kind": "positive", "value": true, "text_en": "chest pain", "status": "answered"},
    {"fact_key": "chest_pain.radiation", "kind": "symptom_detail", "value": "left_arm", "text_en": "goes to left arm", "status": "answered"}
  ],
  "intents": {"repeat": false, "dont_know": false, "asks_diagnosis": false, "asks_medicine": false, "correction": false, "unclear": false},
  "reply_text": "समझ गया। क्या दर्द के साथ पसीना आता है?",
  "next_question_id": "Q5"
}
```

**Code-side checks after every AI reply:**
- Reject `next_question_id` if it isn't the next allowed question, and use the stored question text instead.
- If `asks_diagnosis` or `asks_medicine` is true, speak the fixed reply instead of the model's text.
- If `reply_text` contains any disease name, use the stored question text instead.
- Run the red-flag rules on the updated facts (in code, not by the AI).

**Summary generation** (when the patient finishes, or when the doctor opens an unfinished intake): one LLM call that turns the facts and the English transcript into sections B–G as JSON. Each item carries the IDs of its source turns. **English only. No diagnosis fields.** Section A comes from the rule engine, not the AI.

---

### 7. Technical Requirements for the Prototype

- **Front end:** React + TypeScript, mobile-first patient screens, responsive doctor screens. Large fonts (≥ 20 px on patient screens), high contrast, touch targets ≥ 48 px.
- **Speech-to-text:** use a cloud speech-to-text service that supports **all 11 Indian locales**, language identification, code-mixed speech and a confidence score (e.g. Sarvam AI, Google Cloud Speech-to-Text or Azure Speech). Fallback: the browser's Web Speech API (`SpeechRecognition`) with the session locale. If a locale isn't available in the browser, show tap mode for that language. Keep the audio clip of each answer for playback in the doctor app.
- **Text-to-speech:** natural Indian voices for **all 11 languages**, at a slightly slow rate (0.9×). Fallback: the browser `speechSynthesis` API with a voice for the locale; if no voice exists for a language, play the English line and show the caption in the patient's language.
- **Fonts:** load Noto Sans for all Indian scripts (Devanagari, Bengali, Telugu, Tamil, Gujarati, Kannada, Malayalam, Gurmukhi, Odia) so every caption renders correctly.
- **Back end / database:** store hospitals, doctors (hashed passwords), question sets (draft + published per doctor), red-flag rules, intake sessions, consent records, turns (original text, English text, audio), findings, flags and summaries. Doctors can only read their own patients.
- **Data deletion:** patient data is deleted 6 months after the intake (a scheduled cleanup is fine in the prototype).
- **QR code:** the patient link is `/p/city-general`. Show a printable QR poster for this link on a hidden admin page `/qr`.
- **No diagnosis anywhere**, in the UI, the AI output or the seed data.

---

### 8. Demo Scenarios the Prototype Must Pass

Build and test these end to end:

1. **Hinglish chest pain (urgent):** a patient chooses Dr. Anita Rao by voice ("Rao madam"), says *"Teen din se bukhar aur seene mein dard, baayein haath mein jaata hai"*, and says yes to sweating. → The red banner appears and the urgent message is spoken twice. The interview continues and ends with a token. Dr. Rao's list shows the patient first with 🔴, and the summary is fully in English with chest pain, radiation, sweating and fever for 3 days.
2. **Mother speaking for a 5-month-old:** "For someone else" → mother; age *"paanch mahine"* → 5 months; *"bukhar hai"* → 🔴 Fever in an infant. Every question is phrased about the baby, and the summary shows "Answered by: mother".
3. **Noisy hall:** play crowd noise during an answer. → The noise prompt appears. The first unclear answer gets a simpler question, the second shows tap options, and the third marks the item unclear. The summary lists it under Gaps.
4. **English speaker who switches to Hindi:** the session starts in English. After two Hindi answers, PreDoc asks whether to switch to Hindi and does so on "yes".
5. **Diagnosis question:** the patient asks *"Mujhe kya bimari hai?"* → PreDoc gives the fixed reply, and no disease name appears anywhere.
6. **Doctor's own questions:** Dr. Mehta adds the question "Any recent travel?" and publishes it. A patient who picks Dr. Mehta is asked it; a patient who picks Dr. Rao is not.
7. **Blocked publish:** Dr. Khan turns off "heart attack or stroke" history. → Publishing is blocked with "Rule 'Previous heart attack/stroke with chest pain' uses a question that is turned off."
8. **Lost token:** the doctor finds the patient by searching "Ramesh 52".
9. **Declined consent:** the patient says *"Nahi"* → the session ends, nothing is recorded, and the patient hears that they can see the doctor as usual.
10. **Tamil patient (Tanglish):** the patient says *"Vanakkam"* → Tamil session. They pick Dr. Farah Khan from the list and say *"Rendu naala kaichal, irumal irukku"* (fever for 2 days, cough). → All questions and the recap are spoken in Tamil. Dr. Khan's summary is fully in English: fever 2 days, cough. "Show original language" shows the Tamil script.
11. **Bengali with English words:** *"Amar 3 din dhore buke pain, ar breathing problem hocche"* → chest pain 3 days, breathlessness → 🔴 urgent banner and spoken alert **in Bengali**.
12. **Close-language check:** a Marathi speaker's first sentence is detected with low confidence between Hindi and Marathi. → PreDoc asks which one, highlights both tiles, and continues in Marathi after the patient picks it.


