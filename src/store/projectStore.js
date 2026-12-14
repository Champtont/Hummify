import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { removeAudioBuffer, storeAudioBuffer, getAudioBuffer } from '../engine/audioBufferStore';

const CELLS_PER_BAR = 16; // 16th notes
const DEFAULT_BPM = 120;
const PIXELS_PER_CELL = 20;
const TOTAL_BARS = 32;

export const INSTRUMENTS = [
  { id: 'synth', name: 'Synth', icon: '🎹', type: 'synth' },
  { id: 'piano', name: 'Piano', icon: '🎼', type: 'piano' },
  { id: 'bass', name: 'Bass', icon: '🎸', type: 'bass' },
  { id: 'lead', name: 'Lead', icon: '🎺', type: 'lead' },
  { id: 'pad', name: 'Pad', icon: '🌊', type: 'pad' },
  { id: 'drums', name: 'Drums', icon: '🥁', type: 'drums' },
  { id: 'strings', name: 'Strings', icon: '🎻', type: 'strings' },
  { id: 'choir', name: 'Choir', icon: '🎵', type: 'choir' },
  { id: 'original', name: 'Original', icon: '🎤', type: 'original' },
];

const TRACK_COLORS = [
  'rgba(0, 245, 255, 0.15)',
  'rgba(255, 0, 110, 0.15)',
  'rgba(139, 0, 255, 0.15)',
  'rgba(255, 190, 11, 0.15)',
  'rgba(6, 214, 160, 0.15)',
  'rgba(255, 128, 0, 0.15)',
];

let nextClipId = 1;
let nextTrackId = 1;

function makeClip(overrides = {}) {
  return {
    id: `clip_${nextClipId++}`,
    startCell: 0,
    lengthCells: 16,
    name: 'Clip',
    notes: [],
    originalAudio: null,   // kept for legacy/display purposes
    preserveOriginal: false,
    ...overrides,
  };
}

function makeTrack(overrides = {}) {
  const id = nextTrackId++;
  return {
    id: `track_${id}`,
    name: `Track ${id}`,
    instrument: 'synth',
    volume: 80,
    muted: false,
    color: TRACK_COLORS[(id - 1) % TRACK_COLORS.length],
    clips: [],
    ...overrides,
  };
}

