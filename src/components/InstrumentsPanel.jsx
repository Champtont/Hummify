import { useCallback } from 'react';
import { useStore, INSTRUMENTS } from '../store/projectStore';
import { previewNote, ensureAudioContext } from '../engine/instruments';

export function InstrumentsPanel() {
  const { selectedInstrument, setSelectedInstrument, selectedTrackId, updateTrack } = useStore();

  const handleSelect = useCallback(async (id) => {
    await ensureAudioContext();
    setSelectedInstrument(id);
    // Also update selected track's instrument
    if (selectedTrackId) {
      updateTrack(selectedTrackId, { instrument: id });
    }
    // Preview
    previewNote(id, 60, 0.4);
  }, [setSelectedInstrument, selectedTrackId, updateTrack]);

  return (
    <div style={{ padding: '12px 20px', background: 'var(--bg-panel)', height: 200, overflowY: 'auto' }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
        Instruments — click to preview & assign to selected track
      </div>
      <div className="instrument-panel" style={{ padding: 0 }}>
        {INSTRUMENTS.map((instr) => (
          <div
            key={instr.id}
            className={`instrument-card ${selectedInstrument === instr.id ? 'selected' : ''}`}
            onClick={() => handleSelect(instr.id)}
            title={instr.id === 'original' ? 'Play original recording (if available)' : `Play ${instr.name}`}
          >
            <span className="instrument-icon">{instr.icon}</span>
            <span className="instrument-name">{instr.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
