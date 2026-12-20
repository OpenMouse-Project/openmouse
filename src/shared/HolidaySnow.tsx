import { memo, type CSSProperties, type ReactNode } from "react";

interface FlakeSpec {
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  opacity: number;
}

// Deterministic, lightweight snow particles so there is no layout shift or JS animation loop.
const FLAKES: readonly FlakeSpec[] = Array.from({ length: 24 }, (_, i) => {
  const step = (i * 37 + 13) % 100;
  const size = 2 + (i % 3);
  const duration = 11 + ((i * 5) % 10);
  const delay = -((i * 1.7) % duration);
  const drift = ((i % 2 === 0 ? 1 : -1) * (10 + ((i * 7) % 18)));
  const opacity = 0.14 + ((i % 4) * 0.06);
  return { left: step, size, duration, delay, drift, opacity };
});

export const HolidaySnow = memo(function HolidaySnow({ active }: { active: boolean }): ReactNode {
  if (!active) return null;
  return (
    <div className="om-holiday-snow" aria-hidden="true">
      {FLAKES.map((flake, index) => (
        <span
          key={index}
          className="om-holiday-flake"
          style={{
            "--flake-left": `${flake.left}%`,
            "--flake-size": `${flake.size}px`,
            "--flake-duration": `${flake.duration}s`,
            "--flake-delay": `${flake.delay}s`,
            "--flake-drift": `${flake.drift}px`,
            "--flake-opacity": String(flake.opacity),
          } as CSSProperties}
        />
      ))}
    </div>
  );
});
