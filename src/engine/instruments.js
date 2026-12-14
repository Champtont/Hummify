import * as Tone from 'tone';

let instruments = {};

const SYNTH_CONFIGS = {
  synth: () => new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sawtooth' },
    envelope: { attack: 0.02, decay: 0.1, sustain: 0.5, release: 0.8 },
  }),

  piano: () => new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.005, decay: 0.5, sustain: 0.1, release: 1.2 },
  }),

  bass: () => new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'square' },
    envelope: { attack: 0.01, decay: 0.3, sustain: 0.6, release: 0.5 },
  }),

  lead: () => new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'square' },
    envelope: { attack: 0.01, decay: 0.05, sustain: 0.9, release: 0.4 },
  }),

  pad: () => {
    const reverb = new Tone.Reverb({ decay: 4, wet: 0.6 }).toDestination();
    const chorus = new Tone.Chorus(4, 2.5, 0.5).connect(reverb).start();
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.5, decay: 0.3, sustain: 0.8, release: 2 },
    }).connect(chorus);
    return synth;
  },

  drums: () => new Tone.PolySynth(Tone.MembraneSynth, {
    pitchDecay: 0.05,
    octaves: 6,
    envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.1 },
  }),

  strings: () => {
    const reverb = new Tone.Reverb({ decay: 2, wet: 0.4 }).toDestination();
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.3, decay: 0.1, sustain: 0.9, release: 1.5 },
    }).connect(reverb);
    return synth;
  },

  choir: () => {
    const reverb = new Tone.Reverb({ decay: 5, wet: 0.7 }).toDestination();
    const vibrato = new Tone.Vibrato(5, 0.2).connect(reverb);
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.4, decay: 0.2, sustain: 0.9, release: 2 },
    }).connect(vibrato);
    return synth;
  },
};

export async function ensureAudioContext() {
  await Tone.start();
}

export function getInstrument(type) {
  const key = type === 'original' ? 'synth' : type;
  if (!instruments[key]) {
    const factory = SYNTH_CONFIGS[key] || SYNTH_CONFIGS.synth;
    const synth = factory();
    // Connect to destination for simple synths (complex ones connect internally above)
    try { synth.toDestination(); } catch (_) {}
    instruments[key] = synth;
  }
  return instruments[key];
}

export function midiNoteToToneName(midi) {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(midi / 12) - 1;
  const name = noteNames[midi % 12];
  return `${name}${octave}`;
}

/**
 * Convert a cell index to Tone.js transport time string ("bars:beats:sixteenths").
 * Tone's default time signature is 4/4, so 1 bar = 4 beats = 16 sixteenths.
 * One "cell" = one 16th note.
 */
function cellToTransportTime(cell) {
  // Tone transport: "BAR:BEAT:SIXTEENTH" all zero-indexed
  const bar = Math.floor(cell / 16);
  const beat = Math.floor((cell % 16) / 4);
  const sixteenth = cell % 4;
  return `${bar}:${beat}:${sixteenth}`;
}

/**
 * Schedule a clip on the Tone transport.
 *
 * All timing is done in transport time so it stays perfectly in sync.
 * clipOffsetCells: how many cells into the clip playback should begin
 *                 (non-zero when the playhead starts mid-clip).
 * clipTransportCell: the transport cell position at which this clip's
 *                    audio/notes should fire.
 */
export function scheduleClip(clip, instrumentType, bpm, clipTransportCell, clipOffsetCells = 0) {
  const cellDuration = 60 / bpm / 4; // seconds per 16th note (for Player durations)

  // ── Original audio ──────────────────────────────────────────────────────────
  if (clip.preserveOriginal && clip.originalAudioBuffer) {
    try {
      const player = new Tone.Player(clip.originalAudioBuffer).toDestination();
      player.volume.value = -6;

      const audioOffset = clipOffsetCells * cellDuration;
      const duration = (clip.lengthCells - clipOffsetCells) * cellDuration;
      const transportTime = cellToTransportTime(clipTransportCell);

      Tone.getTransport().schedule((t) => {
        try {
          player.start(t, audioOffset, duration);
        } catch (e) {
          console.warn('Original audio playback error:', e);
        }
      }, transportTime);
    } catch (e) {
      console.warn('Original audio schedule error:', e);
    }
    return; // do NOT fall through to synth scheduling
  }

  // ── Synthesized instruments ──────────────────────────────────────────────────
  if (!clip.notes || clip.notes.length === 0) return;

  const synth = getInstrument(instrumentType);

  for (const note of clip.notes) {
    // Skip notes that have already finished before our clip offset
    if (note.startCell + note.lengthCells <= clipOffsetCells) continue;

    // The note's cell position within the clip, adjusted for mid-clip start
    const noteCellInClip = Math.max(0, note.startCell - clipOffsetCells);
    // Absolute transport cell when this note fires
    const noteTransportCell = clipTransportCell + noteCellInClip;
    const noteTransportTime = cellToTransportTime(noteTransportCell);

    const noteDur = note.lengthCells * cellDuration;
    const toneName = midiNoteToToneName(note.midi);

    try {
      Tone.getTransport().schedule((t) => {
        try {
          synth.triggerAttackRelease(toneName, noteDur, t);
        } catch (e) {
          console.warn('Note trigger error:', e);
        }
      }, noteTransportTime);
    } catch (e) {
      console.warn('Schedule error for note', toneName, e);
    }
  }
}

/**
 * Play a single note immediately (piano roll / keyboard preview).
 */
export function previewNote(instrumentType, midi, duration = 0.5) {
  if (instrumentType === 'original') return;
  const synth = getInstrument(instrumentType);
  const name = midiNoteToToneName(midi);
  synth.triggerAttackRelease(name, duration);
}

export function setVolume(instrumentType, volumeDb) {
  const synth = instruments[instrumentType === 'original' ? 'synth' : instrumentType];
  if (synth) synth.volume.value = volumeDb;
}

export function disposeAll() {
  Object.values(instruments).forEach((s) => { try { s.dispose(); } catch (_) {} });
  instruments = {};
}
