// MediaRecorder + Web Audio silence detection (§6.3): a tap starts recording, which stops
// after 1.5 s of silence or at 30 s. getUserMedia is only ever called from start(), and start()
// is only reachable from screens shown after consent (Constitution Article IV).
import { useCallback, useEffect, useRef, useState } from "react";

const SILENCE_MS = 1500;
const MAX_MS = 30_000;
const SILENCE_LEVEL = 0.02;

export type RecorderState = "idle" | "recording" | "unsupported" | "denied";

export function recordingSupported(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && "MediaRecorder" in window;
}

function pickMime(): string | undefined {
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return undefined;
}

export function useRecorder(onClip: (clip: Blob) => void) {
  const [state, setState] = useState<RecorderState>(recordingSupported() ? "idle" : "unsupported");
  const [level, setLevel] = useState(0);
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => () => stopRef.current(), []);

  const start = useCallback(async () => {
    if (state === "recording" || !recordingSupported()) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setState("denied");
      return;
    }
    const recorder = new MediaRecorder(stream, { mimeType: pickMime(), audioBitsPerSecond: 16_000 });
    const chunks: Blob[] = [];
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let lastSound = performance.now();
    const startedAt = performance.now();
    let raf = 0;
    let stopped = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((tr) => tr.stop());
      void ctx.close();
      setLevel(0);
    };
    stopRef.current = stop;

    const tick = () => {
      analyser.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
      setLevel(Math.min(1, rms * 8));
      const now = performance.now();
      if (rms > SILENCE_LEVEL) lastSound = now;
      if (now - lastSound > SILENCE_MS || now - startedAt > MAX_MS) return stop();
      raf = requestAnimationFrame(tick);
    };

    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      setState("idle");
      onClip(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
    };
    recorder.start();
    setState("recording");
    raf = requestAnimationFrame(tick);
  }, [onClip, state]);

  return { state, level, start, stop: () => stopRef.current() };
}
