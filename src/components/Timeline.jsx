import { useRef, useEffect, useState, useCallback } from 'react';
import { useStore } from '../store/projectStore';

const CELL_W = 20; // pixels per 16th note cell
const CELLS_PER_BAR = 16;
const TOTAL_BARS = 32;
const TOTAL_CELLS = TOTAL_BARS * CELLS_PER_BAR;
const TOTAL_W = TOTAL_CELLS * CELL_W;
const TRACK_H = 64;
const RULER_H = 28;

function Ruler({ scrollLeft }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#0f0f1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let bar = 0; bar < TOTAL_BARS; bar++) {
      const x = bar * CELLS_PER_BAR * CELL_W;
      // Bar line
      ctx.strokeStyle = 'rgba(0,245,255,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, RULER_H);
      ctx.stroke();

      // Bar number
      ctx.fillStyle = 'rgba(0,245,255,0.7)';
      ctx.font = '10px "Share Tech Mono"';
      ctx.fillText(bar + 1, x + 4, 18);

      // Beat lines
      for (let beat = 1; beat < 4; beat++) {
        const bx = x + beat * 4 * CELL_W;
        ctx.strokeStyle = 'rgba(0,245,255,0.1)';
        ctx.beginPath();
        ctx.moveTo(bx, 12);
        ctx.lineTo(bx, RULER_H);
        ctx.stroke();
      }
    }
  }, []);

  return (
    <div
      className="timeline-ruler"
      style={{ width: TOTAL_W, overflow: 'hidden', position: 'relative' }}
    >
      <canvas ref={canvasRef} width={TOTAL_W} height={RULER_H} style={{ display: 'block' }} />
    </div>
  );
}

function Clip({ clip, track, pixelsPerCell }) {
  const { selectClip, selectedClipId, updateClip, removeClip, duplicateClip, setActiveTab, isPlaying, playheadCell } = useStore();
  const selected = selectedClipId === clip.id;
  const dragRef = useRef(null);
  const resizeRef = useRef(null);

  const x = clip.startCell * CELL_W;
  const w = Math.max(CELL_W, clip.lengthCells * CELL_W);

  // Determine if this clip should be playing based on playhead position
  const clipStartCell = clip.startCell;
  const clipEndCell = clip.startCell + clip.lengthCells;
  const isPlayingNow = isPlaying && playheadCell >= clipStartCell && playheadCell < clipEndCell;

  const handleMouseDown = (e) => {
    e.stopPropagation();
    if (e.button === 2) return;
    selectClip(clip.id);

    const startX = e.clientX;
    const startCell = clip.startCell;
    dragRef.current = { startX, startCell };

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dcells = Math.round(dx / CELL_W);
      const newStart = Math.max(0, startCell + dcells);
      updateClip(track.id, clip.id, { startCell: newStart });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleResizeDown = (e) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startLen = clip.lengthCells;

    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      const dcells = Math.round(dx / CELL_W);
      const newLen = Math.max(1, startLen + dcells);
      updateClip(track.id, clip.id, { lengthCells: newLen });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleDblClick = () => {
    selectClip(clip.id);
    setActiveTab('pianoroll');
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    const choice = window.confirm(`Clip "${clip.name}"\n\nDelete? (OK=delete, Cancel=duplicate)`);
    if (choice) {
      removeClip(track.id, clip.id);
    } else {
      duplicateClip(track.id, clip.id);
    }
  };

  // Draw mini waveform of notes
  const hasNotes = clip.notes.length > 0;

  return (
    <div
      className={`clip ${selected ? 'selected' : ''}`}
      style={{
        left: x,
        width: w,
        background: track.color?.replace('0.15', '0.2') || undefined,
      }}
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDblClick}
      onContextMenu={handleContextMenu}
    >
      <span className="clip-label">{clip.name}</span>
      {hasNotes && (
        <div style={{ position: 'absolute', bottom: 4, left: 4, right: 12, height: 12, opacity: 0.5 }}>
          {clip.notes.slice(0, 20).map((n) => (
            <div
              key={n.id}
              style={{
                position: 'absolute',
                left: `${(n.startCell / clip.lengthCells) * 100}%`,
                bottom: `${((n.midi - 36) / 60) * 100}%`,
                width: 2,
                height: 3,
                background: 'var(--accent-cyan)',
                borderRadius: 1,
              }}
            />
          ))}
        </div>
      )}
      
      {/* Indicator for clips with original audio */}
      {clip.preserveOriginal && clip.originalAudio && (
        <div style={{
          position: 'absolute',
          top: 2,
          right: 2,
          width: 12,
          height: 12,
          borderRadius: '50%',
          background: 'rgba(0, 245, 255, 0.8)',
          border: '1px solid #00f5ff',
          title: 'Original audio recording'
        }} />
      )}
      
      <div className="clip-resize-handle" onMouseDown={handleResizeDown} />
    </div>
  );
}

