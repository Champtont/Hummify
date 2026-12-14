import * as Tone from 'tone';
import { midiNoteToToneName } from '../engine/instruments';
import { getAudioBuffer } from '../engine/audioBufferStore';

/**
 * Offline render the project to a WAV buffer
 */
export async function renderToWav(tracks, bpm) {
  const cellDuration = 60 / bpm / 4;
  
  // Find total duration
  let maxCell = 32 * 16;
  for (const track of tracks) {
    for (const clip of track.clips) {
      const end = clip.startCell + clip.lengthCells;
      if (end > maxCell) maxCell = end;
    }
  }
  if (maxCell === 0) throw new Error('No content to export');
  
  const totalSeconds = maxCell * cellDuration + 2; // 2s tail

  const renderedBuffer = await Tone.Offline(({ transport, destination }) => {
    transport.bpm.value = bpm;

    for (const track of tracks) {
      if (track.muted) continue;
      const synthType = track.instrument;

      // Create synth for synthesized instruments
      let synth;
      if (synthType === 'drums') {
        synth = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 6 });
      } else {
        const oscTypes = { synth: 'sawtooth', piano: 'triangle', bass: 'square', lead: 'square', pad: 'sine', strings: 'sawtooth', choir: 'sine' };
        synth = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: oscTypes[synthType] || 'sine' },
        });
      }

      for (const clip of track.clips) {
        // Handle original audio recordings
        if (clip.preserveOriginal) {
          const audioBuffer = getAudioBuffer(clip.id);
          if (audioBuffer) {
            const clipStartSeconds = clip.startCell * cellDuration;
            const clipDurationSeconds = clip.lengthCells * cellDuration;
            
            const player = new Tone.Player(audioBuffer).toDestination();
            player.volume.value = track.volume - 80;
            
            transport.schedule((t) => {
              try {
                player.start(t);
                player.stop(t + clipDurationSeconds);
              } catch (e) {
                console.warn('Audio player schedule error:', e);
              }
            }, clipStartSeconds);
          }
        }

        // Handle synthesized notes
        for (const note of clip.notes) {
          const absCell = clip.startCell + note.startCell;
          const noteTime = absCell * cellDuration;
          const noteDur = note.lengthCells * cellDuration;
          const toneName = midiNoteToToneName(note.midi);

          transport.schedule((t) => {
            try { synth.triggerAttackRelease(toneName, noteDur, t); } catch (_) {}
          }, noteTime);
        }
      }

      // Connect synth to destination if it has notes
      if (synth) {
        synth.toDestination();
      }
    }

    transport.start();
  }, totalSeconds);

  return audioBufferToWav(renderedBuffer);
}

/**
 * Convert AudioBuffer to WAV blob
 */
export function audioBufferToWav(audioBuffer) {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const format = 1; // PCM
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const numSamples = audioBuffer.length;
  const dataSize = numSamples * blockAlign;
  const bufferSize = 44 + dataSize;
  const arrayBuffer = new ArrayBuffer(bufferSize);
  const view = new DataView(arrayBuffer);

  // WAV header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Interleave channels
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, audioBuffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Download a blob
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Export project JSON
 */
export function exportProjectJson(projectStore) {
  const json = projectStore.exportProject();
  const blob = new Blob([json], { type: 'application/json' });
  downloadBlob(blob, `${projectStore.projectName.replace(/\s+/g, '_')}.mfg`);
}
