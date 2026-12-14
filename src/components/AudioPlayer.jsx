import { useState, useRef, useEffect } from 'react';

export function AudioPlayer({ audioUrl, isPlaying, onEnded, className = '' }) {
  const audioRef = useRef(null);
  const [volume, setVolume] = useState(1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleEnded = () => {
      if (onEnded) onEnded();
    };

    audio.addEventListener('ended', handleEnded);
    return () => audio.removeEventListener('ended', handleEnded);
  }, [onEnded]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.play().catch(e => console.warn('Audio play failed:', e));
    } else {
      audio.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = volume;
    }
  }, [volume]);

  if (!audioUrl) return null;

  return (
    <div className={`audio-player ${className}`}>
      <audio ref={audioRef} src={audioUrl} preload="auto" />
      <div className="audio-controls">
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={volume}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          className="volume-slider"
        />
        <span className="volume-label">{Math.round(volume * 100)}%</span>
      </div>
      <style jsx>{`
        .audio-player {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 4px 8px;
          background: rgba(255, 255, 255, 0.05);
          border-radius: 6px;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }
        
        .audio-controls {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        
        .volume-slider {
          width: 80px;
          accent-color: #00f5ff;
        }
        
        .volume-label {
          font-size: 11px;
          color: var(--text-dim);
          font-family: var(--font-mono);
        }
        
        audio {
          display: none;
        }
      `}</style>
    </div>
  );
}