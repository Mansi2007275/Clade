"use client";

import { useEffect, useRef, useState } from "react";

function reducedMotion() {
  return typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Counts a tinybar amount from its previous value to the new one with BigInt maths.
// Returns the tinybar string to display; updates text only, never style attributes.
export function useCountUp(target: string | undefined, duration = 600) {
  const [shown, setShown] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const settle = () => {
      current.current = target;
      setShown(target);
    };
    if (target === undefined || reducedMotion()) return settle();
    const from = current.current === undefined ? 0n : BigInt(current.current);
    const to = BigInt(target);
    if (from === to) return settle();

    let frame = 0;
    const start = performance.now();
    const step = (time: number) => {
      const progress = Math.min(1, (time - start) / duration);
      if (progress >= 1) return settle();
      const eased = 1 - (1 - progress) ** 3;
      const value = String(from + ((to - from) * BigInt(Math.round(eased * 1000))) / 1000n);
      current.current = value;
      setShown(value);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}

export function ago(since: number, now: number) {
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  return seconds < 60 ? `Updated ${seconds} s ago` : `Updated ${Math.floor(seconds / 60)} min ago`;
}
