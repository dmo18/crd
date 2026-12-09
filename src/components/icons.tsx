import type { ReactNode } from "react";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/**
 * Colored icon tiles (Apple Settings style): a 30px rounded square in one
 * fixed color per feature, with a white glyph. The same feature always gets
 * the same color and glyph everywhere in the app. Colors are tokens in
 * globals.css (`--tile-*`), each measured for 3:1 or more with the white glyph.
 */

function Glyph({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const FEATURES = {
  locations: { tile: "bg-tile-orange", glyph: <><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="m3 7.5 9 4.5 9-4.5M12 12v9" /></> },
  sets: { tile: "bg-tile-indigo", glyph: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></> },
  search: { tile: "bg-tile-blue", glyph: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4-4" /></> },
  add: { tile: "bg-tile-green", glyph: <path d="M12 5v14M5 12h14" /> },
  manage: { tile: "bg-tile-blue", glyph: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></> },
  deleted: { tile: "bg-tile-red", glyph: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /> },
  scans: { tile: "bg-tile-purple", glyph: <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" /> },
  export: { tile: "bg-tile-teal", glyph: <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" /> },
  import: { tile: "bg-tile-teal", glyph: <path d="M12 16V5m0 0-4 4m4-4 4 4M5 20h14" /> },
  connections: { tile: "bg-tile-purple", glyph: <path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5" /> },
  reading: { tile: "bg-tile-purple", glyph: <><path d="M4 6h16M4 12h10M4 18h7" /><circle cx="17.5" cy="16.5" r="2.5" /><path d="m19.5 18.5 1.5 1.5" /></> },
  photos: { tile: "bg-tile-teal", glyph: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m21 16-5-5-8 8" /></> },
  values: { tile: "bg-tile-yellow", glyph: <><path d="M12 3v18" /><path d="M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.7 4.5 3.2 4.5 1.5 4.5 3.3-2 3-4.5 3-4.5-1.3-4.5-3" /></> },
  activity: { tile: "bg-tile-gray", glyph: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></> },
  account: { tile: "bg-tile-slate", glyph: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5" /></> },
  password: { tile: "bg-tile-slate", glyph: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></> },
  devices: { tile: "bg-tile-slate", glyph: <><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></> },
  signout: { tile: "bg-tile-gray", glyph: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" /> },
  alerts: { tile: "bg-tile-pink", glyph: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></> },
  check: { tile: "bg-tile-gray", glyph: <path d="M3 12h4l2-5 4 10 2-5h6" /> },
  reset: { tile: "bg-tile-red", glyph: <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /></> },
  review: { tile: "bg-tile-orange", glyph: <path d="M5 12l5 5L20 7" /> },
  inventory: { tile: "bg-tile-blue", glyph: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18" /></> },
  wanted: { tile: "bg-tile-pink", glyph: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /> },
  card: { tile: "bg-tile-indigo", glyph: <><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M9 15h6" /><circle cx="12" cy="10" r="2.25" /></> },
} as const satisfies Record<string, { tile: string; glyph: ReactNode }>;

export type Feature = keyof typeof FEATURES;

/** The colored tile for a feature. Decorative: the row or button next to it always says what it is. */
export function IconTile({ feature, size = "md", className }: { feature: Feature; size?: "sm" | "md"; className?: string }) {
  const f = FEATURES[feature];
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-thumb text-tile-glyph",
        size === "sm" ? "size-6" : "size-[1.875rem]",
        f.tile,
        className,
      )}
    >
      <Glyph size={size === "sm" ? 14 : 17}>{f.glyph}</Glyph>
    </span>
  );
}

/** The chevron at the end of a row that opens another page. Decorative. */
export function Chevron({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className={cx("shrink-0 text-muted-2", className)}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}
