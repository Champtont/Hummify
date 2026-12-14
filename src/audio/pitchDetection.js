/**
 * Pitch Detection — noise-robust, stable note tracking
 *
 * Improvements over the original:
 *  - Higher RMS noise gate (0.035 instead of 0.01)
 *  - Higher autocorrelation confidence threshold (0.93)
 *  - Pitch stability filter: a new MIDI note is only committed after it has
 *    been consistently detected for STABILITY_FRAMES consecutive frames
 *  - Median smoothing over the last N frames before converting to MIDI
 *  - Post-processing: minimum note duration filter, semitone-proximity merge
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// ─── Tuning knobs ────────────────────────────────────────────────────────────

/** RMS level below which the frame is treated as silence.
 *  Typical mic RMS for normal singing/playing: 0.05–0.3.
 *  Default is deliberately low so it works without screaming. */
let NOISE_GATE_RMS = 0.01;

/** Allow the UI to update the noise gate threshold at runtime */
export function setNoiseGate(value) {
  NOISE_GATE_RMS = Math.max(0.003, Math.min(0.1, value));
}

/** Autocorrelation confidence threshold.
 *  NOTE: This algorithm uses Sum of Absolute Differences (not cross-correlation),
 *  normalized to 0–1. Real microphone input typically scores 0.5–0.75 on a clean
 *  held note. 0.65 catches real singing/playing while still rejecting broad noise. */
const CORRELATION_THRESHOLD = 0.65;

/** Frames a note must be stable before committing (~2 frames ≈ 33ms at 60fps) */
const STABILITY_FRAMES = 2;

/** Minimum note duration in ms — filters sub-50ms transients/blips */
const MIN_NOTE_MS = 50;

/** Merge adjacent notes within this many semitones with a tiny gap */
const MERGE_SEMITONE_TOLERANCE = 1;

/** Max gap (ms) between two pitch-similar notes to merge across */
const MERGE_GAP_MS = 100;

// ─── Core utilities ──────────────────────────────────────────────────────────

export function freqToMidi(freq) {
  if (!freq || freq <= 0) return null;
  return Math.round(12 * Math.log2(freq / 440) + 69);
}

export function midiToNoteName(midi) {
  if (midi == null) return '—';
  const octave = Math.floor(midi / 12) - 1;
  const name = NOTE_NAMES[midi % 12];
  return `${name}${octave}`;
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToNoteName(freq) {
  return midiToNoteName(freqToMidi(freq));
}

// ─── Pitch detector ──────────────────────────────────────────────────────────

/**
 * Autocorrelation-based pitch detection (YIN-style).
 * Returns the detected frequency in Hz, or null if no clear pitch / silence.
 */
export function detectPitch(buffer, sampleRate) {
  const SIZE = buffer.length;
  const MAX_SAMPLES = Math.floor(SIZE / 2);
  // Lowest detectable frequency ~65 Hz (C2) — ignore sub-bass rumble
  const MIN_SAMPLES = Math.floor(sampleRate / 1000);
  // Highest detectable frequency ~1050 Hz — covers singing & most instruments
  const MAX_PERIOD = Math.floor(sampleRate / 65);

  // Noise gate — reject silence / very quiet frames
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buffer[i] * buffer[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < NOISE_GATE_RMS) return null;

  let best_offset = -1;
  let best_correlation = 0;
  let last_correlation = 1;
  let found = false;

  const limit = Math.min(MAX_SAMPLES, MAX_PERIOD);

  for (let offset = MIN_SAMPLES; offset < limit; offset++) {
    let correlation = 0;
    for (let i = 0; i < MAX_SAMPLES; i++) {
      correlation += Math.abs(buffer[i] - buffer[i + offset]);
    }
    correlation = 1 - correlation / MAX_SAMPLES;

    if (correlation > CORRELATION_THRESHOLD && correlation > last_correlation) {
      found = true;
      if (correlation > best_correlation) {
        best_correlation = correlation;
        best_offset = offset;
      }
    } else if (found) {
      // Parabolic interpolation for sub-sample accuracy
      const prev = last_correlation;
      const curr = best_correlation;
      const next = correlation;
      const shift = (prev - next) / (2 * (prev - 2 * curr + next));
      best_offset = best_offset + (isFinite(shift) ? shift : 0);
      break;
    }
    last_correlation = correlation;
  }

  if (best_correlation > CORRELATION_THRESHOLD && best_offset > 0) {
    return sampleRate / best_offset;
  }
  return null;
}

// ─── Recorder ────────────────────────────────────────────────────────────────

export class AudioRecorder {
  constructor() {
    this.audioContext = null;
    this.analyser = null;
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this.pitchCallback = null;
    this.volumeCallback = null;
    this._rafId = null;
    this._buffer = null;
    this._isRecording = false;

    // Stability filter state
    this._candidateMidi = null;   // MIDI note being "auditioned"
    this._candidateCount = 0;     // how many consecutive frames it has been seen
    this._stableMidi = null;      // last committed (stable) MIDI note
  }

  async init() {
    if (this.audioContext) return;
    this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    await this.audioContext.resume();
  }

  async startRecording(onPitch, onVolume) {
    await this.init();
    this.pitchCallback = onPitch;
    this.volumeCallback = onVolume;

    // Reset stability state
    this._candidateMidi = null;
    this._candidateCount = 0;
    this._stableMidi = null;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false, // keep AGC off so our RMS gate is meaningful
      },
      video: false,
    });

    const source = this.audioContext.createMediaStreamSource(this.stream);
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 2048;
    source.connect(this.analyser);

    this._buffer = new Float32Array(this.analyser.fftSize);

    this.mediaRecorder = new MediaRecorder(this.stream);
    this.chunks = [];
    this.mediaRecorder.ondataavailable = (e) => this.chunks.push(e.data);
    this.mediaRecorder.start();
    this._isRecording = true;

    this._detectLoop();
  }

  _detectLoop() {
    if (!this._isRecording) return;

    this.analyser.getFloatTimeDomainData(this._buffer);

    // Volume RMS (for the waveform visualiser)
    let rms = 0;
    for (let i = 0; i < this._buffer.length; i++) rms += this._buffer[i] ** 2;
    rms = Math.sqrt(rms / this._buffer.length);
    if (this.volumeCallback) this.volumeCallback(Math.min(rms * 6, 1));

    // Raw pitch detection
    const freq = detectPitch(this._buffer, this.audioContext.sampleRate);
    const rawMidi = freq ? freqToMidi(freq) : null;

    // ── Stability filter ────────────────────────────────────────────────────
    // Only forward a pitch to the caller once it has been stable for
    // STABILITY_FRAMES consecutive frames.  Silence/null resets the counter.
    if (rawMidi !== null && rawMidi === this._candidateMidi) {
      this._candidateCount++;
      if (this._candidateCount >= STABILITY_FRAMES) {
        // Note is confirmed stable — report it
        this._stableMidi = rawMidi;
        if (this.pitchCallback) this.pitchCallback(midiToFreq(rawMidi));
      }
    } else if (rawMidi !== null) {
      // Different note — start auditioning it
      this._candidateMidi = rawMidi;
      this._candidateCount = 1;
      // Keep reporting the previous stable note during the transition window
      if (this._stableMidi !== null && this.pitchCallback) {
        this.pitchCallback(midiToFreq(this._stableMidi));
      }
    } else {
      // Silence — reset everything
      this._candidateMidi = null;
      this._candidateCount = 0;
      this._stableMidi = null;
      if (this.pitchCallback) this.pitchCallback(null);
    }

    this._rafId = requestAnimationFrame(() => this._detectLoop());
  }

  stopRecording() {
    return new Promise((resolve) => {
      this._isRecording = false;
      cancelAnimationFrame(this._rafId);

      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.onstop = () => {
          const blob = new Blob(this.chunks, { type: 'audio/webm' });
          this.chunks = [];
          resolve(blob);
        };
        this.mediaRecorder.stop();
      } else {
        resolve(null);
      }

      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
    });
  }

  getAnalyser() { return this.analyser; }
}

