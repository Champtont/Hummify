# Original Audio Recording Feature

This document explains the new feature that allows you to preserve original voice recordings alongside synthesized instruments in Hummify.

## What's New

### 1. Original Audio Preservation
- When recording your voice, you can now choose to "Keep original recording"
- The original WebM audio blob is converted to a URL and stored with the clip
- This allows you to hear your original voice alongside or instead of synthesized instruments

### 2. "Original" Instrument Option
- Added "🎤 Original" as a selectable instrument in the Instruments panel
- When a track is set to "Original", it plays back the original voice recording instead of synthesized instruments
- Works seamlessly with the existing instrument selection system

### 3. Audio Player Integration
- Clips with original recordings now display a small audio player in the timeline
- The audio player automatically plays when the clip is active during playback
- Volume can be controlled independently for each clip

### 4. Mixed Export Support
- The WAV export now includes both synthesized instruments AND original recordings
- Original recordings are synchronized with the timeline based on clip position
- Volume levels are normalized to prevent clipping

## How to Use

### Recording with Original Audio
1. Go to the **Recorder** tab
2. Click **Record** and hum/sing into your microphone
3. Click **Stop** when finished
4. **Check the "Keep original recording" box** if you want to preserve your voice
5. Click **"+ Add to Timeline"** to create a clip

### Playing Original Recordings
- **Independent Playback**: Use the "▶ Play Original" button in the Recorder panel to play your original recording immediately after recording
- **Instrument Selection**: Select "🎤 Original" in the Instruments panel or track dropdown to play original recordings instead of synthesized instruments
- **Timeline Playback**: During project playback, clips with original audio will automatically play your voice when the track instrument is set to "Original"
- **Audio Player Widgets**: Clips with original recordings display volume controls in the timeline
- **Synchronized Playback**: Original recordings are synchronized with the project tempo and timeline position

### Exporting with Original Audio
- Click the **"⬇ WAV"** button in the transport bar
- The exported WAV file will contain both synthesized instruments and original recordings
- All audio is mixed together in the final export

## Technical Details

### Storage
- Original audio is stored as Blob URLs in the project data
- URLs are automatically cleaned up when clips are deleted
- Audio data persists across browser sessions via localStorage

### Playback
- Original recordings use the Web Audio API for precise timing
- Audio is scheduled to start/stop based on clip position in the timeline
- Volume is normalized based on track volume settings

### Export
- The offline renderer creates a mixed audio buffer
- Both Tone.js synths and original recordings are rendered simultaneously
- Final output is a standard WAV file with all audio combined

## Benefits

1. **Creative Flexibility**: Keep your original vocal ideas as part of the composition
2. **Layering Options**: Combine your voice with synthesized instruments
3. **Authentic Sound**: Preserve the human element of your musical ideas
4. **Easy Workflow**: Simple checkbox to enable/disable original audio preservation

## Compatibility

- Works in all modern browsers that support Web Audio API
- Original recordings are stored as WebM format (browser-native)
- Exported WAV files are compatible with any audio software
- No external dependencies required

## Limitations

- Original audio is stored as URLs, not embedded in project files
- Very long recordings may impact browser memory usage
- Audio quality depends on browser microphone capture settings