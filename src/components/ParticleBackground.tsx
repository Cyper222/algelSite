import type { CSSProperties } from 'react';
const dust = Array.from({length: 37}, (_, i) => ({
  left: ((i * 43.21 + 5.7) % 97) + '%', top: ((i * 27.1 + 8.4) % 97) + '%',
  '--size': (i % 5 === 0 ? 2 : 1) + 'px', '--alpha': 0.17 + (i % 5) * 0.1,
  '--speed': (11 + i % 9) + 's', '--delay': -(i * 2.1) + 's',
} as CSSProperties));
export default function ParticleBackground() {
  return <div className="atmosphere" aria-hidden="true">{dust.map((style,i) => <i key={i} style={style} />)}</div>;
}
