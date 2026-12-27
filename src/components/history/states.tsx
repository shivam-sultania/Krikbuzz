// Shared loading, error and empty states for the historical pages.
import { BallMark, Stumps } from "../brand";
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-5 text-sm dark:border-red-800 dark:bg-red-950">
      <p className="font-semibold text-red-800 dark:text-red-200">Couldn&apos;t load this</p>
      <p className="mt-1 text-red-700 dark:text-red-300">{message}</p>
      <button type="button" onClick={onRetry} className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700">Try again</button>
    </div>
  );
}

export function Loading({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div className="relative space-y-3" aria-busy="true" aria-label={label}>
      <BallMark className="animate-roll absolute top-1/2 left-1/2 z-10 -mt-4 -ml-4 size-8 opacity-80" />
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-muted" />)}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card/50 p-6 text-center text-sm text-muted-foreground">
      <Stumps className="h-12 text-border" />
      <p>{children}</p>
    </div>
  );
}
