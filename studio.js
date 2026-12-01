"use strict";

const $ = (id) => document.getElementById(id);
const STORAGE = "caption-studio-project-v1";
const media = $("media");
const previewTime = $("play-time");
const seeker = $("seek");
const editor = $("edit-form");
const startInput = $("start");
const endInput = $("end");
const textInput = $("cue-text");
const id = () => globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + "-" + Math.random();
let cues = restore();
let selectedId = null;
let playhead = 0;
let trackEnd = 10000;
let videoEnd = 0;
let videoUrl, openedMedia;
let frame = 0;
let startedAt = 0;
let startingPosition = 0;
let playing = false;
let loop = false;
let formSnapshot;
let importGeneration = 0;

const currentCue = () => cues.find((cue) => cue.id === selectedId);

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE));
    return Array.isArray(saved) ? Captions.sort(saved.filter(Captions.validCue).slice(0, Captions.MAX_CUES).map((cue) => ({
      id: id(), start: cue.start, end: cue.end, text: cue.text
    }))) : [];
  } catch {
    return [];
  }
}


function message(text, error = false) {
  $("notice").textContent = text;
  $("notice").classList.toggle("error", error);
}

function saveProject(feedback) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(cues));
    message(feedback + " Track saved on this device.");
  } catch {
    message(feedback + " Storage is unavailable. Export before closing.", true);
  }
  drawTrack();
}

function formValues() {
  return [startInput.value, endInput.value, textInput.value];
}

function canDiscard() {
  return !formSnapshot || formValues().every((value, index) => value === formSnapshot[index]) ||
    confirm("Discard unsaved edits to this cue?");
}

function fillForm(cue, position = playhead) {
  const start = Math.min(Captions.MAX_TIME - 1, Math.max(0, Math.round(position)));
  selectedId = cue?.id ?? null;
  startInput.value = Captions.timestamp(cue?.start ?? start);
  endInput.value = Captions.timestamp(cue?.end ?? Math.min(start + 2000, Captions.MAX_TIME));
  textInput.value = cue?.text ?? "";
  formSnapshot = formValues();
  clearError();
  refreshEditor();
}

function clearError() {
  for (const field of [startInput, endInput, textInput]) field.removeAttribute("aria-invalid");
}

function refreshEditor() {
  const cue = currentCue();
  $("save").textContent = cue ? "Save changes" : "Save cue";
  $("delete").disabled = !cue;
  $("split").disabled = !cue;
  $("loop").disabled = !cue;
  if (!cue && loop) setLoop(false);
  const draft = {
    start: Captions.parseTime(startInput.value), end: Captions.parseTime(endInput.value), text: Captions.normalizeText(textInput.value)
  };
  if (Captions.validCue(draft)) {
    const reading = Captions.reading(draft);
    $("reading").textContent = reading.cps.toFixed(1) + " characters per second · " + reading.longest + " in longest line";
  } else {
    $("reading").textContent = "Reading speed will appear here.";
  }
}

function seek(position) {
  playhead = Math.round(Math.min(trackEnd, Math.max(0, position)));
  if (videoEnd) {
    const nextTime = Math.min(playhead, videoEnd) / 1000;
    if (Math.abs(media.currentTime - nextTime) > .0005) media.currentTime = nextTime;
  } else if (playing) {
    startedAt = performance.now();
    startingPosition = playhead;
  }
  drawPlayhead();
}

function drawPlayhead() {
  seeker.value = playhead;
  seeker.setAttribute("aria-valuetext", Captions.timestamp(playhead));
  previewTime.value = Captions.timestamp(playhead);
  $("playhead").style.left = 100 * playhead / trackEnd + "%";
  const text = cues.filter((cue) => cue.start <= playhead && cue.end > playhead).map((cue) => cue.text).join("\n");
  const overlay = $("overlay");
  if (overlay.hidden === Boolean(text)) overlay.hidden = !text;
  if ($("overlay-text").textContent !== text) $("overlay-text").textContent = text;
}

