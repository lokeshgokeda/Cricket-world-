import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";

// The game is browser-only (WebGL), so it is loaded on the client and never server-rendered.
const GameApp = lazy(() => import("@/game/ui/GameApp"));

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "World of Cricket — 3D" },
      { name: "description", content: "A fully 3D, mobile-first cricket game: swipe to bat on real-scale grounds, with graphics that adapt to your device." },
      { property: "og:title", content: "World of Cricket — 3D" },
      { property: "og:description", content: "Swipe to bat in a true 3D cricket world. Plays in the browser, on phones first." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-background" />}>
      <GameApp />
    </Suspense>
  );
}
