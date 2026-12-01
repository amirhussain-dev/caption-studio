"use strict";

const SubtitleAI = (() => {
  const MODEL = "onnx-community/whisper-tiny_timestamped";
  const REVISION = "517244293732ee2d58139af5814231b7e6830a0d";
  const SAMPLE_RATE = 16000;
  const MAX_SECONDS = 1200;
  const MAX_FILE = 200 * 1024 * 1024;

  function options(language) {
    return { return_timestamps: "word", chunk_length_s: 28, stride_length_s: 4, task: "transcribe",
      ...(language === "auto" ? {} : { language }) };
  }

  function wrap(text) {
    const tokens = text.trim().split(/\s+/);
    const lines = [""];
    for (const token of tokens) {
      const last = lines.length - 1;
      const next = (lines[last] ? lines[last] + " " : "") + token;
      if (Array.from(next).length > 42 && lines[last] && lines.length === 1) lines.push(token);
      else lines[last] = next;
    }
    return lines.join("\n");
  }

  function toCues(chunks, durationMs) {
    if (!Number.isFinite(durationMs) || durationMs < 1) return [];
    const source = Array.isArray(chunks) ? chunks : [];
    const total = Math.round(durationMs);
    const chunksWithTimes = source.filter((chunk) => chunk?.text?.trim() &&
      Number.isFinite(chunk.timestamp?.[0])).sort((a, b) => a.timestamp[0] - b.timestamp[0]);
    const cues = [];
    let words = [];
    let start = 0;
    let end = 0;

    function flush() {
      if (!words.length) return;
      const text = wrap(words.join(""));
      if (text) cues.push({ start, end: Math.min(total, Math.max(start + 1, end)), text });
      words = [];
    }

    for (const [index, chunk] of chunksWithTimes.entries()) {
      const text = chunk.text.replace(/\s+/gu, " ");
      const wordStart = Math.max(0, Math.round(chunk.timestamp[0] * 1000));
      if (wordStart >= total) break;
      const next = chunksWithTimes[index + 1]?.timestamp[0];
      const fallback = Number.isFinite(next) ? Math.min(next, chunk.timestamp[0] + .65) : chunk.timestamp[0] + .65;
      const rawEnd = Number.isFinite(chunk.timestamp[1]) ? chunk.timestamp[1] : fallback;
      const wordEnd = Math.min(total, Math.max(wordStart + 1, Math.round(rawEnd * 1000)));
      const joined = words.join("") + text;
      if (words.length && (wordStart - end > 650 || wordEnd - start > 5700 || Array.from(joined.trim()).length > 78 ||
          (/[.!?।！？]\s*$/u.test(words[words.length - 1]) && end - start > 1500 && wordStart >= end))) flush();
      if (!words.length) {
        const previous = cues[cues.length - 1];
        start = Math.max(wordStart, previous?.end ?? 0);
        end = start;
        if (start >= total) break;
      }
      words.push(text);
      end = Math.max(end, wordEnd);
    }

    flush();
    return cues;
  }

  return { MODEL, REVISION, SAMPLE_RATE, MAX_SECONDS, MAX_FILE, options, toCues };
})();

if (typeof module !== "undefined" && module.exports) module.exports = SubtitleAI;
if (typeof self !== "undefined") self.SubtitleAI = SubtitleAI;