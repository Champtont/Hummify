/**
 * Runtime-only store for AudioBuffer objects.
 * AudioBuffers cannot be serialized to JSON/localStorage, so we keep them
 * in a plain Map that lives only in memory for the current session.
 */

const bufferMap = new Map();

export function storeAudioBuffer(clipId, audioBuffer) {
  bufferMap.set(clipId, audioBuffer);
}

export function getAudioBuffer(clipId) {
  return bufferMap.get(clipId) || null;
}

export function removeAudioBuffer(clipId) {
  bufferMap.delete(clipId);
}

export function clearAllAudioBuffers() {
  bufferMap.clear();
}
