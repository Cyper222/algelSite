import type { ReactNode } from 'react';
export default function TransitionManager({ leaving, sceneKey, children }: { leaving: boolean; sceneKey: number; children: ReactNode }) {
  return <main className="screen-stage" id="story">
    <div key={sceneKey} className={'scene-frame' + (leaving ? ' scene-leaving' : '')}>{children}</div>
  </main>;
}
