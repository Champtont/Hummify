export function Header() {
  return (
    <header className="header">
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div className="logo">MELODY<span style={{ color: 'var(--accent-magenta)' }}>FORGE</span></div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
          Voice → DAW
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)' }}>
          <span style={{ color: 'var(--accent-cyan)' }}>TIP:</span> Hum a melody → Record → Add to Timeline → Edit in Piano Roll
        </div>
        <a
          href="https://github.com"
          target="_blank"
          rel="noopener"
          style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', textDecoration: 'none' }}
        >
          GitHub ↗
        </a>
      </div>
    </header>
  );
}
