import './audio-editor.css';

const $ = (id) => document.getElementById(id);
const DB_NAME = 'rr-audio-projects-v1';
const STORE_BLOBS = 'blobs';
const STORE_PROJECTS = 'projects';
const MAX_FILE_BYTES = 150 * 1024 * 1024;
const MAX_EXPORT_SECONDS = 15 * 60;
const DEFAULT_ZOOM = 48;
const MAX_HISTORY_STEPS = 100;
const TRACK_GUTTER_WIDTH = 220;
let dbPromise;
let audioContext = null;
let tracks = [];
let currentProjectId = null;
let playhead = 0;
let playbackStartedAt = 0;
let playbackOrigin = 0;
let activeSources = [];
let activeMasterNode = null;
let animationFrame = 0;
let pixelsPerSecond = DEFAULT_ZOOM;
let isPlaying = false;
let lastMixBlob = null;
let draggedTrackId = null;
let undoStack = [];
let redoStack = [];
let autosaveTimer = null;
const AUTOSAVE_DELAY_MS = 1200;

function snapshotTracks() {
  return tracks.map((track) => ({...track}));
}

function updateHistoryButtons() {
  const undo = $('aepUndo');
  const redo = $('aepRedo');
  if (undo) undo.disabled = undoStack.length === 0;
  if (redo) redo.disabled = redoStack.length === 0;
}

function recordUndoSnapshot(snapshot) {
  undoStack.push(snapshot);
  if (undoStack.length > MAX_HISTORY_STEPS) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function captureHistory() {
  recordUndoSnapshot(snapshotTracks());
}

function restoreTrackSnapshot(snapshot, message) {
  stopPlayback(false);
  tracks = snapshot.map((track) => ({...track}));
  playhead = Math.min(playhead, projectDuration());
  render();
  scheduleProjectAutosave();
  status(message);
}

function undoEdit() {
  if (!undoStack.length) return;
  redoStack.push(snapshotTracks());
  const previous = undoStack.pop();
  restoreTrackSnapshot(previous, 'RÜCKGÄNGIG · Bearbeitungsschritt wiederhergestellt.');
  updateHistoryButtons();
}

function redoEdit() {
  if (!redoStack.length) return;
  undoStack.push(snapshotTracks());
  const next = redoStack.pop();
  restoreTrackSnapshot(next, 'WIEDERHERGESTELLT · Bearbeitungsschritt erneut angewendet.');
  updateHistoryButtons();
}

function status(message, bad = false) {
  const el = $('aepStatus');
  if (el) {
    el.textContent = message;
    el.classList.toggle('error', bad);
  }
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function formatTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(s / 60);
  const whole = Math.floor(s % 60);
  const tenths = Math.floor((s - Math.floor(s)) * 10);
  return String(minutes).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + (tenths ? '.' + tenths : '');
}

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Audio-Projektspeicher konnte nicht geöffnet werden.'));
  });
  return dbPromise;
}

async function dbGet(store, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbPut(store, value, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite');
    const request = key === undefined
      ? transaction.objectStore(store).put(value)
      : transaction.objectStore(store).put(value, key);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error || request.error);
    transaction.onabort = () => reject(transaction.error || new Error('Speichern abgebrochen.'));
  });
}

async function dbGetAll(store) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

function getAudioContext() {
  if (!audioContext || audioContext.state === 'closed') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('Dieser Audiokontext wird von der Laufzeitumgebung nicht unterstützt.');
    audioContext = new Ctx();
  }
  return audioContext;
}

async function decodeBlob(blob) {
  const ctx = getAudioContext();
  const data = await blob.arrayBuffer();
  return await ctx.decodeAudioData(data.slice(0));
}

function projectDuration() {
  return tracks.reduce((max, track) => Math.max(max, track.offset + Math.max(0, track.trimEnd - track.trimStart)), 0);
}

function activeTracks() {
  const soloExists = tracks.some((track) => track.solo && !track.muted);
  return tracks.filter((track) => !track.muted && (!soloExists || track.solo));
}

function createTrack(name, blob, buffer, extra = {}) {
  const id = crypto.randomUUID();
  const blobKey = 'aep-' + id;
  return dbPut(STORE_BLOBS, blob, blobKey).then(() => ({
    id, blobKey, name: name || 'Unbenannter Track', artist: extra.artist || '',
    mime: blob.type || 'audio/mpeg', size: blob.size, duration: buffer.duration,
    offset: 0, trimStart: 0, trimEnd: buffer.duration, gain: 1, pan: 0,
    fadeIn: 0, fadeOut: 0, muted: false, solo: false, buffer
  }));
}