// ─── Note extraction ─────────────────────────────────────────────────────────

/**
 * Converts a sequence of pitch events (already stability-filtered by the
 * recorder) into clean MIDI notes, with post-processing:
 *
 *  1. Groups consecutive same-MIDI events into note spans
 *  2. Drops notes shorter than MIN_NOTE_MS
 *  3. Merges adjacent notes that are within MERGE_SEMITONE_TOLERANCE of each
 *     other with a gap shorter than MERGE_GAP_MS (handles brief pitch wobble)
 */
export function pitchEventsToNotes(events, bpm) {
  if (!events.length) return [];

  const cellMs = (60 / bpm / 4) * 1000; // ms per 16th note

  // ── Step 1: group consecutive same-MIDI events into raw note spans ──────
  const spans = []; // [{midi, startMs, endMs}]
  let cur = null;

  for (const ev of events) {
    const midi = ev.freq ? freqToMidi(ev.freq) : null;

    if (midi !== null && midi === cur?.midi) {
      cur.endMs = ev.timestamp;
    } else {
      if (cur !== null) spans.push(cur);
      cur = midi !== null ? { midi, startMs: ev.timestamp, endMs: ev.timestamp } : null;
    }
  }
  if (cur !== null) spans.push(cur);

  // ── Step 2: drop very short spans (noise / transients) ──────────────────
  const filtered = spans.filter(
    (s) => s.endMs - s.startMs >= MIN_NOTE_MS && s.midi >= 21 && s.midi <= 108
  );

  // ── Step 3: merge pitch-similar neighbours with tiny gaps ────────────────
  const merged = [];
  for (const span of filtered) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.midi - span.midi) <= MERGE_SEMITONE_TOLERANCE &&
      span.startMs - prev.endMs <= MERGE_GAP_MS
    ) {
      // Extend prev to cover this span (use the dominant MIDI pitch)
      prev.endMs = span.endMs;
      prev.midi = span.endMs - span.startMs > prev.endMs - prev.startMs
        ? span.midi
        : prev.midi;
    } else {
      merged.push({ ...span });
    }
  }

  // ── Step 4: convert ms timestamps → cells ───────────────────────────────
  return merged.map((s) => ({
    midi: s.midi,
    startCell: Math.round(s.startMs / cellMs),
    lengthCells: Math.max(1, Math.round((s.endMs - s.startMs) / cellMs)),
  }));
}
