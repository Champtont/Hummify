import { useRef, useEffect, useState, useCallback } from 'react';
import { useStore } from '../store/projectStore';
import { previewNote } from '../engine/instruments';
import { ensureAudioContext } from '../engine/instruments';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_KEYS = [1, 3, 6, 8, 10]; // indices in octave

const CELL_W = 24; // pixels per 16th note
const KEY_H = 18; // pixels per semitone
const MIN_MIDI = 36; // C2
const MAX_MIDI = 96; // C7
const NUM_KEYS = MAX_MIDI - MIN_MIDI + 1;
const TOTAL_H = NUM_KEYS * KEY_H;

function isBlack(midi) { return BLACK_KEYS.includes(midi % 12); }
function noteName(midi) {
  const oct = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[midi % 12]}${oct}`;
}

export function PianoRoll() {
  const { tracks, selectedClipId, selectedTrackId, addNote, removeNote } = useStore();
  const [tool, setTool] = useState('draw'); // draw | select | erase
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef(null);

  // Find the selected clip
  let clip = null, track = null;
  for (const t of tracks) {
    const c = t.clips.find((c) => c.id === selectedClipId);
    if (c) { clip = c; track = t; break; }
  }

  // If we have no selected clip, prompt user
  if (!clip) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)', fontSize: 12, flexDirection: 'column', gap: 8 }}>
        <span>📋</span>
        <span>Select a clip in the timeline to edit notes</span>
        <span style={{ fontSize: 10 }}>(double-click a clip to open here)</span>
      </div>
    );
  }

  const cellW = CELL_W * zoom;
  const totalW = clip.lengthCells * cellW;

  return (
    <div style={{ height: 300, display: 'flex', flexDirection: 'column', background: 'var(--bg-base)' }}>
      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: '1px solid var(--border)', background: 'var(--bg-panel)' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-secondary)' }}>
          {track.name} › {clip.name} ({clip.notes.length} notes)
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {['draw', 'erase'].map((t) => (
            <button
              key={t}
              className={`btn ${tool === t ? 'btn-primary' : ''}`}
              style={{ padding: '4px 10px', fontSize: 10 }}
              onClick={() => setTool(t)}
            >
              {t === 'draw' ? '✏️ Draw' : '🗑 Erase'}
            </button>
          ))}
          <button className="btn" style={{ padding: '4px 10px', fontSize: 10 }} onClick={() => setZoom(z => Math.min(3, z + 0.5))}>+</button>
          <button className="btn" style={{ padding: '4px 10px', fontSize: 10 }} onClick={() => setZoom(z => Math.max(0.5, z - 0.5))}>-</button>
        </div>
      </div>

      {/* Roll body */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Piano keys */}
        <div style={{ width: 60, flexShrink: 0, borderRight: '1px solid var(--border)', overflowY: 'auto', background: 'var(--bg-panel)' }} ref={scrollRef}>
          <PianoKeys track={track} scrollRef={scrollRef} />
        </div>

        {/* Grid */}
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto', position: 'relative' }}>
          <RollGrid
            clip={clip}
            track={track}
            cellW={cellW}
            totalW={totalW}
            tool={tool}
            selectedNoteId={selectedNoteId}
            onSelectNote={setSelectedNoteId}
            addNote={addNote}
            removeNote={removeNote}
          />
        </div>
      </div>
    </div>
  );
}

function PianoKeys({ track }) {
  const handleKeyClick = async (midi) => {
    await ensureAudioContext();
    previewNote(track.instrument, midi, 0.5);
  };

  const keys = [];
  for (let midi = MAX_MIDI; midi >= MIN_MIDI; midi--) {
    const black = isBlack(midi);
    const isC = midi % 12 === 0;
    keys.push(
      <div
        key={midi}
        className={`piano-key ${black ? 'black' : 'white'} ${isC ? 'C' : ''}`}
        style={{ height: KEY_H }}
        onClick={() => handleKeyClick(midi)}
        title={noteName(midi)}
      >
        {isC && <span style={{ fontSize: 7 }}>{noteName(midi)}</span>}
      </div>
    );
  }

  return <div>{keys}</div>;
}

function RollGrid({ clip, track, cellW, totalW, tool, selectedNoteId, onSelectNote, addNote, removeNote }) {
  const canvasRef = useRef(null);

  // Draw grid
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < NUM_KEYS; i++) {
      const midi = MAX_MIDI - i;
      const y = i * KEY_H;
      const black = isBlack(midi);

      ctx.fillStyle = black ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.02)';
      ctx.fillRect(0, y, totalW, KEY_H);

      if (midi % 12 === 0) {
        ctx.strokeStyle = 'rgba(0,245,255,0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(totalW, y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.03)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(totalW, y);
        ctx.stroke();
      }
    }

    // Vertical cell lines
    for (let c = 0; c <= clip.lengthCells; c++) {
      const x = c * cellW;
      const isBeat = c % 4 === 0;
      const isBar = c % 16 === 0;
      ctx.strokeStyle = isBar
        ? 'rgba(0,245,255,0.2)'
        : isBeat
        ? 'rgba(0,245,255,0.08)'
        : 'rgba(0,245,255,0.03)';
      ctx.lineWidth = isBar ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, TOTAL_H);
      ctx.stroke();
    }
  }, [clip.lengthCells, cellW, totalW]);

  const handleGridClick = async (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left + e.currentTarget.parentElement.scrollLeft;
    const y = e.clientY - rect.top + e.currentTarget.parentElement.scrollTop;

    const cellX = Math.floor(x / cellW);
    const midiRow = Math.floor(y / KEY_H);
    const midi = MAX_MIDI - midiRow;

    if (midi < MIN_MIDI || midi > MAX_MIDI) return;
    if (cellX < 0 || cellX >= clip.lengthCells) return;

    if (tool === 'draw') {
      await ensureAudioContext();
      previewNote(track.instrument, midi, 0.3);
      addNote(track.id, clip.id, {
        midi,
        startCell: cellX,
        lengthCells: 4,
      });
    }
  };

  return (
    <div style={{ position: 'relative', width: totalW, height: TOTAL_H, cursor: tool === 'draw' ? 'crosshair' : 'default' }}>
      <canvas
        ref={canvasRef}
        width={totalW}
        height={TOTAL_H}
        style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}
      />
      {/* Click surface */}
      <div style={{ position: 'absolute', inset: 0 }} onClick={handleGridClick} />

      {/* Notes */}
      {clip.notes.map((note) => {
        const row = MAX_MIDI - note.midi;
        const y = row * KEY_H + 1;
        const x = note.startCell * cellW;
        const w = Math.max(cellW - 1, note.lengthCells * cellW - 1);

        return (
          <NoteBlock
            key={note.id}
            note={note}
            x={x} y={y} w={w} h={KEY_H - 2}
            selected={selectedNoteId === note.id}
            tool={tool}
            cellW={cellW}
            onSelect={() => onSelectNote(note.id)}
            onRemove={() => removeNote(track.id, clip.id, note.id)}
          />
        );
      })}
    </div>
  );
}

function NoteBlock({ note, x, y, w, h, selected, tool, cellW, onSelect, onRemove }) {
  const handleClick = (e) => {
    e.stopPropagation();
    if (tool === 'erase') {
      onRemove();
    } else {
      onSelect();
    }
  };

  return (
    <div
      className={`roll-note ${selected ? 'selected' : ''}`}
      style={{ left: x, top: y, width: w, height: h }}
      onClick={handleClick}
      title={`${note.midi} • ${note.lengthCells} cells`}
    />
  );
}
