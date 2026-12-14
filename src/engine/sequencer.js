import * as Tone from 'tone';
import { scheduleClip } from './instruments';
import { getAudioBuffer } from './audioBufferStore';

let playbackInterval = null;
const CELLS_PER_BAR = 16;

function getProjectEndCell(tracks) {
  let end = 0;
  for (const track of tracks) {
    for (const clip of track.clips) {
      const clipEnd = clip.startCell + clip.lengthCells;
      if (clipEnd > end) end = clipEnd;
    }
  }
  // Add a bar of run-off so the last note can finish ringing
  return Math.max(end + CELLS_PER_BAR, CELLS_PER_BAR * 4);
}

export function startPlayback(tracks, bpm, fromCell, onTick, loopEnabled, loopStart, loopEnd) {
  stopPlayback();

  const transport = Tone.getTransport();
  transport.bpm.value = bpm;
  transport.cancel();
  transport.stop();

  const cellDuration = 60 / bpm / 4;
  const projectEndCell = getProjectEndCell(tracks);

  for (const track of tracks) {
    if (track.muted) continue;

    for (const clip of track.clips) {
      const clipEnd = clip.startCell + clip.lengthCells;
      if (clipEnd <= fromCell) continue;

      const clipOffsetCells = fromCell > clip.startCell
        ? fromCell - clip.startCell
        : 0;

      const enrichedClip = { ...clip };
      if (clip.preserveOriginal) {
        const buf = getAudioBuffer(clip.id);
        if (buf) enrichedClip.originalAudioBuffer = buf;
      }

      scheduleClip(enrichedClip, track.instrument, bpm, clip.startCell, clipOffsetCells);
    }
  }

  // Seek transport to fromCell position
  const seekBar = Math.floor(fromCell / CELLS_PER_BAR);
  const seekBeat = Math.floor((fromCell % CELLS_PER_BAR) / 4);
  const seekSixteenth = fromCell % 4;
  transport.position = `${seekBar}:${seekBeat}:${seekSixteenth}`;
  transport.start();

  const wallStart = Date.now();

  playbackInterval = setInterval(() => {
    const elapsed = (Date.now() - wallStart) / 1000;
    const cell = Math.floor(fromCell + elapsed / cellDuration);

    if (loopEnabled && cell >= loopEnd * CELLS_PER_BAR) {
      stopPlayback();
      startPlayback(tracks, bpm, loopStart * CELLS_PER_BAR, onTick, loopEnabled, loopStart, loopEnd);
      return;
    }

    if (cell >= projectEndCell) {
      stopPlayback();
      onTick(0, false);
      return;
    }

    onTick(cell, true);
  }, 16);
}

export function stopPlayback() {
  if (playbackInterval !== null) {
    clearInterval(playbackInterval);
    playbackInterval = null;
  }
  try {
    Tone.getTransport().stop();
    Tone.getTransport().cancel();
  } catch (_) {}
}

export function pausePlayback() {
  if (playbackInterval !== null) {
    clearInterval(playbackInterval);
    playbackInterval = null;
  }
  try { Tone.getTransport().pause(); } catch (_) {}
}
