"use strict";

(() => {
  const get = (id) => document.getElementById(id);
  const generate = get("generate");
  const cancel = get("cancel-ai");
  const language = get("language");
  const sourceName = get("ai-source");
  const status = get("ai-status");
  const progress = get("ai-progress");
  let worker;
  let running;
  let mediaFile;

  function show(text, error = false) {
    status.textContent = text;
    status.classList.toggle("error", error);
  }

  function setBusy(value) {
    generate.disabled = value || !mediaFile;
    language.disabled = value;
    cancel.hidden = !value;
    progress.hidden = !value;
    progress.removeAttribute("value");
  }

  function stop(resetWorker, feedback) {
    running?.abort();
    running = undefined;
    if (resetWorker) {
      worker?.terminate();
      worker = undefined;
    }
    setBusy(false);
    if (feedback) show(feedback);
  }

  function openWorker() {
    if (worker) return worker;
    const current = new Worker(new URL("asr-worker.js", document.baseURI), { type: "module" });
    worker = current;
    current.addEventListener("message", ({ data }) => {
      if (!running || worker !== current) return;
      if (data.type === "loading") {
        if (Number.isInteger(data.percent)) progress.value = data.percent;
        else progress.removeAttribute("value");
        show(Number.isInteger(data.percent) ? "Loading Whisper · " + data.percent + "%" : "Loading Whisper. The first download may take a few minutes.");
      } else if (data.type === "transcribing") {
        progress.removeAttribute("value");
        show("Transcribing speech and timing the captions…");
      } else if (data.type === "result") {
        stop(false);
        const accepted = CaptionStudio.useGenerated(data.cues);
        if (accepted) show(accepted + (accepted === 1 ? " caption ready" : " captions ready") + ". Review them before exporting.");
        else if (data.cues.length) show("The current track was kept.");
        else show("No clear speech was detected. Try a recording with louder speech.", true);
      } else if (data.type === "error") {
        stop(false);
        show(data.message, true);
      }
    });
    current.addEventListener("error", () => {
      if (!running || worker !== current) return;
      stop(true);
      show("The AI worker could not start. Try refreshing this site or using a current desktop browser.", true);
    });
    return worker;
  }

  get("media-file").addEventListener("change", () => {
    const file = CaptionStudio.source();
    if (!file || file === mediaFile) return;
    stop(Boolean(running));
    mediaFile = file;
    sourceName.textContent = file.name;
    setBusy(false);
    show("Ready to generate subtitles. Choose a language or use Auto-detect.");
  });
  get("ai-open").addEventListener("click", () => get("media-file").click());
  generate.addEventListener("click", async () => {
    if (!mediaFile || running) return;
    const run = running = new AbortController();
    setBusy(true);
    try {
      const samples = await CaptionAudio.read(mediaFile, run.signal, show);
      if (running !== run) return;
      show("Starting Whisper…");
      openWorker().postMessage({ type: "transcribe", samples, language: language.value }, [samples.buffer]);
    } catch (error) {
      if (running !== run) return;
      stop(true);
      show(error.message || "The audio could not be processed.", true);
    }
  });
  cancel.addEventListener("click", () => stop(true, "Generation canceled. The caption track is unchanged."));
})();