export function Timeline() {
  const { tracks, playheadCell, addClip, selectedInstrument } = useStore();
  const scrollRef = useRef(null);

  // Sync playhead scroll
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const playheadX = playheadCell * CELL_W;
    if (playheadX > el.scrollLeft + el.clientWidth - 100 || playheadX < el.scrollLeft) {
      el.scrollLeft = playheadX - 200;
    }
  }, [playheadCell]);

  const handleTrackClick = useCallback((e, track) => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scrollEl = scrollRef.current;
    const x = e.clientX - rect.left + (scrollEl?.scrollLeft || 0);
    const cell = Math.floor(x / CELL_W);
    const snapped = Math.floor(cell / 4) * 4;
    addClip(track.id, snapped, [], `Clip ${track.clips.length + 1}`);
  }, [addClip]);

  const playheadX = playheadCell * CELL_W;

  return (
    <div className="timeline-area">
      {/* Track labels sidebar */}
      <TrackLabels />

      {/* Scrollable timeline */}
      <div className="timeline-scroll" ref={scrollRef}>
        <Ruler />
        <div className="timeline-canvas-wrap" style={{ width: TOTAL_W, position: 'relative' }}>
          {/* Playhead */}
          <div
            className="playhead"
            style={{ left: playheadX, top: 0, height: tracks.length * TRACK_H + 2 }}
          />

          {/* Grid lines */}
          <GridBackground trackCount={tracks.length} />

          {/* Tracks */}
          {tracks.map((track, i) => (
            <div
              key={track.id}
              className={`timeline-track-row ${i % 2 === 0 ? 'even' : ''}`}
              onClick={(e) => handleTrackClick(e, track)}
              title="Click to add clip"
            >
              {track.clips.map((clip) => (
                <Clip key={clip.id} clip={clip} track={track} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GridBackground({ trackCount }) {
  const canvasRef = useRef(null);
  const h = trackCount * TRACK_H;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let bar = 0; bar < TOTAL_BARS; bar++) {
      const x = bar * CELLS_PER_BAR * CELL_W;
      ctx.strokeStyle = 'rgba(0,245,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();

      for (let beat = 1; beat < 4; beat++) {
        const bx = x + beat * 4 * CELL_W;
        ctx.strokeStyle = 'rgba(0,245,255,0.02)';
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, h);
        ctx.stroke();
      }
    }
  }, [trackCount, h]);

  return (
    <canvas
      ref={canvasRef}
      width={TOTAL_W}
      height={Math.max(h, 1)}
      style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}
    />
  );
}

function TrackLabels() {
  const { tracks, addTrack, updateTrack, removeTrack, selectedTrackId, selectTrack, INSTRUMENTS } = useStore();

  return (
    <div className="track-labels">
      <div className="track-label-header">
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
          Tracks
        </span>
      </div>
      {tracks.map((track) => (
        <div
          key={track.id}
          className="track-label"
          style={{
            borderLeft: `2px solid ${track.color?.replace('0.15', '0.8') || 'var(--accent-cyan)'}`,
            background: selectedTrackId === track.id ? 'rgba(0,245,255,0.05)' : undefined,
            cursor: 'pointer',
          }}
          onClick={() => selectTrack(track.id)}
        >
          <div className="track-label-name">{track.name}</div>
          <div style={{ fontSize: 9, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)', marginBottom: 2 }}>
            {track.instrument}
          </div>
          <div className="track-label-controls">
            <button
              className={`track-mini-btn ${track.muted ? 'muted' : ''}`}
              onClick={(e) => { e.stopPropagation(); updateTrack(track.id, { muted: !track.muted }); }}
              title="Mute"
            >M</button>
            <button
              className="track-mini-btn"
              onClick={(e) => { e.stopPropagation(); if (confirm('Remove track?')) removeTrack(track.id); }}
              title="Delete track"
              style={{ color: 'var(--text-dim)' }}
            >✕</button>
            <div style={{ flex: 1 }} />
            <select
              value={track.instrument}
              onChange={(e) => { updateTrack(track.id, { instrument: e.target.value }); }}
              onClick={(e) => e.stopPropagation()}
              style={{ fontSize: 9, padding: '2px 4px' }}
            >
              {['synth','piano','bass','lead','pad','drums','strings','choir','original'].map((i) => (
                <option key={i} value={i}>{i === 'original' ? 'Original' : i}</option>
              ))}
            </select>
          </div>
          <div className="track-vol-row">
            <input
              type="range" min="0" max="100"
              value={track.volume}
              className="track-vol-slider"
              onChange={(e) => updateTrack(track.id, { volume: Number(e.target.value) })}
              onClick={(e) => e.stopPropagation()}
              title="Volume"
            />
          </div>
        </div>
      ))}
      <button className="add-track-btn" onClick={addTrack}>+ Add Track</button>
    </div>
  );
}
