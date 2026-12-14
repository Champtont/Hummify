# 🎵 MelodyForge — Voice-Powered Browser DAW

A browser-based Digital Audio Workstation where you create music by humming, singing, or playing into your microphone. Voice is automatically converted to MIDI notes that you can arrange, edit, and export.

## Features

- 🎙 **Voice Recording** — Record your voice directly in the browser
- 🎵 **Pitch Detection** — Autocorrelation algorithm detects notes in real-time (no external API needed)
- 🎹 **Piano Roll Editor** — Draw, edit, and erase notes visually
- 🎛 **8 Instruments** — Synth, Piano, Bass, Lead, Pad, Drums, Strings, Choir (all browser-based via Tone.js)
- 📋 **Multi-Track Timeline** — Drag clips, add tracks, mute, adjust volume
- 💾 **Local Storage** — Project auto-saves to localStorage
- 📁 **Project Export/Import** — Save & load `.mfg` (JSON) project files
- ⬇ **WAV Export** — Offline render to downloadable WAV file

## Stack

| Layer | Tech |
|-------|------|
| UI | React 18 + Vite |
| Audio Engine | Tone.js |
| State | Zustand (with localStorage persistence) |
| Pitch Detection | Custom autocorrelation (Web Audio API) |
| Export | OfflineAudioContext → WAV |

## Getting Started

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build
```

Then open http://localhost:5173

## How to Use

1. **Record a melody** — Go to Voice Recorder tab, click Record, hum a melody, click Stop
2. **Add to timeline** — Click "Add to Timeline" to place detected notes as a clip
3. **Edit notes** — Double-click any clip to open the Piano Roll editor
4. **Change instruments** — Go to Instruments tab, click any instrument (assigns to selected track)
5. **Play** — Hit the ▶ Play button in the transport bar
6. **Export** — Click "⬇ WAV" to render and download your project

## Keyboard Tips

- Click empty track area → Add new clip at that position
- Double-click clip → Open in Piano Roll
- Right-click clip → Delete or Duplicate
- Drag clip left/right → Move it
- Drag right edge of clip → Resize it

## Architecture

```
src/
  audio/
    pitchDetection.js   # Autocorrelation pitch detection + AudioRecorder
    exporter.js         # WAV rendering + file download
  engine/
    instruments.js      # Tone.js synthesizers (8 instruments)
    sequencer.js        # Playback scheduling
  components/
    Header.jsx
    Transport.jsx       # Play/stop/BPM + export buttons
    Timeline.jsx        # Multi-track DAW grid + clips
    RecorderPanel.jsx   # Voice recording + pitch display
    PianoRoll.jsx       # Note editor
    InstrumentsPanel.jsx
    BottomPanel.jsx
  store/
    projectStore.js     # Zustand store (persisted to localStorage)
  styles/
    main.css            # Synthwave theme
```

## Portfolio Notes

Built with:
- Real-time audio processing via Web Audio API
- Autocorrelation pitch detection (no ML dependency)
- Multi-track sequencer with offline WAV rendering
- Synthwave / retro-futuristic UI aesthetic
