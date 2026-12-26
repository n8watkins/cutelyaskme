const PATHS = {
  left: "M75 0C75 62 25 38 25 100",
  right: "M25 0C25 62 75 38 75 100",
  middle: "M25 0C25 62 50 38 50 100",
} as const;

/** The way from one of them to the other. The note goes along it as you scroll. */
export function Route({ to }: { to: keyof typeof PATHS }) {
  return (
    <div aria-hidden className={`route route-${to}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <path d={PATHS[to]} vectorEffect="non-scaling-stroke" className="route-line" />
      </svg>
      <svg viewBox="0 0 84 62" className="route-note">
        <rect x="5" y="5" width="74" height="52" rx="10" fill="#fff" stroke="#fff" strokeWidth="10" />
        <rect x="6" y="6" width="72" height="50" rx="8" fill={to === "right" ? "#fff6e3" : "#ffb8d6"} stroke="#4a1d3f" strokeWidth="4" />
        <path d="M9 10l27 23c4 3 8 3 12 0l27-23" fill="none" stroke="#4a1d3f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="33" cy="43" r="2.6" fill="#4a1d3f" />
        <circle cx="51" cy="43" r="2.6" fill="#4a1d3f" />
        <path d="M38 46.5c2.5 2.4 5.5 2.4 8 0" fill="none" stroke="#4a1d3f" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}
