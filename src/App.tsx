import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import PlaybackControls from './components/PlaybackControls';
import { bouquetWebp } from './assets/artwork';
import media from 'virtual:postcard-media';
import { trackScene, trackEvent } from './analytics/visit';
import { chapters, movie } from './story';
import { useStoryPlayer } from './hooks/useStoryPlayer';
import { useMusicController } from './components/MusicController';
import ParticleBackground from './components/ParticleBackground';
import TransitionManager from './components/TransitionManager';
import IntroScene from './scenes/IntroScene';
import NameScene from './scenes/NameScene';
import CinemaQuoteScene from './scenes/CinemaQuoteScene';
import { MovieScene, useMoviePrimer } from './scenes/MovieScene';
import MessageScene from './scenes/MessageScene';
import FlowerFinalScene from './scenes/FlowerFinalScene';
import './styles/postcard.css';

export default function App() {
  const [hidden, setHidden] = useState(document.hidden);
  const player = useStoryPlayer(hidden);
  const {chapter, started, paused, elapsedMs, goTo, screenKey, begin} = player;
  const music = useMusicController({available:media.piano, onStarted:() => trackEvent('music_start')});
  const {prime, preparedVideo} = useMoviePrimer(media.movie);
  const scene = chapters[chapter];
  const shell = useRef<HTMLDivElement>(null);
  const completed = useRef(false);

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  useEffect(() => { music.setPaused(paused); }, [paused, music.setPaused]);
  useEffect(() => {
    if (media.movie && player.pending !== null && chapters[player.pending].id === 'movie') {
      music.setDucked(true);
    }
  }, [player.pending, music.setDucked]);
  useEffect(() => { trackScene(scene.id); }, [scene.id, screenKey]);
  useEffect(() => {
    if (scene.id === 'bouquet' && elapsedMs >= scene.durationMs && !completed.current) {
      completed.current = true;
      trackEvent('view_complete');
    }
  }, [scene, elapsedMs]);

  const advanceMovie = useCallback((exit: 'completed' | 'skipped' | 'intertitle') => {
    if (exit === 'skipped') trackEvent('film_skip');
    goTo(4);
  }, [goTo]);
  const start = () => {
    prime();
    music.start();
    begin();
    goTo(1);
    const bouquet = new Image();
    bouquet.src = bouquetWebp;
  };
  const replay = () => {
    completed.current = false;
    prime();
    music.restart();
    begin();
    goTo(0);
  };
  const setParallax = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    shell.current?.style.setProperty('--pointer-x', ((event.clientX - rect.left) / rect.width * 6 - 3).toFixed(2) + 'px');
    shell.current?.style.setProperty('--pointer-y', ((event.clientY - rect.top) / rect.height * 5 - 2.5).toFixed(2) + 'px');
  };
  return <div ref={shell} className="postcard" data-paused={paused} data-chapter={chapter} onPointerMove={setParallax}>
    <PlaybackControls container={shell} hasSound={music.available || media.movie} soundOn={music.enabled} onSoundToggle={music.toggle}/>
    <div className="film-window">
      <TransitionManager leaving={player.pending !== null} sceneKey={screenKey}>
        {scene.id === 'name' && <NameScene started={started} onStart={start}/>}
        {scene.id === 'intro' && <IntroScene/>}
        {scene.id === 'quote' && <CinemaQuoteScene elapsedMs={elapsedMs}/>}
        {scene.id === 'movie' && <MovieScene preparedVideo={preparedVideo} available={media.movie} {...movie} fallbackMs={scene.durationMs}
          muted={!music.enabled} paused={paused || player.pending !== null} onStarted={() => trackEvent('film_start')}
          onComplete={() => trackEvent('film_complete')} onDuckingChange={music.setDucked} onContinue={advanceMovie}/>}
        {scene.id === 'message' && <MessageScene elapsedMs={elapsedMs}/>}
        {scene.id === 'bouquet' && <FlowerFinalScene elapsedMs={elapsedMs} onReplay={replay}/>}
      </TransitionManager>
      <ParticleBackground/>
      <div className="film-grain" aria-hidden="true"/>
      <div className="first-light" aria-hidden="true"><i/></div>
    </div>
    <span className="sr-only" aria-live="polite" aria-atomic="true">{'Сцена '+(chapter+1)+'. '+chapters[chapter].title}</span>
  </div>;
}
