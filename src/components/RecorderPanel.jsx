import { useState, useRef, useEffect, useCallback } from 'react';
import * as Tone from 'tone';
import { useStore } from '../store/projectStore';
import { AudioRecorder, freqToNoteName, pitchEventsToNotes, setNoiseGate } from '../audio/pitchDetection';
import { ensureAudioContext } from '../engine/instruments';
import { storeAudioBuffer } from '../engine/audioBufferStore';

const recorder = new AudioRecorder();

export function RecorderPanel() {
  const {
    bpm, tracks, selectedTrackId, addClip, addTrack,
    recording, setRecording,
  } = useStore();

  const [pitch, setPitch] = useState(null);
  const [volume, setVolume] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | listening | recorded
  const [pitchEvents, setPitchEvents] = useState([]);
  const [recordingMs, setRecordingMs] = useState(0);
  const [audioBlob, setAudioBlob] = useState(null);
  const [lastNotes, setLastNotes] = useState([]);
  const [preserveOriginal, setPreserveOriginal] = useState(false);
  const [isPlayingOriginal, setIsPlayingOriginal] = useState(false);
  const [sensitivity, setSensitivity] = useState(70); // default: high sensitivity
  const audioRef = useRef(null);
  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const waveformRef = useRef([]);
  const timerRef = useRef(null);
  const startTsRef = useRef(null);
  const eventsRef = useRef([]);

  // Waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Background
      ctx.fillStyle = '#06060f';
      ctx.fillRect(0, 0, w, h);

      // Center line
      ctx.strokeStyle = 'rgba(0,245,255,0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Waveform bars
      const bars = waveformRef.current;
      if (bars.length > 0) {
        const barW = 3;
        const gap = 2;
        const step = barW + gap;
        const maxBars = Math.floor(w / step);
        const start = Math.max(0, bars.length - maxBars);
        const gradient = ctx.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, 'rgba(255, 0, 110, 0.8)');
        gradient.addColorStop(0.5, 'rgba(0, 245, 255, 0.8)');
        gradient.addColorStop(1, 'rgba(139, 0, 255, 0.8)');
        ctx.fillStyle = gradient;

        for (let i = 0; i < maxBars && (i + start) < bars.length; i++) {
          const vol = bars[i + start];
          const bh = Math.max(2, vol * (h - 8));
          const x = i * step;
          const y = (h - bh) / 2;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, bh, 1);
          ctx.fill();
        }
      }

      // Volume meter glow
      if (volume > 0.01) {
        ctx.fillStyle = `rgba(0, 245, 255, ${volume * 0.3})`;
        ctx.fillRect(0, 0, w, h);
      }

      animRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, [volume]);

  const handleStartRecording = useCallback(async () => {
    await ensureAudioContext();
    eventsRef.current = [];
    setPitchEvents([]);
    waveformRef.current = [];
    setRecordingMs(0);
    startTsRef.current = Date.now();

    try {
      await recorder.startRecording(
        (freq) => {
          setPitch(freq);
          const ts = Date.now() - startTsRef.current;
          eventsRef.current.push({ freq, timestamp: ts });
        },
        (vol) => {
          setVolume(vol);
          waveformRef.current.push(vol);
          if (waveformRef.current.length > 2000) waveformRef.current.shift();
        }
      );

      setRecording(true);
      setStatus('listening');

      timerRef.current = setInterval(() => {
        setRecordingMs(Date.now() - startTsRef.current);
      }, 100);
    } catch (e) {
      alert('Microphone access denied. Please allow microphone to record.');
    }
  }, [setRecording]);

  const handleStopRecording = useCallback(async () => {
    clearInterval(timerRef.current);
    const blob = await recorder.stopRecording();
    setRecording(false);
    setStatus('recorded');
    setAudioBlob(blob);
    setPitch(null);
    setVolume(0);

    // Convert to notes
    const notes = pitchEventsToNotes(eventsRef.current, bpm);
    setLastNotes(notes);
  }, [bpm, setRecording]);

  const handlePlayOriginal = useCallback(() => {
    if (!audioBlob) return;
    
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = new Audio(audioUrl);
    audioRef.current = audio;
    setIsPlayingOriginal(true);
    
    audio.play().catch(e => {
      console.warn('Failed to play original audio:', e);
      setIsPlayingOriginal(false);
    });
    
    audio.onended = () => {
      setIsPlayingOriginal(false);
      URL.revokeObjectURL(audioUrl);
    };
  }, [audioBlob]);

  const handleStopOriginal = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingOriginal(false);
    }
  }, []);

  const handleAddToTrack = useCallback((preserveOriginal = false) => {
    // Original audio doesn't need detected notes — the audio itself is the content.
    // Synth playback does need notes.
    if (!preserveOriginal && !lastNotes.length) {
      alert('No notes detected. Try singing/playing louder, or raise the Sensitivity slider.\n\nTip: enable "Keep original recording" to add the raw audio directly without needing pitch detection.');
      return;
    }

    let trackId = selectedTrackId;
    if (!trackId && tracks.length > 0) trackId = tracks[0].id;
    if (!trackId) {
      addTrack();
      trackId = useStore.getState().selectedTrackId;
    }
    if (!trackId) return;

    // Find next available cell position
    const track = useStore.getState().tracks.find((t) => t.id === trackId);
    let startCell = 0;
    for (const clip of track?.clips || []) {
      const end = clip.startCell + clip.lengthCells;
      if (end > startCell) startCell = end;
    }

    // Clip length from notes when available, otherwise from raw recording duration
    const cellMs = (60 / bpm / 4) * 1000;
    let clipLen;
    if (lastNotes.length > 0) {
      const maxNoteEnd = Math.max(...lastNotes.map((n) => n.startCell + n.lengthCells));
      clipLen = Math.max(16, Math.ceil(maxNoteEnd / 4) * 4);
    } else {
      clipLen = Math.max(16, Math.ceil(recordingMs / cellMs / 4) * 4);
    }

    const notes = lastNotes.map((n, i) => ({
      id: `n_${i}`,
      midi: n.midi,
      startCell: n.startCell,
      lengthCells: n.lengthCells,
    }));

    const clip = addClip(
      trackId,
      startCell,
      notes,
      'Voice Clip',
      null,
      preserveOriginal,
      clipLen
    );

    // Decode audio blob and store in runtime AudioBuffer store (not Zustand)
    if (preserveOriginal && audioBlob && clip) {
      (async () => {
        try {
          await ensureAudioContext();
          const audioContext = Tone.getContext().rawContext;
          const arrayBuffer = await audioBlob.arrayBuffer();
          const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
          storeAudioBuffer(clip.id, audioBuffer);
        } catch (e) {
          console.warn('Failed to decode audio buffer:', e);
        }
      })();
    }

    setStatus('idle');
    setLastNotes([]);
    setAudioBlob(null);
    waveformRef.current = [];
  }, [lastNotes, selectedTrackId, tracks, addClip, addTrack, audioBlob, bpm, recordingMs]);

  const handleSensitivityChange = useCallback((val) => {
    setSensitivity(val);
    // Higher slider = lower gate = picks up quieter sounds
    // Range: slider 0 → gate 0.06 (only loud sounds), slider 100 → gate 0.003 (very quiet)
    const gate = 0.06 - (val / 100) * 0.057;
    setNoiseGate(gate);
  }, []);

  const formatMs = (ms) => {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0').slice(0, 1)}`;
  };

  return (
    <div className="recorder-panel">
      {/* Waveform */}
      <div className="waveform-container" style={{ flex: 1 }}>
        <canvas
          ref={canvasRef}
          width={800}
          height={120}
          style={{ width: '100%', height: '100%', display: 'block' }}
        />
        {status === 'idle' && (
          <div className="waveform-placeholder">
            🎙 Press Record to begin capturing your voice
          </div>
        )}
      </div>

      {/* Pitch display */}
      <div className="pitch-display">
        <div className="pitch-note">
          {pitch ? freqToNoteName(pitch) : '—'}
        </div>
        <div className="pitch-freq">
          {pitch ? `${Math.round(pitch)} Hz` : 'No pitch'}
        </div>
        {/* VU Meter with noise gate marker */}
        <div className="vu-bar" style={{ marginTop: 8, position: 'relative' }}>
          <div className="vu-fill" style={{ width: `${volume * 100}%` }} />
          {/* Noise gate line — shows the current threshold visually */}
          <div style={{
            position: 'absolute',
            top: 0, bottom: 0,
            left: `${Math.min(98, (0.06 - (sensitivity / 100) * 0.057) * 6 * 100)}%`,
            width: 2,
            background: 'rgba(255,0,110,0.8)',
            pointerEvents: 'none',
          }} title="Noise gate threshold" />
        </div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-dim)', marginTop: 4 }}>
          Level
        </div>
        {/* Sensitivity slider */}
        <div style={{ marginTop: 10 }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-dim)', marginBottom: 3, display: 'flex', justifyContent: 'space-between' }}>
            <span>MIC SENSITIVITY</span>
            <span style={{ color: sensitivity > 70 ? 'rgba(255,190,11,0.8)' : 'var(--text-dim)' }}>
              {sensitivity > 70 ? 'HIGH' : sensitivity > 35 ? 'MED' : 'LOW'}
            </span>
          </div>
          <input
            type="range" min="0" max="100" value={sensitivity}
            style={{ width: '100%' }}
            onChange={(e) => handleSensitivityChange(Number(e.target.value))}
            title="Higher = picks up quieter sounds (may pick up more noise)"
          />
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 8, color: 'var(--text-dim)', marginTop: 2, lineHeight: 1.4 }}>
            Pink line = gate threshold.<br/>
            Signal must exceed it to register.
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="recorder-controls">
        <div className="recorder-status">
          <div className={`status-dot ${recording ? 'recording' : status === 'recorded' ? 'ready' : ''}`} />
          <span>
            {recording
              ? `Recording — ${formatMs(recordingMs)}`
              : status === 'recorded'
              ? lastNotes.length > 0
                ? `${lastNotes.length} note${lastNotes.length !== 1 ? 's' : ''} detected`
                : '⚠ No notes — enable "Keep original" to add audio'
              : 'Ready'}
          </span>
        </div>

        {!recording ? (
          <button className="btn btn-danger" onClick={handleStartRecording}>
            ⏺ Record
          </button>
        ) : (
          <button className="btn btn-active" onClick={handleStopRecording}>
            ⏹ Stop
          </button>
        )}

        {status === 'recorded' && (
          <>
            <label className="preserve-checkbox" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-dim)', marginBottom: '8px' }}>
              <input 
                type="checkbox" 
                checked={preserveOriginal} 
                onChange={(e) => setPreserveOriginal(e.target.checked)}
              />
              Keep original recording
            </label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
              <button className="btn btn-primary" onClick={() => handlePlayOriginal()}>
                ▶ Play Original
              </button>
              <button className="btn btn-secondary" onClick={() => handleStopOriginal()}>
                ⏹ Stop
              </button>
            </div>
            <button className="btn btn-success" onClick={() => handleAddToTrack(preserveOriginal)}>
              + Add to Timeline
            </button>
          </>
        )}

        {status === 'recorded' && (
          <button className="btn" onClick={() => { setStatus('idle'); setLastNotes([]); waveformRef.current = []; }}>
            Discard
          </button>
        )}

        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-dim)', marginTop: 4, lineHeight: 1.5 }}>
          Hum or sing a melody.<br />
          Notes are auto-detected.
        </div>
      </div>
      
      {/* Hidden audio element for playback */}
      <audio ref={audioRef} style={{ display: 'none' }} />
    </div>
  );
}
