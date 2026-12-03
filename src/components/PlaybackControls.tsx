import { useEffect, useState, type RefObject } from 'react';
import { Maximize, Minimize, Volume2, VolumeX } from 'lucide-react';

type Props = {
  container: RefObject<HTMLDivElement | null>;
  hasSound: boolean;
  soundOn: boolean;
  onSoundToggle: () => void;
};

type DisplayMode = 'normal' | 'fullscreen' | 'clean-frame' | 'clean-frame-with-controls';

export default function PlaybackControls({ container, hasSound, soundOn, onSoundToggle }: Props) {
  const [mode, setMode] = useState<DisplayMode>('normal');
  const cleanFrame = mode === 'clean-frame' || mode === 'clean-frame-with-controls';

  useEffect(() => {
    const sync = () => setMode(document.fullscreenElement === container.current ? 'fullscreen' : 'normal');
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [container]);

  // On iPhone the document may not support native fullscreen. A tap on the
  // picture reveals the controls again, independently of film and story playback.
  useEffect(() => {
    const frame = container.current;
    if (!cleanFrame || !frame) return;
    const toggleControls = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('button, a')) return;
      setMode(previous => previous === 'clean-frame' ? 'clean-frame-with-controls' : 'clean-frame');
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMode('normal');
    };
    frame.addEventListener('click', toggleControls);
    document.addEventListener('keydown', escape);
    return () => {
      frame.removeEventListener('click', toggleControls);
      document.removeEventListener('keydown', escape);
    };
  }, [cleanFrame, container]);

  const toggleFullscreen = async () => {
    if (cleanFrame) {
      setMode('normal');
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (document.fullscreenEnabled && container.current?.requestFullscreen) {
      try {
        await container.current.requestFullscreen();
        return;
      } catch {
        // Embedded browsers sometimes expose the API but reject its request.
      }
    }
    setMode('clean-frame');
  };

  const soundLabel = soundOn ? 'Выключить звук' : 'Включить звук';
  const displayLabel = mode === 'normal' ? 'На весь экран' : 'Выйти из полноэкранного режима';
  return (
    <header className="playback-controls" data-concealed={mode === 'clean-frame'} aria-label="Управление просмотром">
      {hasSound && (
        <button type="button" onClick={onSoundToggle} aria-label={soundLabel} title={soundLabel} aria-pressed={soundOn}>
          {soundOn ? <Volume2 aria-hidden="true"/> : <VolumeX aria-hidden="true"/>}
        </button>
      )}
      <button type="button" onClick={toggleFullscreen} aria-label={displayLabel} title={displayLabel} aria-pressed={mode !== 'normal'}>
        {mode === 'normal' ? <Maximize aria-hidden="true"/> : <Minimize aria-hidden="true"/>}
      </button>
    </header>
  );
}
