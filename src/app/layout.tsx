import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Big_Shoulders, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { SiteHeader } from "@/components/site-header";
import { BallMark, Stumps } from "@/components/brand";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Stadium-signage display face for headings and score digits.
const display = Big_Shoulders({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "Krikbuzz Live",
  description: "Live cricket scores, ball by ball, with predictions and fan chat.",
};

export const viewport: Viewport = {
  themeColor: "#123b2c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow">
          Skip to content
        </a>
        <Providers>
          <SiteHeader />
          <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:py-8">
            {children}
          </main>
          <footer className="bg-stadium relative mt-8 overflow-hidden text-emerald-50">
            <Stumps className="pointer-events-none absolute -bottom-3 right-6 h-28 text-white/10" />
            <div className="relative mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="flex items-center gap-2">
                  <BallMark className="size-7" />
                  <span className="font-display text-2xl font-extrabold uppercase tracking-wide text-white">Krikbuzz</span>
                </p>
                <p className="mt-2 max-w-sm text-sm text-emerald-100/80">
                  Live cricket, ball by ball. A personal project: the live match is a replay of a real final.
                </p>
              </div>
              <div className="space-y-2 text-sm sm:text-right">
                <nav aria-label="Footer" className="flex gap-4 sm:justify-end">
                  <Link href="/" className="hover:text-white hover:underline">Home</Link>
                  <Link href="/calendar" className="hover:text-white hover:underline">Calendar</Link>
                  <Link href="/leagues" className="hover:text-white hover:underline">Leagues</Link>
                </nav>
                <p className="text-xs text-emerald-100/70">
                  Historical ball-by-ball data from <a href="https://cricsheet.org" className="underline underline-offset-2 hover:text-white">Cricsheet</a>.
                  Fixtures from Sportmonks. Player photos from Wikimedia Commons (credited on each photo).
                </p>
              </div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
