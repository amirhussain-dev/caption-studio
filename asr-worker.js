"use strict";

import "./ai-cues.js";
const AI = self.SubtitleAI;
let pipeline;
let running = false;

async function loadModel() {
  const { pipeline: create, env } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js");
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  const downloads = new Map();
  return create("automatic-speech-recognition", AI.MODEL, {
    device: "wasm", dtype: "q8", revision: AI.REVISION,
    progress_callback(event) {
      if (event.status === "progress" && event.total > 0) downloads.set(event.file, [event.loaded, event.total]);
      if (event.status === "done" && downloads.has(event.file)) {
        const [, total] = downloads.get(event.file);
        downloads.set(event.file, [total, total]);
      }
      if (downloads.size && ["progress", "done"].includes(event.status)) {
        const [loaded, total] = [...downloads.values()].reduce(([a, b], [l, t]) => [a + l, b + t], [0, 0]);
        self.postMessage({ type: "loading", percent: Math.min(99, Math.round(loaded * 100 / total)) });
      }
    }
  });
}

self.addEventListener("message", async (event) => {
  if (running || event.data?.type !== "transcribe") return;
  running = true;
  try {
    if (!pipeline) {
      self.postMessage({ type: "loading" });
      try { pipeline = await loadModel(); }
      catch (error) {
        console.error("Whisper model load failed", error);
        self.postMessage({ type: "error", message: "Whisper could not load. Check your internet connection and try again." });
        return;
      }
    }
    self.postMessage({ type: "transcribing" });
    const { samples, language } = event.data;
    const duration = Math.round(samples.length * 1000 / AI.SAMPLE_RATE);
    const result = await pipeline(samples, AI.options(language));
    const cues = AI.toCues(result.chunks, duration);
    self.postMessage({ type: "result", cues });
  } catch (error) {
    console.error("Whisper transcription failed", error);
    self.postMessage({ type: "error", message: "Whisper could not finish on this device. Try a shorter recording or a desktop browser." });
  } finally {
    running = false;
  }
});