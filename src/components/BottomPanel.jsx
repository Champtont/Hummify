import { useStore } from '../store/projectStore';
import { RecorderPanel } from './RecorderPanel';
import { PianoRoll } from './PianoRoll';
import { InstrumentsPanel } from './InstrumentsPanel';

export function BottomPanel() {
  const { activeTab, setActiveTab } = useStore();

  const tabs = [
    { id: 'recorder', label: '🎙 Voice Recorder' },
    { id: 'pianoroll', label: '🎹 Piano Roll' },
    { id: 'instruments', label: '🎛 Instruments' },
  ];

  return (
    <div className="bottom-panels">
      <div className="bottom-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`bottom-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div>
        {activeTab === 'recorder' && <RecorderPanel />}
        {activeTab === 'pianoroll' && <PianoRoll />}
        {activeTab === 'instruments' && <InstrumentsPanel />}
      </div>
    </div>
  );
}
