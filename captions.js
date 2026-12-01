"use strict";

const Captions = (() => {
  const MAX_TIME = 3599999999;
  const MAX_CUES = 2000;
  const MAX_TEXT = 4000;

  function parseTime(value) {
    const match = /^(?:(\d{1,3}):)?([0-5]?\d):([0-5]\d)[.,](\d{3})$/.exec(String(value).trim());
    if (!match) return null;
    const time = (((Number(match[1] || 0) * 60) + Number(match[2])) * 60 + Number(match[3])) * 1000 + Number(match[4]);
    return time <= MAX_TIME ? time : null;
  }

  function timestamp(value, separator = ".") {
    const ms = Math.min(MAX_TIME, Math.max(0, Math.round(value) || 0));
    const parts = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
    return parts.map((part) => String(part).padStart(2, "0")).join(":") + separator + String(ms % 1000).padStart(3, "0");
  }

  function normalizeText(value) {
    return value.replace(/\r\n?/g, "\n").split("\n").filter((line) => line.trim()).join("\n").trim();
  }

  function validCue(cue) {
    return !!cue && Number.isSafeInteger(cue.start) && Number.isSafeInteger(cue.end) &&
      cue.start >= 0 && cue.end > cue.start && cue.end <= MAX_TIME &&
      typeof cue.text === "string" && !!cue.text.trim() && cue.text.length <= MAX_TEXT;
  }

  function sort(cues) {
    return [...cues].sort((left, right) => left.start - right.start || left.end - right.end);
  }

  function plainText(text) {
    const entities = { amp: "&", lt: "<", gt: ">", nbsp: "\u00a0", lrm: "\u200e", rlm: "\u200f" };
    return normalizeText(text
      .replace(/<\/?(?:b|i|u|c(?:\.[^ >]+)?|v|lang|ruby|rt|font)(?:\s[^>]*)?>|<\d{1,3}:[\d:.]+>/gi, "")
      .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name) => entities[name]));
  }

  function parse(input) {
    const lines = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim().split("\n");
    const vtt = /^WEBVTT(?:[ \t]|$)/.test(lines[0]);
    if (vtt) {
      lines.shift();
      while (lines.length && lines[0].trim()) lines.shift();
    }
    const cues = [];
    let invalid = 0;
    for (const block of lines.join("\n").trim().split(/\n[ \t]*\n+/)) {
      if (!block.trim() || (vtt && /^(?:NOTE(?:[ \t\n]|$)|STYLE(?:\n|$)|REGION(?:\n|$))/.test(block))) continue;
      const rows = block.split("\n");
      const header = rows[0].includes("-->") ? rows.shift() : (rows.shift(), rows.shift());
      const match = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(header ?? "");
      const cue = { start: parseTime(match?.[1]), end: parseTime(match?.[2]), text: plainText(rows.join("\n")) };
      if (validCue(cue) && cues.length < MAX_CUES) cues.push(cue);
      else invalid++;
    }
    return { cues: sort(cues), invalid };
  }

  function serialize(cues, format) {
    const vtt = format === "vtt";
    const escapeVtt = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const stamp = (value) => timestamp(value, vtt ? "." : ",");
    const blocks = sort(cues).map((cue, index) => {
      const prefix = vtt ? "" : (index + 1) + "\n";
      const text = normalizeText(cue.text);
      return prefix + stamp(cue.start) + " --> " + stamp(cue.end) + "\n" + (vtt ? escapeVtt(text) : text);
    });
    return (vtt ? "WEBVTT\n\n" : "") + blocks.join("\n\n") + "\n";
  }

  function reading(cue) {
    const lines = cue.text.split("\n");
    return {
      cps: Array.from(lines.join(" ")).length * 1000 / (cue.end - cue.start),
      longest: Math.max(...lines.map((line) => Array.from(line).length)),
      lines: lines.length
    };
  }

  function analyze(cues, mediaEnd) {
    const warnings = new Map();
    let furthest;
    for (const cue of sort(cues)) {
      const issues = new Set();
      const length = reading(cue);
      if (length.cps > 20) issues.add("Fast reading");
      if (length.longest > 42 || length.lines > 2) issues.add("Long text");
      if (mediaEnd && cue.end > mediaEnd + 2) issues.add("Past video end");
      if (furthest && cue.start < furthest.end) {
        issues.add("Overlap");
        warnings.get(furthest.id).add("Overlap");
      }
      if (!furthest || furthest.end < cue.end) furthest = cue;
      warnings.set(cue.id, issues);
    }
    return warnings;
  }

  function shift(cues, offset) {
    const moved = cues.map((cue) => ({ ...cue, start: cue.start + offset, end: cue.end + offset }));
    return moved.every(validCue) ? moved : null;
  }

  function split(cue, at) {
    if (!validCue(cue) || !Number.isSafeInteger(at) || at <= cue.start || at >= cue.end) return null;
    const boundaries = Array.from(cue.text.matchAll(/\s+/g));
    if (!boundaries.length) return null;
    const ideal = cue.text.length * (at - cue.start) / (cue.end - cue.start);
    const best = boundaries.reduce((first, second) => Math.abs(first.index - ideal) <= Math.abs(second.index - ideal) ? first : second);
    const pieces = [
      { ...cue, end: at, text: cue.text.slice(0, best.index).trim() },
      { ...cue, start: at, text: cue.text.slice(best.index + best[0].length).trim() }
    ];
    return pieces.every(validCue) ? pieces : null;
  }

  return { MAX_TIME, MAX_CUES, normalizeText, validCue, parseTime, timestamp, parse, serialize, reading, analyze, sort, shift, split };
})();

if (typeof module !== "undefined" && module.exports) module.exports = Captions;