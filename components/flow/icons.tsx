// Line icons drawn as heavy as the outlines on the stickers. Always decoration:
// the words next to them say what they mean.

const PATHS = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  heart: "M12 20C4 14.5 3.5 9 6 6.6c2-1.9 4.8-1 6 1.4 1.2-2.4 4-3.3 6-1.4C20.5 9 20 14.5 12 20z",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM16.2 16.2L21 21",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3",
  here: "M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3",
  walk: "M13 4.5a1.5 1.5 0 100 .01M11 21l1.5-6-2.5-3 1-5 3 2.5 3 1M10 12l-3 1.5M12.5 15l3 6",
  car: "M4 17v-4l2-5.5h12L20 13v4zM4 13h16M7 17v2M17 17v2",
  swap: "M4 8h13l-3.5-3.5M20 16H7l3.5 3.5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
  calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5",
  rise: "M12 3.5v2M4.9 7.4l1.4 1.4M19.1 7.4l-1.4 1.4M2.5 14.5h2M19.5 14.5h2M7.5 14.5a4.5 4.5 0 019 0M3.5 19h17",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7",
  set: "M6.5 12a5.5 5.5 0 0111 0M2.5 12h19M6.5 16.3h11M10 20.5h4",
  moon: "M20 14.5A8.5 8.5 0 119.5 4a7 7 0 0010.5 10.5z",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5.5l3.5 2",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-6 w-6", filled = false }: { name: IconName; className?: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