async function importFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  if (isPlaying) stopPlayback(false);
  let added = 0;
  const beforeImport = snapshotTracks();
  for (const file of files) {
    try {
      if (!file.type.startsWith('audio/') && !/\.(wav|mp3|ogg|m4a|flac|aac)$/i.test(file.name)) {
        throw new Error('Dateiformat wird nicht als Audiodatei erkannt.');
      }
      if (file.size > MAX_FILE_BYTES) throw new Error('Datei ist größer als 150 MB.');
      status('DEKODIERE · ' + file.name);
      const buffer = await decodeBlob(file);
      const track = await createTrack(file.name.replace(/\.[^.]+$/, ''), file, buffer);
      tracks.push(track);
      added += 1;
    } catch (error) {
      status('IMPORT FEHLGESCHLAGEN · ' + file.name + ' · ' + error.message, true);
    }
  }
  render();
  if (added) { recordUndoSnapshot(beforeImport); status(added + ' TRACK(S) IMPORTIERT · Projekt wird automatisch lokal gesichert.'); scheduleProjectAutosave(); }
}

async function loadLibraryOptions() {
  const select = $('aepLibraryTrack');
  if (!select) return;
  const bridge = window.recklessAudioLibrary;
  if (!bridge?.list) {
    select.innerHTML = '<option value="">Musikbibliothek gerade nicht verfügbar</option>';
    return;
  }
  try {
    select.innerHTML = '<option value="">Lade Musikbibliothek …</option>';
    const items = await bridge.list();
    select.innerHTML = '<option value="">Track auswählen …</option>' + items.map((item) =>
      '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.title) + ' — ' + escapeHtml(item.artist) + ' · ' + escapeHtml(item.source) + '</option>'
    ).join('');
    if (!items.length) select.innerHTML = '<option value="">Keine Tracks in der Bibliothek</option>';
    status('MUSIKBIBLIOTHEK BEREIT · ' + items.length + ' TRACKS');
  } catch (error) {
    select.innerHTML = '<option value="">Musikbibliothek konnte nicht geladen werden</option>';
    status('BIBLIOTHEK FEHLER · ' + error.message, true);
  }
}

async function importLibraryTrack() {
  const id = $('aepLibraryTrack')?.value;
  if (!id) { status('BITTE ZUERST EINEN TRACK AUSWÄHLEN.', true); return; }
  const bridge = window.recklessAudioLibrary;
  if (!bridge?.getBlob) { status('MUSIKBIBLIOTHEK NICHT VERFÜGBAR.', true); return; }
  try {
    if (isPlaying) stopPlayback(false);
    const beforeImport = snapshotTracks();
    status('LADE TRACK AUS DER PRIVATEN MUSIKBIBLIOTHEK …');
    const blob = await bridge.getBlob(id);
    const buffer = await decodeBlob(blob);
    const option = $('aepLibraryTrack').selectedOptions[0];
    const label = option?.textContent?.split(' — ')[0] || 'Bibliothek-Track';
    tracks.push(await createTrack(label, blob, buffer));
    recordUndoSnapshot(beforeImport);
    render();
    status('TRACK AUS MUSIKBIBLIOTHEK ÜBERNOMMEN · ' + label);
    scheduleProjectAutosave();
  } catch (error) {
    status('BIBLIOTHEK-IMPORT FEHLGESCHLAGEN · ' + error.message, true);
  }
}

function drawWaveform(canvas, buffer, color) {
  if (!canvas || !buffer) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.floor(rect.width * dpr));
  const height = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#0b0b0e';
  context.fillRect(0, 0, width, height);
  const data = buffer.getChannelData(0);
  const middle = height / 2;
  const samplesPerPixel = Math.max(1, Math.floor(data.length / width));
  context.strokeStyle = color;
  context.globalAlpha = 0.88;
  context.lineWidth = Math.max(1, dpr);
  context.beginPath();
  for (let x = 0; x < width; x += 1) {
    const start = x * samplesPerPixel;
    const end = Math.min(data.length, start + samplesPerPixel);
    let peak = 0;
    for (let i = start; i < end; i += 1) peak = Math.max(peak, Math.abs(data[i]));
    const bar = Math.max(1, peak * (height * 0.43));
    context.moveTo(x + 0.5, middle - bar);
    context.lineTo(x + 0.5, middle + bar);
  }
  context.stroke();
  context.globalAlpha = 1;
  context.strokeStyle = '#ffffff22';
  context.beginPath();
  context.moveTo(0, middle + 0.5);
  context.lineTo(width, middle + 0.5);
  context.stroke();
}

function rulerHtml(width, duration) {
  const step = duration > 300 ? 30 : duration > 120 ? 15 : 5;
  let html = '';
  for (let seconds = 0; seconds <= duration; seconds += step) {
    const left = seconds * pixelsPerSecond;
    html += '<span class="aep-ruler-mark" style="left:' + left + 'px">' + formatTime(seconds).replace('.0', '') + '</span>';
  }
  return html;
}