function cueLabel(cue) {
  return Captions.timestamp(cue.start) + " – " + Captions.timestamp(cue.end);
}

function choose(cue) {
  if (cue.id !== selectedId) {
    if (!canDiscard()) return;
    fillForm(cue);
    drawTrack();
  }
  seek(cue.start);
}

function drawTrack() {
  trackEnd = Math.max(10000, videoEnd, ...cues.map((cue) => cue.end));
  playhead = Math.min(playhead, trackEnd);
  seeker.max = trackEnd;
  $("track-end").value = Captions.timestamp(trackEnd);
  const tracks = document.createDocumentFragment();
  for (const cue of cues) {
    const segment = document.createElement("button");
    segment.type = "button";
    segment.className = "segment" + (cue.id === selectedId ? " selected" : "");
    segment.style.left = 100 * cue.start / trackEnd + "%";
    segment.style.width = 100 * (cue.end - cue.start) / trackEnd + "%";
    segment.setAttribute("aria-label", cueLabel(cue) + ": " + cue.text);
    segment.title = cue.text;
    segment.addEventListener("click", () => choose(cue));
    tracks.append(segment);
  }
  $("cue-track").replaceChildren(tracks);
  $("empty").hidden = cues.length > 0;
  $("export-srt").disabled = !cues.length;
  $("export-vtt").disabled = !cues.length;
  drawList();
  drawPlayhead();
}

function drawList() {
  const warnings = Captions.analyze(cues, videoEnd);
  const query = $("search").value.trim().toLowerCase();
  const filtered = cues.filter((cue) => (!query || cue.text.toLowerCase().includes(query)) &&
    (!$("issues-only").checked || warnings.get(cue.id).size));
  const list = document.createDocumentFragment();
  for (const cue of filtered) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "row";
    if (cue.id === selectedId) row.setAttribute("aria-current", "true");
    for (const [className, text] of [
      ["row-title", cueLabel(cue)], ["row-text", cue.text], ["row-issues", [...warnings.get(cue.id)].join(" · ")]
    ]) {
      const span = document.createElement("span");
      span.className = className;
      span.textContent = text;
      row.append(span);
    }
    row.addEventListener("click", () => choose(cue));
    list.append(row);
  }
  if (cues.length && !filtered.length) {
    const empty = document.createElement("p");
    empty.className = "no-result";
    empty.textContent = "No captions match these filters.";
    list.append(empty);
  }
  $("cue-list").replaceChildren(list);
  const flagged = [...warnings.values()].filter((issues) => issues.size).length;
  $("cue-count").textContent = cues.length + (cues.length === 1 ? " cue" : " cues") + " · " + flagged + " flagged";
}

function stop() {
  playing = false;
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  media.pause();
  $("play").textContent = "▶";
  $("play").setAttribute("aria-label", "Play");
}

function tick(now) {
  if (!playing) return;
  playhead = Math.round(videoEnd ? media.currentTime * 1000 : startingPosition + now - startedAt);
  const playingCue = loop && currentCue();
  const playbackEnd = videoEnd || trackEnd;
  if (playingCue && playhead >= Math.min(playingCue.end, playbackEnd) && playingCue.start < playbackEnd) {
    seek(playingCue.start);
    if (videoEnd && media.paused) media.play().catch(() => { stop(); message("Could not loop the video.", true); });
  } else if (playhead >= playbackEnd || (videoEnd && media.ended)) {
    seek(playbackEnd);
    stop();
    return;
  }
  drawPlayhead();
  frame = requestAnimationFrame(tick);
}

async function togglePlay() {
  if (playing) { stop(); return; }
  const target = loop && currentCue();
  if (target && (playhead < target.start || playhead >= target.end) && (!videoEnd || target.start < videoEnd)) seek(target.start);
  else if (playhead >= (videoEnd || trackEnd)) seek(0);
  const urlAtStart = videoUrl;
  playing = true;
  if (videoEnd) {
    try { await media.play(); }
    catch { if (urlAtStart === videoUrl && playing) { stop(); message("The browser could not play the video.", true); } return; }
  }
  if (!playing || urlAtStart !== videoUrl) return;
  startedAt = performance.now();
  startingPosition = playhead;
  $("play").textContent = "Ⅱ";
  $("play").setAttribute("aria-label", "Pause");
  frame = requestAnimationFrame(tick);
}

