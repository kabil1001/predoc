// Decodes a "voice clip" Blob into text — port of services/api/app/speech/fake.py's
// `FakeSpeechProvider.transcribe()`. The scripted demo (ScriptedDemoContext.consume()) and the
// e2e tests both build clips as a JSON blob `{text, lang, confidence}`; a *real* microphone
// recording is not JSON and fails to parse here, yielding an empty/zero-confidence transcript —
// exactly the same limitation the real fake-speech-provider backend had (genuine mic audio was
// never actually transcribed in the offline dev stack either).
export interface DecodedClip {
  text: string;
  confidence: number;
  lang: string | null;
  /** English twin of `text`, when the clip carries one (the scripted demo's lines do). Stands in
   * for the translation service the real stack would call, so the clinician's summary reads in
   * English no matter which language the patient used. */
  textEn: string | null;
}

export async function decodeClip(blob: Blob): Promise<DecodedClip> {
  try {
    const raw = await blob.text();
    const data = JSON.parse(raw) as { text?: unknown; lang?: unknown; confidence?: unknown; text_en?: unknown };
    return {
      text: typeof data.text === "string" ? data.text : "",
      confidence: typeof data.confidence === "number" ? data.confidence : 0.95,
      lang: typeof data.lang === "string" ? data.lang : null,
      textEn: typeof data.text_en === "string" ? data.text_en : null,
    };
  } catch {
    return { text: "", confidence: 0.0, lang: null, textEn: null };
  }
}
