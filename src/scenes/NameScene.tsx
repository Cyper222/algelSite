import { Play } from 'lucide-react';
import { storyText } from '../story';
import { heroRose } from '../assets/artwork';
import '../styles/inner-scenes.css';

type NameSceneProps = {
  started: boolean;
  onStart: () => void;
};

export default function NameScene({ started, onStart }: NameSceneProps) {
  return (
    <section className="inner-scene name-scene" aria-labelledby="name-title">
      <img className="name-scene__rose" src={heroRose} alt="" fetchPriority="high" draggable="false" />
      <div className="name-scene__veil" aria-hidden="true" />
      <div className="name-scene__title">
        <h1 id="name-title">{storyText.name}</h1>
        <button type="button" className="gold-button open-button" onClick={onStart}
          disabled={started} aria-hidden={started} data-hidden={started}>
          <Play size={16} strokeWidth={1.5} fill="currentColor" aria-hidden="true" />
          ОТКРЫТЬ СЮРПРИЗ
        </button>
      </div>
    </section>
  );
}