function render() {
  const duration = Math.max(60, Math.ceil(projectDuration() / 10) * 10);
  const width = Math.max(960, TRACK_GUTTER_WIDTH + duration * pixelsPerSecond);
  const content = $('aepTimelineContent');
  const trackList = $('aepTrackList');
  if (!content || !trackList) return;
  content.style.width = width + 'px';
  content.style.setProperty('--aep-second', pixelsPerSecond + 'px');
  $('aepRuler').innerHTML = rulerHtml(width, duration);
  $('aepTrackCount').textContent = tracks.length + (tracks.length === 1 ? ' SPUR' : ' SPUREN');
  $('aepDuration').textContent = formatTime(projectDuration()).replace('.0', '');
  $('aepPlayhead').max = String(Math.max(1, projectDuration()));
  $('aepPlayhead').value = String(Math.min(playhead, projectDuration()));
  $('aepPlayheadLabel').textContent = formatTime(playhead) + ' / ' + formatTime(projectDuration());
  if (!tracks.length) {
    trackList.innerHTML = '<div class="aep-empty"><b>DEIN AUDIO-PROJEKT IST NOCH LEER</b><span>Importiere Musik, Moderation oder Jingles, um deine erste Mehrspur-Produktion aufzubauen.</span></div>';
    return;
  }

  trackList.innerHTML = tracks.map((track, index) => {
    const clipWidth = Math.max(28, (track.trimEnd - track.trimStart) * pixelsPerSecond);
    const clipLeft = Math.max(0, track.offset * pixelsPerSecond);
    const hue = index % 2 ? '#00cfe3' : '#ff873b';
    return '<div class="aep-track" draggable="true" data-track-id="' + track.id + '">' +
      '<div class="aep-track-gutter">' +
        '<div class="aep-track-title"><span class="aep-track-number">' + String(index + 1).padStart(2, '0') + '</span><b title="' + escapeHtml(track.name) + '">' + escapeHtml(track.name) + '</b></div>' +
        '<div class="aep-track-buttons"><button class="mini ' + (track.muted ? 'is-on' : '') + '" data-action="mute" data-id="' + track.id + '" type="button" title="Stumm">M</button><button class="mini ' + (track.solo ? 'is-on' : '') + '" data-action="solo" data-id="' + track.id + '" type="button" title="Solo">S</button><button class="mini" data-action="split" data-id="' + track.id + '" type="button" title="Clip am Abspielkopf teilen">SPLIT</button><button class="danger-mini" data-action="remove" data-id="' + track.id + '" type="button" title="Spur entfernen">×</button></div>' +
        '<div class="aep-track-file">' + formatTime(track.duration) + ' · ' + (track.size / 1048576).toFixed(1) + ' MB</div>' +
      '</div>' +
      '<div class="aep-track-lane">' +
        '<div class="aep-clip" data-clip-id="' + track.id + '" style="left:' + clipLeft + 'px;width:' + clipWidth + 'px;--clip-color:' + hue + '">' +
          '<canvas class="aep-waveform" data-wave-id="' + track.id + '"></canvas>' +
          '<span class="aep-clip-label">' + escapeHtml(track.name) + '</span>' +
        '</div>' +
        '<div class="aep-playhead-line" style="left:' + (playhead * pixelsPerSecond) + 'px"></div>' +
      '</div>' +
      '<div class="aep-track-edit">' +
        '<label>START (SEK.)<input type="number" min="0" max="900" step="0.1" value="' + track.offset.toFixed(1) + '" data-field="offset" data-id="' + track.id + '"></label>' +
        '<label>IN (SEK.)<input type="number" min="0" max="' + track.duration.toFixed(2) + '" step="0.1" value="' + track.trimStart.toFixed(1) + '" data-field="trimStart" data-id="' + track.id + '"></label>' +
        '<label>OUT (SEK.)<input type="number" min="0" max="' + track.duration.toFixed(2) + '" step="0.1" value="' + track.trimEnd.toFixed(1) + '" data-field="trimEnd" data-id="' + track.id + '"></label>' +
        '<label>GAIN <output>' + Math.round(track.gain * 100) + '%</output><input type="range" min="0" max="2" step="0.01" value="' + track.gain + '" data-field="gain" data-id="' + track.id + '"></label>' +
        '<label>PAN <output>' + (track.pan < -0.02 ? 'L ' + Math.round(Math.abs(track.pan) * 100) : (track.pan > 0.02 ? 'R ' + Math.round(track.pan * 100) : 'C')) + '</output><input type="range" min="-1" max="1" step="0.01" value="' + track.pan + '" data-field="pan" data-id="' + track.id + '"></label>' +
        '<label>FADE IN (S.)<input type="number" min="0" max="30" step="0.1" value="' + track.fadeIn.toFixed(1) + '" data-field="fadeIn" data-id="' + track.id + '"></label>' +
        '<label>FADE OUT (S.)<input type="number" min="0" max="30" step="0.1" value="' + track.fadeOut.toFixed(1) + '" data-field="fadeOut" data-id="' + track.id + '"></label>' +
      '</div>' +
    '</div>';
  }).join('');

  for (const track of tracks) {
    const canvas = trackList.querySelector('[data-wave-id="' + track.id + '"]');
    const clip = trackList.querySelector('[data-clip-id="' + track.id + '"]');
    if (canvas && clip) {
      canvas.style.width = clip.style.width;
      canvas.style.height = '70px';
      drawWaveform(canvas, track.buffer, track.muted ? '#62666d' : (track.solo ? '#ff4a9b' : (tracks.indexOf(track) % 2 ? '#00cfe3' : '#ff873b')));
    }
  }
  bindTrackEvents();
}

