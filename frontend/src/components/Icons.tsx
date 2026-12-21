// Small line icons drawn here (no icon library). They take the text colour of their parent.
const PATHS = {
  alert: "M12 3 2.5 20h19L12 3Zm0 6.5v5m0 2.8v.2",
  check: "M4 12.5 9.5 18 20 6.5",
  rain: "M7 15a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 7.5 3.75 3.75 0 0 1 17.5 15H7Zm1 3-1 3m6-3-1 3m6-3-1 3",
  drain: "M4 5h16v14H4V5Zm4 0v14m4-14v14m4-14v14",
  pump: "M5 20h14M8 20v-7h8v7M12 13V8m0 0H7V4m5 4h5v3",
  street: "M8 3 4 21m12-18 4 18M12 4v3m0 4v3m0 4v3",
  map: "M3 6 9 4l6 2 6-2v14l-6 2-6-2-6 2V6Zm6-2v14m6-12v14",
  cube: "M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.2M4 12h.2M4 18h.2",
  send: "M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z",
  play: "M7 4v16l13-8L7 4Z",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4v-9Z",
  help: "M9.3 9a2.8 2.8 0 1 1 4 2.6c-.9.45-1.3 1-1.3 2v.4m0 3v.2M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19Z",
  drop: "M12 3c3.5 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.5 6-11Z",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