function setLoop(enabled) {
  loop = enabled;
  $("loop").setAttribute("aria-pressed", String(enabled));
}

$("play").addEventListener("click", togglePlay);
$("loop").addEventListener("click", () => setLoop(!loop));
seeker.addEventListener("input", () => seek(Number(seeker.value)));
$("timeline").addEventListener("click", (event) => {
  if (event.target.closest(".segment")) return;
  const rect = $("timeline").getBoundingClientRect();
  if (rect.width) seek((event.clientX - rect.left) * trackEnd / rect.width);
});
document.addEventListener("keydown", (event) => {
  if (event.code === "Space" && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
      !event.target.closest("input,textarea,button,a,summary,[contenteditable]")) {
    event.preventDefault();
    togglePlay();
  }
});

$("media-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  openedMedia = file;
  stop();
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoEnd = 0;
  const objectUrl = videoUrl = URL.createObjectURL(file);
  $("blank").hidden = false;
  $("source-name").textContent = "Opening video…";
  drawTrack();
  media.onloadedmetadata = () => {
    if (objectUrl !== videoUrl) return;
    if (!Number.isFinite(media.duration) || media.duration <= 0) {
      message("This video has no usable duration.", true);
      $("source-name").textContent = "Video unavailable";
      return;
    }
    videoEnd = Math.min(Captions.MAX_TIME, Math.round(media.duration * 1000));
    $("blank").hidden = true;
    $("source-name").textContent = file.name;
    drawTrack();
    seek(0);
    message("Media ready. Generate or import captions, then review them here.");
  };
  media.onerror = () => {
    if (objectUrl !== videoUrl) return;
    stop();
    videoEnd = 0;
    $("blank").hidden = false;
    $("source-name").textContent = "Video unavailable";
    drawTrack();
    message("This browser cannot preview the recording. AI generation can still try to read its audio.", true);
  };
  media.src = objectUrl;
});

$("caption-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const request = ++importGeneration;
  if (file.size > 2 * 1024 * 1024) { message("Choose an SRT or VTT file under 2 MB.", true); return; }
  try {
    const result = Captions.parse(await file.text());
    if (request !== importGeneration) return;
    if (!result.cues.length) { message("No valid timed captions were found. Your current track is still open.", true); return; }
    if (!canDiscard() || (cues.length && !confirm("Replace this track with " + result.cues.length + " imported cues?"))) return;
    cues = result.cues.map((cue) => ({ ...cue, id: id() }));
    fillForm(cues[0]);
    saveProject("Imported " + cues.length + " cues." + (result.invalid ? " Skipped " + result.invalid + " invalid or excess blocks." : ""));
    seek(cues[0].start);
  } catch {
    if (request === importGeneration) message("The subtitle file could not be read.", true);
  }
});

$("sample").addEventListener("click", () => {
  if (!canDiscard() || cues.length) return;
  cues = [
    { start: 0, end: 2300, text: "The best cuts tell a story." },
    { start: 2450, end: 5330, text: "Time your captions with the rhythm\nof the speaker." },
    { start: 5610, end: 8200, text: "Leave enough time for the viewer to read." }
  ].map((cue) => ({ ...cue, id: id() }));
  fillForm(cues[0]);
  saveProject("Sample captions loaded.");
  seek(0);
});

$("new-cue").addEventListener("click", () => {
  if (!canDiscard()) return;
  fillForm(null);
  drawTrack();
  textInput.focus();
});
editor.addEventListener("input", () => { clearError(); refreshEditor(); });
$("mark-in").addEventListener("click", () => { startInput.value = Captions.timestamp(playhead); clearError(); refreshEditor(); });
$("mark-out").addEventListener("click", () => { endInput.value = Captions.timestamp(playhead); clearError(); refreshEditor(); });

