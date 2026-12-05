import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid h-6 w-6 place-items-center rounded-md bg-foreground font-mono text-[11px] text-background">
            OA
          </span>
          OAuth Setup Navigator
        </Link>
        <nav className="flex items-center gap-5 text-sm text-muted">
          <Link href="/#library" className="hidden hover:text-foreground sm:inline">
            Library
          </Link>
          <Link href="/methodology" className="hover:text-foreground">
            Methodology
          </Link>
          <Link href="/verification" className="hover:text-foreground">
            Verification
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