function bindTrackEvents() {
  $('aepTrackList').querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const track = tracks.find((item) => item.id === button.dataset.id);
      if (!track) return;
      if (isPlaying) stopPlayback(false);
      if (button.dataset.action === 'split') {
        const timelineEnd = track.offset + (track.trimEnd - track.trimStart);
        if (playhead <= track.offset + 0.05 || playhead >= timelineEnd - 0.05) {
          status('TEILEN NICHT MÖGLICH · Abspielkopf muss innerhalb des Clips liegen.', true);
          return;
        }
        captureHistory();
        stopPlayback(false);
        const sourceSplit = track.trimStart + (playhead - track.offset);
        const rightClip = {
          ...track,
          id: crypto.randomUUID(),
          name: track.name + ' (2)',
          offset: playhead,
          trimStart: sourceSplit,
          fadeIn: 0
        };
        track.trimEnd = sourceSplit;
        track.fadeOut = 0;
        tracks.splice(tracks.indexOf(track) + 1, 0, rightClip);
        render();
        status('CLIP GETEILT · ' + track.name + ' bei ' + formatTime(playhead));
        scheduleProjectAutosave();
        return;
      } else {
        captureHistory();
        if (button.dataset.action === 'remove') {
          stopPlayback();
          tracks = tracks.filter((item) => item.id !== track.id);
        } else if (button.dataset.action === 'mute') track.muted = !track.muted;
        else if (button.dataset.action === 'solo') track.solo = !track.solo;
      }
      render();
      scheduleProjectAutosave();
    });
  });

  $('aepTrackList').querySelectorAll('[data-field]').forEach((input) => {
    const update = () => {
      const track = tracks.find((item) => item.id === input.dataset.id);
      if (!track) return;
      const field = input.dataset.field;
      let value = Number(input.value);
      if (!Number.isFinite(value)) return;
      if (isPlaying) stopPlayback(false);
      if (field === 'offset') value = Math.max(0, Math.min(900, value));
      if (field === 'trimStart') value = Math.max(0, Math.min(track.trimEnd - 0.05, value));
      if (field === 'trimEnd') value = Math.max(track.trimStart + 0.05, Math.min(track.duration, value));
      if (field === 'gain') value = Math.max(0, Math.min(2, value));
      if (field === 'pan') value = Math.max(-1, Math.min(1, value));
      if (field === 'fadeIn' || field === 'fadeOut') value = Math.max(0, Math.min(30, value));
      if (input.type !== 'range') captureHistory();
      track[field] = value;
      scheduleProjectAutosave();
      if (input.type === 'range') {
        const output = input.parentElement.querySelector('output');
        if (output) output.value = field === 'pan'
          ? (value < -0.02 ? 'L ' + Math.round(Math.abs(value) * 100) : (value > 0.02 ? 'R ' + Math.round(value * 100) : 'C'))
          : Math.round(value * 100) + '%';
      }
      render();
    };
    if (input.type === 'range') {
      let historyCaptured = false;
      const beginRangeEdit = () => {
        if (!historyCaptured) { captureHistory(); historyCaptured = true; }
      };
      input.addEventListener('pointerdown', beginRangeEdit);
      input.addEventListener('keydown', beginRangeEdit);
      input.addEventListener('input', () => {
        beginRangeEdit();
        const track = tracks.find((item) => item.id === input.dataset.id);
        if (!track) return;
        if (isPlaying) stopPlayback(false);
        const field = input.dataset.field;
        const value = Number(input.value);
        track[field] = field === 'pan' ? Math.max(-1, Math.min(1, value)) : Math.max(0, Math.min(2, value));
        const output = input.parentElement.querySelector('output');
        if (output) output.value = field === 'pan'
          ? (track.pan < -0.02 ? 'L ' + Math.round(Math.abs(track.pan) * 100) : (track.pan > 0.02 ? 'R ' + Math.round(track.pan * 100) : 'C'))
          : Math.round(track.gain * 100) + '%';
      });
      input.addEventListener('change', () => {
        if (historyCaptured) { scheduleProjectAutosave(); render(); }
        historyCaptured = false;
      });
    } else {
      input.addEventListener('change', update);
    }
  });

  $('aepTrackList').querySelectorAll('.aep-clip').forEach((clip) => {
    let startX = 0;
    let startOffset = 0;
    let beforeDrag = null;
    let moved = false;
    clip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const track = tracks.find((item) => item.id === clip.dataset.clipId);
      if (!track) return;
      if (isPlaying) stopPlayback(false);
      startX = event.clientX;
      startOffset = track.offset;
      beforeDrag = snapshotTracks();
      moved = false;
      clip.setPointerCapture(event.pointerId);
      const move = (moveEvent) => {
        const delta = moveEvent.clientX - startX;
        if (Math.abs(delta) > 2) moved = true;
        if (moved) {
          track.offset = Math.max(0, startOffset + delta / pixelsPerSecond);
          clip.style.left = (track.offset * pixelsPerSecond) + 'px';
          $('aepTrackList').querySelectorAll('[data-field="offset"][data-id="' + track.id + '"]').forEach((field) => field.value = track.offset.toFixed(1));
        }
      };
      const up = () => {
        clip.removeEventListener('pointermove', move);
        clip.removeEventListener('pointerup', up);
        if (moved) {
          $('aepDuration').textContent = formatTime(projectDuration());
          recordUndoSnapshot(beforeDrag);
          status('CLIP VERSCHOBEN · ' + track.name);
          scheduleProjectAutosave();
        }
      };
      clip.addEventListener('pointermove', move);
      clip.addEventListener('pointerup', up);
    });
  });

  $('aepTrackList').querySelectorAll('.aep-track').forEach((row) => {
    row.addEventListener('dragstart', (event) => {
      if (event.target.closest('button,input,select,.aep-clip')) { event.preventDefault(); return; }
      draggedTrackId = row.dataset.trackId;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', draggedTrackId);
    });
    row.addEventListener('dragover', (event) => { if (draggedTrackId) { event.preventDefault(); row.classList.add('is-drop-target'); } });
    row.addEventListener('dragleave', () => row.classList.remove('is-drop-target'));
    row.addEventListener('drop', (event) => {
      event.preventDefault();
      row.classList.remove('is-drop-target');
      const targetId = row.dataset.trackId;
      const from = tracks.findIndex((item) => item.id === draggedTrackId);
      const to = tracks.findIndex((item) => item.id === targetId);
      if (from >= 0 && to >= 0 && from !== to) {
        if (isPlaying) stopPlayback(false);
        captureHistory();
        const [item] = tracks.splice(from, 1);
        tracks.splice(to, 0, item);
        render();
        scheduleProjectAutosave();
      }
      draggedTrackId = null;
    });
    row.addEventListener('dragend', () => { draggedTrackId = null; row.classList.remove('is-drop-target'); });
  });
}

