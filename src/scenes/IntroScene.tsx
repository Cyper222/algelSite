import { storyText } from '../story';
import { heroRose } from '../assets/artwork';

export default function IntroScene() {
  return (
    <section className="intro-scene" aria-labelledby="intro-title">
      <div className="intro-art" aria-hidden="true">
        <img className="hero-rose" src={heroRose} alt="" draggable="false" />
      </div>
      <div className="petal-near petal-one" aria-hidden="true" />
      <div className="petal-near petal-two" aria-hidden="true" />
      <div className="intro-copy">
        <h1 id="intro-title">
          <span>{storyText.intro[0]}</span>{' '}
          <span>{storyText.intro[1]}</span>{' '}
          <em>{storyText.intro[2]}</em>
        </h1>
      </div>
    </section>
  );
}
