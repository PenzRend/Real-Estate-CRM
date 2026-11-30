"use client";

import { useEffect, useRef, useState } from "react";

// Speak to the assistant: records until the agent taps "Kész" (a pause to
// think does not end it), then turns the speech into text with the same service as
// "Rögzítés". The audio goes to the server only to be transcribed.

/** Nothing said at all for this long: the mic was opened by mistake. */
const NOTHING_SAID_MS = 20_000;
const MAX_MS = 5 * 60_000;
const LOUD = 0.035;
/** Loud ticks (100 ms each) before it counts as speech, so a click or a breath does not. */
const SPOKEN_TICKS = 4;

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export function useVoiceCommand(onText: (text: string) => void) {
  const [state, setState] = useState<"idle" | "listening" | "transcribing">("idle");
  const [level, setLevel] = useState(0);
  /** The last few seconds of loudness, oldest first: for a moving audio bar. */
  const [levels, setLevels] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const cancelled = useRef(false);
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);
  useEffect(() => () => stopRef.current?.(), []);

  async function transcribe(blob: Blob, type: string) {
    setState("transcribing");
    try {
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      const form = new FormData();
      form.append("audio", new File([blob], `parancs.${ext}`, { type: type || "audio/webm" }));
      const res = await fetch("/api/capture/transcribe", { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || !body.text?.trim()) throw new Error(body.error ?? "Nem értettem. Próbáld újra.");
      onTextRef.current(body.text.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nem értettem. Próbáld újra.");
    } finally {
      setState("idle");
    }
  }

  async function start() {
    if (state !== "idle") return;
    setError(null);
    setLevels([]);
    cancelled.current = false;
    const mimeType = pickMimeType();
    if (mimeType === null || !navigator.mediaDevices?.getUserMedia) {
      setError("Ez a böngésző nem támogatja a hangfelvételt.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch {
      setError("Nincs hozzáférés a mikrofonhoz. Engedélyezd a böngésző beállításaiban.");
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64_000 });
    const audio = new AudioContext();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const began = Date.now();
    let heard = false;
    let loudTicks = 0;

    // Only the agent ends a recording; this stops one nobody spoke into, or a very long one.
    const tick = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / samples.length);
      const l = Math.min(1, rms * 8);
      setLevel(l);
      setLevels((prev) => [...prev.slice(-31), l]);
      const now = Date.now();
      if (rms > LOUD) {
        loudTicks++;
        if (loudTicks >= SPOKEN_TICKS) heard = true;
      }
      if ((!heard && now - began > NOTHING_SAID_MS) || now - began > MAX_MS) stop();
    }, 100);

    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      clearInterval(tick);
      stream.getTracks().forEach((t) => t.stop());
      void audio.close();
      setLevel(0);
      stopRef.current = null;
      if (cancelled.current) {
        setState("idle");
        return;
      }
      if (!heard) {
        setState("idle");
        setError("Nem hallottam semmit. Koppints a mikrofonra, és mondd, mit csináljak.");
        return;
      }
      void transcribe(new Blob(chunks, { type: rec.mimeType }), rec.mimeType);
    };
    const stop = () => {
      if (rec.state !== "inactive") rec.stop();
    };
    stopRef.current = stop;
    rec.start(250);
    setState("listening");
  }

  return {
    state,
    level,
    levels,
    error,
    start,
    stop: () => stopRef.current?.(),
    /** Stops without sending what was said. */
    cancel: () => {
      cancelled.current = true;
      stopRef.current?.();
    },
    clearError: () => setError(null),
  };
}