function stopSources() {
  for (const source of activeSources) {
    try { source.stop(); } catch (_) {}
    try { source.disconnect(); } catch (_) {}
  }
  activeSources = [];
  if (activeMasterNode) {
    try { activeMasterNode.disconnect(); } catch (_) {}
    activeMasterNode = null;
  }
}

function pausePlayback() {
  if (!isPlaying || !audioContext) return;
  playhead = playbackOrigin + Math.max(0, audioContext.currentTime - playbackStartedAt);
  stopPlayback(false);
  status('PAUSE · Abspielposition bei ' + formatTime(playhead));
}

function stopPlayback(reset = false) {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  animationFrame = 0;
  stopSources();
  isPlaying = false;
  if (reset) playhead = 0;
  renderTransport();
}

function renderTransport() {
  const max = projectDuration();
  $('aepPlayhead').value = String(Math.min(playhead, max));
  $('aepPlayheadLabel').textContent = formatTime(playhead) + ' / ' + formatTime(max);
  $('aepTrackList').querySelectorAll('.aep-playhead-line').forEach((line) => {
    line.style.left = (playhead * pixelsPerSecond) + 'px';
  });
}

function effectiveFades(track) {
  const length = Math.max(0, track.trimEnd - track.trimStart);
  let fadeIn = Math.min(Math.max(0, track.fadeIn), length);
  let fadeOut = Math.min(Math.max(0, track.fadeOut), length);
  const total = fadeIn + fadeOut;
  if (total > length && total > 0) {
    const scale = length / total;
    fadeIn *= scale;
    fadeOut *= scale;
  }
  return {length, fadeIn, fadeOut};
}

function createMasterBus(context) {
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -8;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;
  compressor.connect(context.destination);
  return compressor;
}

