import { RotateCcw } from 'lucide-react';
import { storyText } from '../story';
import { bouquetPng, bouquetWebp } from '../assets/artwork';
import '../styles/inner-scenes.css';

type Props = { elapsedMs: number; onReplay: () => void };

export default function FlowerFinalScene({ elapsedMs, onReplay }: Props) {
  return (
    <section className="inner-scene final-scene" aria-labelledby="final-title">
      <picture className="final-scene__picture">
        <source srcSet={bouquetWebp} type="image/webp" />
        <img src={bouquetPng} alt="Большой букет бархатных красных роз" />
      </picture>
      <div className="final-scene__veil" aria-hidden="true" />
      <div className="final-scene__content">
        <h2 className="inner-reveal" data-shown={elapsedMs >= 300} id="final-title">{storyText.finale}</h2>
        <p className="final-scene__signature inner-reveal" data-shown={elapsedMs >= 2200}>{storyText.signature}</p>
        <div className="inner-reveal" data-shown={elapsedMs >= 3400}>
          <button className="final-scene__replay" type="button" disabled={elapsedMs < 3400} onClick={onReplay}>
            <RotateCcw size={15} strokeWidth={1.6} aria-hidden="true" />Посмотреть ещё раз
          </button>
        </div>
      </div>
    </section>
  );
}
