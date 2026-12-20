import { COMPACT_HERO_TYPE, LANDING_HERO } from '@/config/landing-hero';
import { useEffect, useRef, useState } from 'react';
import { Platform, Text } from 'react-native';

/* ANIMATION STORYBOARD
 *    0ms   landing entrance reveals the two lines as whole units
 * 1800ms   outgoing phrase lifts a short distance and fades as one
 * +140ms   incoming letters rise in a 120ms left-to-right cascade
 * +820ms   last letter rests exactly on the original baseline
 * 2400ms   advance again; every phrase uses the same hold
 * Reduced motion keeps public chains visible.
 */
const TIMING = {
  openingHold: 1800, // let the entrance settle and the opening message be read
  phraseHold: 2400, // steady cadence, independent of phrase length
  transition: 560, // long deceleration, with no bounce
  exit: 180, // fast, quiet departure
  cascade: 120, // total stagger window, not a delay per character
  enterDelay: 140, // near-sequential handoff without a blank beat
  fadeIn: 240, // full ink arrives before the letters finish settling
};
const WORDS = {
  phrases: LANDING_HERO.phrases,
  enterOffset: '70%',
  exitOffset: '-24%',
  enterEasing: 'cubic-bezier(.22, 1, .36, 1)',
  exitEasing: 'cubic-bezier(.4, 0, 1, 1)',
};

export function HeroHeading({ wide, active }: { wide: boolean; active: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active || !heading.current) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: ReturnType<typeof setTimeout>;
    let inView = typeof IntersectionObserver === 'undefined';
    let current = 0;
    const advance = () => {
      current = (current + 1) % WORDS.phrases.length;
      setStage(current);
      timer = setTimeout(advance, TIMING.phraseHold);
    };
    const updateTimer = () => {
      clearTimeout(timer);
      if (preference.matches) {
        current = 0;
        setStage(0);
      } else if (inView && !document.hidden) {
        timer = setTimeout(advance, current === 0 ? TIMING.openingHold : TIMING.phraseHold);
      }
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      updateTimer();
    });
    observer?.observe(heading.current);
    setStage(0);
    updateTimer();
    document.addEventListener('visibilitychange', updateTimer);
    preference.addEventListener('change', updateTimer);
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', updateTimer);
      preference.removeEventListener('change', updateTimer);
    };
  }, [active]);

  if (Platform.OS !== 'web') {
    return (
      <Text
        role="heading"
        aria-level={1}
        className="text-text font-pp-sans-medium text-[40px] leading-[43px] tracking-[-1.25px] min-[375px]:text-[46px] min-[375px]:leading-[50px] min-[430px]:text-[52px] min-[430px]:leading-[56px] min-[540px]:text-[64px] min-[540px]:leading-[69px]"
      >
        {`${LANDING_HERO.prefix}\n${WORDS.phrases[0]}`}
      </Text>
    );
  }
  return (
    <>
      <h1
        ref={heading}
        className={`hero-heading text-text font-pp-sans-medium ${wide ? 'hero-heading-wide' : ''}`}
        aria-label={`${LANDING_HERO.prefix} ${WORDS.phrases[0]}`}
      >
        <span className="hero-line" aria-hidden="true">
          <span className="hero-line-content">{LANDING_HERO.prefix}</span>
        </span>
        <span className="hero-line" aria-hidden="true">
          <span className="hero-words hero-line-content">
            {WORDS.phrases.map((phrase, index) => (
              <span
                key={phrase}
                className="hero-word"
                data-active={stage === index}
                data-previous={index === (stage + WORDS.phrases.length - 1) % WORDS.phrases.length}
              >
                {Array.from(phrase).map((letter, letterIndex) => (
                  <span
                    key={letterIndex}
                    className="hero-letter"
                    // nw-keep(animated): letter position and active phrase determine the transition delay.
                    style={{
                      transitionDelay: `${stage === index ? TIMING.enterDelay + (letterIndex / Math.max(1, phrase.length - 1)) * TIMING.cascade : 0}ms`,
                    }}
                  >
                    {letter === ' ' ? '\u00a0' : letter}
                  </span>
                ))}
              </span>
            ))}
          </span>
        </span>
      </h1>
      <style>{`
      .hero-heading { margin:0; ${COMPACT_HERO_TYPE} text-align:left; }
      @media (max-width:540px) and (max-height:800px) { .hero-heading { font-size:36px; } }
      .hero-heading-wide { font-size:72px; line-height:78px; letter-spacing:-2px; font-weight:500; }
      .hero-line { display:block; overflow:hidden; }
      .hero-line-content { display:block; }
      .hero-words { display:grid; overflow:hidden; }
      .hero-word { grid-area:1 / 1; white-space:nowrap; }
      .hero-letter { display:inline-block; opacity:0; transform:translateY(${WORDS.enterOffset}); }
      .hero-word[data-previous="true"] .hero-letter { opacity:0; transform:translateY(${WORDS.exitOffset}); transition:transform ${TIMING.exit}ms ${WORDS.exitEasing}, opacity ${TIMING.exit}ms ${WORDS.exitEasing}; }
      .hero-word[data-active="true"] .hero-letter { opacity:1; transform:translateY(0); transition:transform ${TIMING.transition}ms ${WORDS.enterEasing}, opacity ${TIMING.fadeIn}ms ease-out; }
      @media (prefers-reduced-motion:reduce) {
        .hero-word .hero-letter { transition:none !important; transform:none !important; opacity:0 !important; }
        .hero-word:first-child .hero-letter { opacity:1 !important; }
      }
    `}</style>
    </>
  );
}