function scheduleTrack(context, track, startAt, elapsed, masterBus) {
  const sourceOffset = track.trimStart + Math.max(0, elapsed - track.offset);
  const remaining = track.trimEnd - sourceOffset;
  if (remaining <= 0) return;
  const when = startAt + Math.max(0, track.offset - elapsed);
  const source = context.createBufferSource();
  const gainNode = context.createGain();
  const panner = context.createStereoPanner();
  panner.pan.setValueAtTime(Math.max(-1, Math.min(1, track.pan || 0)), when);
  source.buffer = track.buffer;
  const {fadeIn, fadeOut} = effectiveFades(track);
  const localElapsed = Math.max(0, elapsed - track.offset);
  const startGain = fadeIn > 0 && localElapsed < fadeIn ? track.gain * (localElapsed / fadeIn) : track.gain;
  gainNode.gain.setValueAtTime(startGain, when);
  if (fadeIn > localElapsed) {
    gainNode.gain.linearRampToValueAtTime(track.gain, when + Math.max(0.001, fadeIn - localElapsed));
  }
  const endTimeline = track.offset + (track.trimEnd - track.trimStart);
  const fadeOutStart = endTimeline - fadeOut;
  if (fadeOut > 0 && elapsed < endTimeline && elapsed > fadeOutStart) {
    gainNode.gain.setValueAtTime(track.gain * Math.max(0, (endTimeline - elapsed) / fadeOut), when);
    gainNode.gain.linearRampToValueAtTime(0, when + Math.max(0.001, endTimeline - elapsed));
  } else if (fadeOut > 0) {
    gainNode.gain.setValueAtTime(track.gain, Math.max(when, startAt + Math.max(0, fadeOutStart - elapsed)));
    gainNode.gain.linearRampToValueAtTime(0, startAt + Math.max(0.001, endTimeline - elapsed));
  }
  source.connect(gainNode).connect(panner).connect(masterBus);
  source.start(when, sourceOffset, remaining);
  activeSources.push(source);
}

async function play() {
  if (!tracks.length) { status('KEINE SPUREN · Bitte zuerst Audiodateien importieren.', true); return; }
  const playableTracks = activeTracks();
  if (!playableTracks.length) { status('KEINE HÖRBAREN SPUREN · Bitte Mute/Solo prüfen.', true); return; }
  if (playhead >= projectDuration()) playhead = 0;
  try {
    const context = getAudioContext();
    if (context.state === 'suspended') await context.resume();
    stopSources();
    const masterBus = createMasterBus(context);
    activeMasterNode = masterBus;
    const startAt = context.currentTime + 0.03;
    playbackStartedAt = startAt;
    playbackOrigin = playhead;
    isPlaying = true;
    playableTracks.forEach((track) => scheduleTrack(context, track, startAt, playhead, masterBus));
    status('WIEDERGABE LÄUFT · ' + playableTracks.length + ' AKTIVE SPUREN');
    const tick = () => {
      if (!isPlaying) return;
      playhead = playbackOrigin + Math.max(0, context.currentTime - playbackStartedAt);
      if (playhead >= projectDuration()) {
        playhead = projectDuration();
        stopPlayback(false);
        status('MIXDOWN ERREICHT DAS ENDE.');
        return;
      }
      renderTransport();
      animationFrame = requestAnimationFrame(tick);
    };
    animationFrame = requestAnimationFrame(tick);
  } catch (error) {
    stopPlayback(false);
    status('WIEDERGABE-FEHLER · ' + error.message, true);
  }
}

function drawRuler() {
  const duration = Math.max(60, Math.ceil(projectDuration() / 10) * 10);
  $('aepRuler').innerHTML = rulerHtml(duration * pixelsPerSecond, duration);
}

function encodeWav(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataLength = frames * channels * bytesPerSample;
  const array = new ArrayBuffer(44 + dataLength);
  const view = new DataView(array);
  const writeString = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
  writeString(0, 'RIFF'); view.setUint32(4, 36 + dataLength, true); writeString(8, 'WAVE');
  writeString(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, channels, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true); view.setUint16(34, 16, true);
  writeString(36, 'data'); view.setUint32(40, dataLength, true);
  const channelData = Array.from({length: channels}, (_, index) => buffer.getChannelData(index));
  let peak = 0;
  for (const channel of channelData) {
    for (let i = 0; i < frames; i += 1) peak = Math.max(peak, Math.abs(channel[i]));
  }
  const peakSafetyGain = peak > 0.98 ? 0.98 / peak : 1;
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][i] * peakSafetyGain));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([array], {type: 'audio/wav'});
}

