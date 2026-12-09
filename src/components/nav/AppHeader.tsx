import Link from "next/link";

/** The Card Vault mark: a card in a soft raised tile. Decorative; the name is always written next to it. */
export function BrandMark({ size = "md" }: { size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-12 rounded-card" : "size-8 rounded-[0.625rem]";
  const icon = size === "lg" ? 26 : 18;
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center bg-accent text-accent-text shadow-accent ${box}`}>
      <svg viewBox="0 0 24 24" width={icon} height={icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <rect x="6" y="3" width="12" height="18" rx="2" />
        <path d="M9 15h6" />
        <circle cx="12" cy="10" r="2.25" />
      </svg>
    </span>
  );
}

/** The slim bar at the top of every signed-in page: the app's name, which also leads home. */
export function AppHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-border/70 bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-12 w-full max-w-xl items-center px-4">
        <Link href="/" className="-mx-2 inline-flex min-h-11 items-center gap-2.5 rounded-control px-2 text-[0.9375rem] font-semibold tracking-tight transition-colors hover:bg-surface-hover">
          <BrandMark />
          <span>Card Vault</span>
        </Link>
      </div>
    </header>
  );
}
