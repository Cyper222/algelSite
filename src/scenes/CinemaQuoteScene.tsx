import { storyText } from '../story';
import '../styles/inner-scenes.css';

export default function CinemaQuoteScene({ elapsedMs }: { elapsedMs: number }) {
  const [first, second] = storyText.quote;
  const split = first.indexOf(',');
  const lines = split >= 0 ? [first.slice(0, split + 1), first.slice(split + 1).trim()] : [first];
  return (
    <section className="inner-scene quote-scene" aria-label="Кинематографическая фраза">
      <div className="quote-scene__content">
        <span className="quote-scene__mark" aria-hidden="true">“</span>
        <blockquote>
          <p className="quote-scene__first">
            {lines.map((line, i) => <span className="inner-reveal" data-shown={i === 0 || elapsedMs >= 800} key={line}>{line}{i === 0 && ' '}</span>)}
          </p>
          <p className="quote-scene__second inner-reveal" data-shown={elapsedMs >= 3300}>{second}</p>
        </blockquote>
      </div>
    </section>
  );
}