async function renderMixdown() {
  const duration = projectDuration();
  if (!duration || !activeTracks().length) throw new Error('Keine abspielbaren Spuren im Projekt.');
  if (duration > MAX_EXPORT_SECONDS) throw new Error('Der Mixdown ist länger als 15 Minuten. Bitte das Projekt in kürzere Abschnitte teilen.');
  const sampleRate = 44100;
  const frameCount = Math.ceil(duration * sampleRate);
  status('RENDERING · ' + formatTime(duration) + ' · Offline-Mix wird berechnet …');
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) throw new Error('Offline-Audio-Rendering wird von dieser Laufzeitumgebung nicht unterstützt.');
  const offline = new OfflineCtx(2, frameCount, sampleRate);
  const masterBus = createMasterBus(offline);
  for (const track of activeTracks()) {
    const source = offline.createBufferSource();
    const gainNode = offline.createGain();
    const panner = offline.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, track.pan || 0)), track.offset);
    source.buffer = track.buffer;
    const {length, fadeIn, fadeOut} = effectiveFades(track);
    gainNode.gain.setValueAtTime(0, track.offset);
    if (fadeIn > 0) gainNode.gain.linearRampToValueAtTime(track.gain, track.offset + fadeIn);
    else gainNode.gain.setValueAtTime(track.gain, track.offset);
    if (fadeOut > 0) {
      gainNode.gain.setValueAtTime(track.gain, track.offset + length - fadeOut);
      gainNode.gain.linearRampToValueAtTime(0, track.offset + length);
    } else {
      gainNode.gain.setValueAtTime(track.gain, track.offset + length);
    }
    source.connect(gainNode).connect(panner).connect(masterBus);
    source.start(track.offset, track.trimStart, length);
  }
  const rendered = await offline.startRendering();
  return encodeWav(rendered);
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function safeFileName(value) {
  return (String(value || 'reckless-production').trim().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '') || 'reckless-production');
}

