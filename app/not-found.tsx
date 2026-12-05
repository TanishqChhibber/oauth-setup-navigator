import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-xl px-6 py-24 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">No guide here yet</h1>
      <p className="mt-3 text-muted">
        We don&apos;t have a guide at this address. Search for the app on the home page and the agent will research one.
      </p>
      <Link href="/" className="mt-6 inline-block rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background">
        Search for an app
      </Link>
    </main>
  );
}
