"use strict";

const CaptionAudio = (() => {
  const limits = SubtitleAI;
  const durationLimit = limits.MAX_SECONDS * limits.SAMPLE_RATE;
  const core = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";

  function check(samples) {
    if (!samples.length) throw new Error("No audio track was found.");
    if (samples.length > durationLimit) throw new Error("Choose a recording up to 20 minutes long.");
    let peak = 0;
    for (const sample of samples) {
      peak = Math.max(peak, Math.abs(sample));
      if (peak > .0001) return samples;
    }
    throw new Error("The audio track is silent.");
  }

  function mono(buffer) {
    if (buffer.length > durationLimit) throw new Error("Choose a recording up to 20 minutes long.");
    if (buffer.numberOfChannels === 1) return buffer.getChannelData(0).slice();
    const output = new Float32Array(buffer.length);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const values = buffer.getChannelData(channel);
      for (let i = 0; i < values.length; i++) output[i] += values[i] / buffer.numberOfChannels;
    }
    return output;
  }

  async function fromFfmpeg(file, signal, status) {
    status("Loading audio decoder for this file format…");
    const { FFmpeg } = await import("./vendor/ffmpeg/index.js");
    signal.throwIfAborted();
    const decoder = new FFmpeg();
    const abort = () => decoder.terminate();
    signal.addEventListener("abort", abort, { once: true });
    try {
      try {
        await decoder.load({ coreURL: core + "/ffmpeg-core.js", wasmURL: core + "/ffmpeg-core.wasm" });
      } catch {
        signal.throwIfAborted();
        throw new Error("The audio decoder could not load. Check your connection or try a WAV or MP3 file.");
      }
      signal.throwIfAborted();
      status("Extracting the audio track…");
      const bytes = new Uint8Array(await file.arrayBuffer());
      signal.throwIfAborted();
      await decoder.writeFile("input", bytes);
      const code = await decoder.exec(["-hide_banner", "-loglevel", "error", "-i", "input", "-map", "0:a:0", "-vn",
        "-t", String(limits.MAX_SECONDS + 1), "-ac", "1", "-ar", String(limits.SAMPLE_RATE), "-f", "f32le", "output.pcm"]);
      signal.throwIfAborted();
      if (code !== 0) throw new Error("No readable audio track was found. Try an MP3 or WAV export.");
      const data = await decoder.readFile("output.pcm");
      return new Float32Array(data.buffer, data.byteOffset, Math.floor(data.byteLength / 4));
    } finally {
      signal.removeEventListener("abort", abort);
      decoder.terminate();
    }
  }

  async function read(file, signal, status) {
    if (file.size > limits.MAX_FILE) throw new Error("Choose a file smaller than 200 MiB.");
    status("Reading the audio track…");
    let buffer;
    const Context = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (Context) {
      try {
        const input = await file.arrayBuffer();
        signal.throwIfAborted();
        buffer = await new Context(1, 1, limits.SAMPLE_RATE).decodeAudioData(input);
      } catch {
        signal.throwIfAborted();
      }
    }
    signal.throwIfAborted();
    if (buffer) return check(mono(buffer));
    return check(await fromFfmpeg(file, signal, status));
  }

  return { read };
})();