export const useStore = create(
  persist(
    (set, get) => ({
      // Project meta
      projectName: 'Untitled Project',
      bpm: DEFAULT_BPM,
      isPlaying: false,
      playheadCell: 0,
      selectedClipId: null,
      selectedTrackId: null,
      selectedInstrument: 'synth',
      activeTab: 'recorder', // recorder | pianoroll | instruments
      recording: false,
      recordTargetTrackId: null,
      loopEnabled: false,
      loopStart: 0,
      loopEnd: 32,

      // Constants (not persisted as state but useful)
      CELLS_PER_BAR,
      PIXELS_PER_CELL,
      TOTAL_BARS,

      tracks: [
        makeTrack({ name: 'Track 1', instrument: 'synth', clips: [] }),
        makeTrack({ name: 'Track 2', instrument: 'piano', clips: [] }),
      ],

      // --- BPM ---
      setBpm: (bpm) => set({ bpm: Math.max(40, Math.min(240, bpm)) }),

      // --- Playback ---
      setPlaying: (v) => set({ isPlaying: v }),
      setPlayheadCell: (cell) => set({ playheadCell: cell }),
      stopPlayback: () => set({ isPlaying: false, playheadCell: 0 }),

      // --- Tracks ---
      addTrack: () => {
        const { tracks } = get();
        const t = makeTrack({ name: `Track ${tracks.length + 1}` });
        set({ tracks: [...tracks, t], selectedTrackId: t.id });
      },

      removeTrack: (trackId) => {
        const { tracks, selectedTrackId } = get();
        set({
          tracks: tracks.filter((t) => t.id !== trackId),
          selectedTrackId: selectedTrackId === trackId ? null : selectedTrackId,
        });
      },

      updateTrack: (trackId, updates) => {
        set({
          tracks: get().tracks.map((t) => (t.id === trackId ? { ...t, ...updates } : t)),
        });
      },

      selectTrack: (trackId) => set({ selectedTrackId: trackId }),

      // --- Clips ---
      addClip: (trackId, startCell = 0, notes = [], name = 'Clip', originalAudio = null, preserveOriginal = false, lengthCells = null) => {
        const { tracks } = get();
        const clip = makeClip({ startCell, notes, name, originalAudio, preserveOriginal });
        if (lengthCells) clip.lengthCells = lengthCells;
        set({
          tracks: tracks.map((t) =>
            t.id === trackId ? { ...t, clips: [...t.clips, clip] } : t
          ),
          selectedClipId: clip.id,
        });
        return clip;
      },

      updateClip: (trackId, clipId, updates) => {
        set({
          tracks: get().tracks.map((t) =>
            t.id === trackId
              ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...updates } : c)) }
              : t
          ),
        });
      },

      removeClip: (trackId, clipId) => {
        const clip = get().tracks.find(t => t.id === trackId)?.clips.find(c => c.id === clipId);
        // Clean up audio URL if it exists
        if (clip?.originalAudio) {
          try {
            URL.revokeObjectURL(clip.originalAudio);
          } catch (e) {
            console.warn('Failed to revoke audio URL:', e);
          }
        }
        // Clean up runtime audio buffer
        removeAudioBuffer(clipId);
        
        set({
          tracks: get().tracks.map((t) =>
            t.id === trackId ? { ...t, clips: t.clips.filter((c) => c.id !== clipId) } : t
          ),
          selectedClipId: null,
        });
      },

      selectClip: (clipId) => set({ selectedClipId: clipId }),

      duplicateClip: (trackId, clipId) => {
        const track = get().tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (!clip) return;
        const newId = `clip_${nextClipId++}`;
        const newClip = { ...clip, id: newId, startCell: clip.startCell + clip.lengthCells };
        // Copy the audio buffer in the runtime store so the duplicate can play original audio too
        const existingBuffer = getAudioBuffer(clipId);
        if (existingBuffer) storeAudioBuffer(newId, existingBuffer);
        set({
          tracks: get().tracks.map((t) =>
            t.id === trackId ? { ...t, clips: [...t.clips, newClip] } : t
          ),
          selectedClipId: newClip.id,
        });
      },

      // --- Notes (Piano Roll) ---
      addNote: (trackId, clipId, note) => {
        const { updateClip, tracks } = get();
        const track = tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (!clip) return;
        const notes = [...clip.notes, { id: `n_${Date.now()}`, ...note }];
        updateClip(trackId, clipId, { notes });
      },

      removeNote: (trackId, clipId, noteId) => {
        const { updateClip, tracks } = get();
        const track = tracks.find((t) => t.id === trackId);
        const clip = track?.clips.find((c) => c.id === clipId);
        if (!clip) return;
        updateClip(trackId, clipId, { notes: clip.notes.filter((n) => n.id !== noteId) });
      },

      // --- UI ---
      setActiveTab: (tab) => set({ activeTab: tab }),
      setSelectedInstrument: (id) => set({ selectedInstrument: id }),
      setRecording: (v) => set({ recording: v }),
      setRecordTargetTrackId: (id) => set({ recordTargetTrackId: id }),
      setProjectName: (name) => set({ projectName: name }),

      clearProject: () => {
        // Stop any playback
        set({
          tracks: [
            makeTrack({ name: 'Track 1', instrument: 'synth', clips: [] }),
            makeTrack({ name: 'Track 2', instrument: 'piano', clips: [] }),
          ],
          isPlaying: false,
          playheadCell: 0,
          selectedClipId: null,
          selectedTrackId: null,
          projectName: 'Untitled Project',
        });
      },

      // --- Import/Export ---
      exportProject: () => {
        const { tracks, bpm, projectName, loopEnabled, loopStart, loopEnd } = get();
        return JSON.stringify({ version: '1.0', projectName, bpm, loopEnabled, loopStart, loopEnd, tracks }, null, 2);
      },

      importProject: (jsonStr) => {
        try {
          const data = JSON.parse(jsonStr);
          if (!data.tracks) throw new Error('Invalid project file');
          set({
            tracks: data.tracks,
            bpm: data.bpm || DEFAULT_BPM,
            projectName: data.projectName || 'Imported Project',
            loopEnabled: data.loopEnabled || false,
            isPlaying: false,
            playheadCell: 0,
            selectedClipId: null,
          });
          return true;
        } catch (e) {
          console.error('Import failed', e);
          return false;
        }
      },
    }),
    {
      name: 'melodyforge-project',
      partialize: (state) => ({
        bpm: state.bpm,
        projectName: state.projectName,
        loopEnabled: state.loopEnabled,
        loopStart: state.loopStart,
        loopEnd: state.loopEnd,
      }),
    }
  )
);