async function exportWav(saveToLibrary = false) {
  if (saveToLibrary) {
    const expectedBytes = 44 + Math.ceil(projectDuration() * 44100) * 2 * 2;
    if (expectedBytes > 100 * 1024 * 1024) {
      status('CLOUD-SPEICHERLIMIT · Dieser WAV-Mixdown wäre größer als 100 MB. Bitte lokal exportieren oder das Projekt kürzen.', true);
      return;
    }
  }
  const button = saveToLibrary ? $('aepSaveToLibrary') : $('aepExportWav');
  if (button) button.disabled = true;
  try {
    stopPlayback(false);
    lastMixBlob = await renderMixdown();
    const projectName = $('aepProjectName').value || 'Reckless Production';
    const fileName = safeFileName(projectName) + '.wav';
    if (saveToLibrary) {
      const bridge = window.recklessAudioLibrary;
      if (!bridge?.addBlob) throw new Error('Musikbibliothek ist nicht verfügbar.');
      const result = await bridge.addBlob(lastMixBlob, {title: projectName, artist: $('aepMixArtist').value});
      await loadLibraryOptions();
      status('MIXDOWN IN MUSIKBIBLIOTHEK GESPEICHERT · ' + result.source);
    } else {
      downloadBlob(lastMixBlob, fileName);
      status('WAV MIXDOWN ERSTELLT · ' + fileName);
    }
  } catch (error) {
    status('MIXDOWN FEHLGESCHLAGEN · ' + error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

async function refreshProjectOptions() {
  const select = $('aepProjectSelect');
  const projects = (await dbGetAll(STORE_PROJECTS)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  select.innerHTML = '<option value="">Projekt auswählen …</option>' + projects.map((project) =>
    '<option value="' + escapeHtml(project.id) + '">' + escapeHtml(project.name) + ' · ' + new Date(project.updatedAt).toLocaleString('de-DE') + '</option>'
  ).join('');
}

function scheduleProjectAutosave() {
  if (!tracks.length && !currentProjectId) return;
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(async () => {
    autosaveTimer = null;
    try {
      await saveProject(true);
    } catch (error) {
      status('AUTOSAVE FEHLGESCHLAGEN · ' + error.message, true);
    }
  }, AUTOSAVE_DELAY_MS);
}

async function saveProject(autosave = false) {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
  }
  const name = $('aepProjectName').value.trim() || 'Unbenannte Produktion';
  const id = currentProjectId || crypto.randomUUID();
  const metadata = tracks.map(({buffer, ...track}) => track);
  await dbPut(STORE_PROJECTS, {id, name, tracks: metadata, updatedAt: new Date().toISOString()});
  currentProjectId = id;
  await refreshProjectOptions();
  $('aepProjectSelect').value = id;
  status((autosave ? 'AUTOSAVE ABGESCHLOSSEN' : 'PROJEKT GESPEICHERT') + ' · ' + name + ' · ' + tracks.length + ' SPUREN');
}

async function loadProject() {
  const id = $('aepProjectSelect').value;
  if (!id) { status('BITTE EIN GESPEICHERTES PROJEKT AUSWÄHLEN.', true); return; }
  try {
    if (tracks.length || currentProjectId) await saveProject(true);
  } catch (error) {
    status('AKTUELLES PROJEKT KANN NICHT GESICHERT WERDEN · ' + error.message, true);
    return;
  }
  if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null; }
  stopPlayback(true);
  try {
    const project = await dbGet(STORE_PROJECTS, id);
    if (!project) throw new Error('Projekt wurde nicht gefunden.');
    const restored = [];
    for (const metadata of project.tracks) {
      const blob = await dbGet(STORE_BLOBS, metadata.blobKey);
      if (!blob) throw new Error('Audiodatei fehlt: ' + metadata.name + '. Projektdateien sind lokal an diesen PC gebunden.');
      const buffer = await decodeBlob(blob);
      restored.push({...metadata, pan: Number.isFinite(metadata.pan) ? Math.max(-1, Math.min(1, metadata.pan)) : 0, buffer});
    }
    tracks = restored;
    undoStack = [];
    redoStack = [];
    updateHistoryButtons();
    currentProjectId = project.id;
    $('aepProjectName').value = project.name;
    playhead = 0;
    render();
    status('PROJEKT GELADEN · ' + project.name);
  } catch (error) {
    status('PROJEKT KANN NICHT GELADEN WERDEN · ' + error.message, true);
  }
}

async function newProject() {
  if (tracks.length && !confirm('Neues Projekt starten? Das aktuelle Projekt wird vorher automatisch lokal gesichert.')) return;
  try {
    if (tracks.length || currentProjectId) await saveProject(true);
  } catch (error) {
    status('PROJEKT KANN NICHT GESICHERT WERDEN · ' + error.message, true);
    return;
  }
  if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null; }
  stopPlayback(true);
  tracks = [];
  undoStack = [];
  redoStack = [];
  updateHistoryButtons();
  currentProjectId = null;
  $('aepProjectName').value = 'Neue Radioproduktion';
  render();
  status('NEUES PROJEKT · Bereit für Audio-Import.');
}

function renderPlayheadTick() {
  if (!isPlaying) return;
  renderTransport();
  animationFrame = requestAnimationFrame(renderPlayheadTick);
}

function init() {
  $('aepFileInput').addEventListener('change', async (event) => {
    await importFiles(event.target.files);
    event.target.value = '';
  });
  $('aepRefreshLibrary').addEventListener('click', loadLibraryOptions);
  $('aepImportLibrary').addEventListener('click', importLibraryTrack);
  $('aepSaveProject').addEventListener('click', async () => {
    try { await saveProject(); } catch (error) { status('PROJEKT-SPEICHERFEHLER · ' + error.message, true); }
  });
  $('aepLoadProject').addEventListener('click', loadProject);
  $('aepNewProject').addEventListener('click', newProject);
  $('aepProjectName').addEventListener('input', scheduleProjectAutosave);
  $('aepPlay').addEventListener('click', play);
  $('aepUndo').addEventListener('click', undoEdit);
  $('aepRedo').addEventListener('click', redoEdit);
  $('aepPause').addEventListener('click', pausePlayback);
  $('aepStop').addEventListener('click', () => { stopPlayback(true); status('STOP · Abspielposition zurückgesetzt.'); });
  $('aepPlayhead').addEventListener('input', (event) => {
    if (isPlaying) stopPlayback(false);
    playhead = Number(event.target.value);
    renderTransport();
  });
  $('aepRuler').addEventListener('click', (event) => {
    if (isPlaying) stopPlayback(false);
    const rect = $('aepRuler').getBoundingClientRect();
    playhead = Math.max(0, (event.clientX - rect.left) / pixelsPerSecond);
    playhead = Math.min(playhead, projectDuration());
    renderTransport();
  });
  document.addEventListener('keydown', (event) => {
    if (!$('audioeditor')?.classList.contains('active')) return;
    if (event.target?.closest?.('input,textarea,select,button,[contenteditable="true"]')) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redoEdit(); else undoEdit();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'y') {
      event.preventDefault(); redoEdit(); return;
    }
    if (event.code !== 'Space' || event.repeat) return;
    event.preventDefault();
    if (isPlaying) pausePlayback();
    else play();
  });
  $('aepZoom').addEventListener('input', (event) => {
    pixelsPerSecond = Number(event.target.value) || DEFAULT_ZOOM;
    render();
  });
  $('aepClearTracks').addEventListener('click', () => {
    if (!tracks.length || !confirm('Alle Spuren aus diesem Projekt entfernen? Gespeicherte Audiodateien und Projekte werden nicht gelöscht.')) return;
    captureHistory();
    stopPlayback(true);
    tracks = [];
    render();
    scheduleProjectAutosave();
    status('ALLE SPUREN AUS DEM PROJEKT ENTFERNT.');
  });
  $('aepExportWav').addEventListener('click', () => exportWav(false));
  $('aepSaveToLibrary').addEventListener('click', () => exportWav(true));
  refreshProjectOptions().catch((error) => status('PROJEKTINDEX FEHLER · ' + error.message, true));
  render();
  updateHistoryButtons();
  loadLibraryOptions();
  window.addEventListener('beforeunload', () => {
    stopPlayback(false);
    if (audioContext && audioContext.state !== 'closed') audioContext.close();
  });
}

init();
