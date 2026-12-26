import { useCallback, useEffect, useRef, useState } from "react";

/** Rotate only while the carousel is visible and nobody is interacting with it. */
export function useHeroRotation(count: number) {
  const carousel = useRef<HTMLElement>(null);
  const [requested, setRequested] = useState(0);
  const active = Math.max(0, Math.min(requested, count - 1));

  const goTo = useCallback(
    (index: number) => {
      if (count < 2) return;
      const next = ((index % count) + count) % count;
      if (next === active) return;
      const track = carousel.current?.firstElementChild;
      if (track?.animate && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        const slides = track.querySelectorAll("article");
        const offset = next === (active + 1) % count ? 8 : -8;
        const easing = "cubic-bezier(0.22,0.61,0.36,1)";
        for (const animation of track.getAnimations()) animation.cancel();
        track.animate(
          [
            { filter: "blur(0)" },
            { filter: "blur(6px)", offset: 260 / 640 },
            { filter: "blur(6px)", offset: 380 / 640 },
            { filter: "blur(0)" },
          ],
          { duration: 640 },
        );
        for (const i of [active, next]) {
          const slide = slides[i];
          if (!slide) continue;
          for (const animation of slide.getAnimations()) animation.cancel();
          const hidden = `translateX(${i === active ? -offset : offset}%)`;
          slide.animate(
            { transform: i === active ? ["translateX(0)", hidden] : [hidden, "translateX(0)"] },
            { duration: 750, easing },
          );
          slide.animate({ opacity: i === active ? [1, 0] : [0, 1] }, { duration: 650, easing });
        }
      }
      setRequested(next);
    },
    [active, count],
  );

  useEffect(() => {
    const element = carousel.current;
    if (!element || count < 2) return;
    const timer = window.setInterval(() => {
      if (
        document.hidden ||
        element.matches(":hover, :focus-within") ||
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
        element.getBoundingClientRect().bottom <= 0 ||
        document.querySelector('[aria-modal="true"]')
      )
        return;
      goTo(active + 1);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [active, count, goTo]);

  return { active, goTo, carousel };
}
