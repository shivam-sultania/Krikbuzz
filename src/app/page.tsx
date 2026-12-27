import type { Metadata } from "next";
import { HomeView } from "@/components/home/home-view";

export const metadata: Metadata = { title: "Krikbuzz Live · Live cricket, ball by ball" };

export default function Home() {
  return <HomeView />;
}
