import { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../store/projectStore';
import { startPlayback, stopPlayback } from '../engine/sequencer';
import { ensureAudioContext } from '../engine/instruments';
import { renderToWav, downloadBlob, exportProjectJson } from '../audio/exporter';

export function Transport() {
  const {
    bpm, setBpm,
    isPlaying, setPlaying,
    playheadCell, setPlayheadCell, stopPlayback: storeStop,
    tracks, recording, setRecording,
    projectName, setProjectName,
    loopEnabled, loopStart, loopEnd,
    exportProject, importProject, clearProject,
  } = useStore();

  const [time, setTime] = useState('0:00.000');
  const [exporting, setExporting] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const fileInputRef = useRef(null);

  // Format cell to time
  useEffect(() => {
    const cellDuration = 60 / bpm / 4;
    const secs = playheadCell * cellDuration;
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    const ms = Math.floor((secs % 1) * 1000);
    setTime(`${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`);
  }, [playheadCell, bpm]);

  const handlePlay = useCallback(async () => {
    await ensureAudioContext();
    if (isPlaying) {
      stopPlayback();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    startPlayback(
      tracks,
      bpm,
      playheadCell,
      (cell, playing) => {
        setPlayheadCell(cell);
        if (!playing) {
          setPlaying(false);
          useStore.getState().setPlayheadCell(0);
        }
      },
      loopEnabled, loopStart, loopEnd
    );
  }, [isPlaying, tracks, bpm, playheadCell, loopEnabled, loopStart, loopEnd]);

  const handleStop = useCallback(() => {
    stopPlayback();
    setPlaying(false);
    setPlayheadCell(0);
  }, []);

  const handleClearProject = useCallback(() => {
    if (!window.confirm('Clear everything and start a new project? This cannot be undone.')) return;
    stopPlayback();
    clearProject();
  }, [clearProject]);

  const handleExportWav = async () => {
    setExporting(true);
    try {
      await ensureAudioContext();
      const blob = await renderToWav(tracks, bpm);
      downloadBlob(blob, `${projectName.replace(/\s+/g, '_')}.wav`);
    } catch (e) {
      alert('Export failed: ' + e.message);
    }
    setExporting(false);
  };

  const handleExportJson = () => {
    exportProjectJson({ exportProject, projectName });
  };

  const handleImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const ok = importProject(ev.target.result);
      if (!ok) alert('Failed to import project. Invalid file.');
    };
    reader.readAsText(file);
  };

  return (
    <div className="transport">
      {/* Project name */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {editingName ? (
          <input
            style={{
              background: 'transparent', border: 'none', borderBottom: '1px solid var(--accent-cyan)',
              color: 'var(--text-primary)', fontFamily: 'var(--font-display)', fontSize: 13,
              outline: 'none', width: 160,
            }}
            value={projectName}
            autoFocus
            onChange={(e) => setProjectName(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
          />
        ) : (
          <span
            style={{ fontFamily: 'var(--font-display)', fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer', letterSpacing: '0.05em' }}
            onClick={() => setEditingName(true)}
            title="Click to rename"
          >
            {projectName}
          </span>
        )}
      </div>

      <div className="divider" />

      {/* Transport controls */}
      <div className="transport-controls">
        <button className="transport-btn stop" onClick={handleStop} title="Stop">■</button>
        <button
          className={`transport-btn play${isPlaying ? ' active' : ''}`}
          onClick={handlePlay}
          title={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? '⏸' : '▶'}
        </button>
      </div>

      {/* Time display */}
      <span className="time-display">{time}</span>

      <div className="divider" />

      {/* BPM */}
      <div className="bpm-control">
        <span className="bpm-label">BPM</span>
        <span className="bpm-value">{bpm}</span>
        <input
          type="range"
          min="40" max="240" value={bpm}
          style={{ width: 80 }}
          onChange={(e) => setBpm(Number(e.target.value))}
        />
      </div>

      <div className="divider" />

      {/* Export */}
      <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
        <button className="btn" onClick={handleExportWav} disabled={exporting} title="Export WAV">
          {exporting ? '⏳ Rendering…' : '⬇ WAV'}
        </button>
        <button className="btn" onClick={handleExportJson} title="Save project JSON">💾 Save</button>
        <button className="btn" onClick={() => fileInputRef.current?.click()} title="Load project JSON">📂 Load</button>
        <button
          className="btn"
          onClick={handleClearProject}
          title="Clear project and start fresh"
          style={{ color: 'var(--accent-magenta)', borderColor: 'rgba(255,0,110,0.4)' }}
        >
          🗑 New
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".mfg,.json"
          style={{ display: 'none' }}
          onChange={handleImport}
        />
      </div>
    </div>
  );
}