editor.addEventListener("submit", (event) => {
  event.preventDefault();
  clearError();
  const cue = {
    id: selectedId ?? id(), start: Captions.parseTime(startInput.value),
    end: Captions.parseTime(endInput.value), text: Captions.normalizeText(textInput.value)
  };
  if (!Captions.validCue(cue)) {
    const field = cue.start === null ? startInput : cue.end === null || cue.end <= cue.start ? endInput : textInput;
    field.setAttribute("aria-invalid", "true");
    field.focus();
    message("Use HH:MM:SS.mmm, enter text, and set an end after the start.", true);
    return;
  }
  if (!selectedId && cues.length >= Captions.MAX_CUES) { message("This track already has 2,000 cues.", true); return; }
  cues = Captions.sort(cues.filter((existing) => existing.id !== cue.id).concat(cue));
  fillForm(cue);
  saveProject("Cue saved.");
});

$("delete").addEventListener("click", () => {
  if (!selectedId || !confirm("Delete this cue and its edits?")) return;
  cues = cues.filter((cue) => cue.id !== selectedId);
  fillForm(null);
  saveProject("Cue deleted.");
});

$("split").addEventListener("click", () => {
  const cue = currentCue();
  if (!cue || !canDiscard()) return;
  if (cues.length >= Captions.MAX_CUES) { message("This track already has 2,000 cues.", true); return; }
  const pair = Captions.split(cue, playhead);
  if (!pair) { message("Move the playhead inside a cue that has at least two words.", true); return; }
  pair[1].id = id();
  cues = Captions.sort(cues.filter((item) => item.id !== cue.id).concat(pair));
  fillForm(pair[1]);
  saveProject("Cue split at " + Captions.timestamp(playhead) + ".");
});

$("shift-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!cues.length) { message("Add or import captions first.", true); return; }
  if (!canDiscard()) return;
  const shift = Number($("shift").value);
  if (!Number.isSafeInteger(shift) || !shift) { message("Enter a nonzero offset in whole milliseconds.", true); return; }
  const moved = Captions.shift(cues, shift);
  if (!moved) { message("That offset moves one or more cues outside the supported time range.", true); return; }
  cues = moved;
  const selected = currentCue();
  fillForm(selected);
  saveProject("Shifted all cues by " + shift + " ms.");
  if (selected) seek(selected.start);
});

function exportTrack(format) {
  if (!cues.length) return;
  if (formValues().some((value, index) => value !== formSnapshot[index])) {
    message("Save or discard your cue edits before exporting.", true);
    return;
  }
  const type = format === "vtt" ? "text/vtt;charset=utf-8" : "application/x-subrip;charset=utf-8";
  const url = URL.createObjectURL(new Blob([Captions.serialize(cues, format)], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "captions." + format;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  message("Exported " + cues.length + " cues as " + format.toUpperCase() + ".");
}

$("export-srt").addEventListener("click", () => exportTrack("srt"));
$("export-vtt").addEventListener("click", () => exportTrack("vtt"));
$("search").addEventListener("input", drawList);
$("issues-only").addEventListener("change", drawList);

fillForm(cues[0]);
drawTrack();
if (cues.length) message("Restored " + cues.length + " saved cues. Open your video to preview them.");

const CaptionStudio = {
  source: () => openedMedia,
  useGenerated(drafts) {
    const valid = Array.isArray(drafts) ? Captions.sort(drafts.filter(Captions.validCue)).slice(0, Captions.MAX_CUES) : [];
    if (!valid.length || !canDiscard()) return 0;
    if (cues.length && !confirm("Replace this track with " + valid.length + " generated captions?")) return 0;
    cues = valid.map((cue) => ({ ...cue, id: id() }));
    fillForm(cues[0]);
    saveProject("AI captions generated.");
    seek(cues[0].start);
    return cues.length;
  }
};