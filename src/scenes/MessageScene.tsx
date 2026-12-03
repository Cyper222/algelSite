import { storyText } from '../story';
import '../styles/inner-scenes.css';

export default function MessageScene({ elapsedMs }: { elapsedMs: number }) {
  const paragraph = elapsedMs >= 9600 ? 2 : elapsedMs >= 4950 ? 1 : 0;
  const nextChange = [4950, 9600, Infinity][paragraph];
  return (
    <section className="inner-scene message-scene" aria-label="Личное послание">
      <div className="message-scene__content">
        <div className="message-scene__passage" aria-live="polite">
          <div className="message-scene__fade" data-leaving={elapsedMs >= nextChange - 650}>
            <p key={paragraph}>{storyText.message[paragraph]}</p>
          </div>
        </div>
        <div className="message-scene__progress" aria-hidden="true">
          {[0, 1, 2].map((index) => <i key={index} data-current={index === paragraph} />)}
        </div>
      </div>
    </section>
  );
}
