import { Suspense, useEffect, useState } from "react";
import { BookmarksView } from "@/features/bookmarks";
import {
  GenresView,
  GenreView,
  HeroCarousel,
  ReleaseSchedule,
  ReleasesGrid,
  SearchView,
  useCatalogStore,
} from "@/features/catalog";
import { ContinueWatching } from "@/features/continue-watching";
import { DownloadFloatingWidget, DownloadsView, useDownloadStore } from "@/features/downloads";
import { LazyPlayerOverlay, usePlayerStore } from "@/features/player";
import { ReleaseDetails } from "@/features/release";
import { SettingsDialog } from "@/features/settings";
import { useShellStore } from "@/shared/lib/shell";
import { nextWatchTarget } from "@/shared/lib/watchProgress";
import type { GenreItem, Release } from "@/shared/types";
import { Header } from "./Header";
import { smoothWheelRef } from "./smoothWheel";

function enterScreen(node: HTMLDivElement | null) {
  if (!node) return;
  const scroller = node.closest("main");
  if (scroller) scroller.scrollTop = 0;
  if (!node.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const enter = node.animate(
    [
      { opacity: 0.72, transform: "translateY(4px)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    { duration: 200, easing: "cubic-bezier(.22,.61,.36,1)" },
  );
  return () => enter.cancel();
}

export default function App() {
  const {
    selectedRelease,
    setSelectedRelease,
    selectReleaseWithDetails,
    latestReleases,
    selectedGenre,
    selectGenre,
    loadInitialData,
  } = useCatalogStore();

  const { activeScreen, showScreen, showDetails, openDetails, backFromDetails } = useShellStore();

  const { isPlayerOpen, closePlayer, currentRelease, currentEpisode, initSettings } =
    usePlayerStore();

  const { listenToProgress, fetchDownloadedEpisodes } = useDownloadStore();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    loadInitialData();
    initSettings();
    let unlistenFn: (() => void) | undefined;
    async function initDownloads() {
      unlistenFn = await listenToProgress();
      fetchDownloadedEpisodes();
    }
    initDownloads();
    return () => {
      if (unlistenFn) unlistenFn();
    };
  }, [loadInitialData, initSettings, listenToProgress, fetchDownloadedEpisodes]);

  const handleSelectRelease = (release: Release) => {
    openDetails();
    selectReleaseWithDetails(release);
  };

  const playFeatured = async (release: Release) => {
    const full = await useCatalogStore.getState().fetchReleaseDetails(release.id);
    if (useShellStore.getState().activeScreen !== "home") return;
    const target = nextWatchTarget(
      full?.episodes ?? [],
      useCatalogStore.getState().history,
      release.id,
    );
    if (!full || !target) return handleSelectRelease(release);
    await usePlayerStore.getState().playEpisode(full, target.episode, target.startPosition);
  };

  const handleSelectGenre = (genre: GenreItem) => {
    selectGenre(genre);
    showScreen("genre");
  };

  if (isPlayerOpen && currentRelease && currentEpisode) {
    return (
      <Suspense
        fallback={
          <div className="flex h-full w-full flex-col bg-background text-foreground selection:bg-accent selection:text-background overflow-hidden">
            <Header onOpenSettings={() => setIsSettingsOpen(true)} />
            <div className="flex flex-1 items-center justify-center text-muted-foreground">
              Загрузка плеера…
            </div>
          </div>
        }
      >
        <LazyPlayerOverlay
          release={currentRelease}
          episode={currentEpisode}
          onBack={async () => {
            // Returning to the screen the player was opened from: the shell screen is
            // untouched while the player is open, so closing is the whole policy.
            await closePlayer();
          }}
          onGoToRelease={async () => {
            setSelectedRelease(currentRelease);
            showDetails();
            await closePlayer();
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-background text-foreground selection:bg-accent selection:text-background overflow-hidden">
      <main ref={smoothWheelRef} className="relative flex-1 overflow-y-auto overflow-x-hidden">
        <div className="heart-field">
          <Header onOpenSettings={() => setIsSettingsOpen(true)} />
          <div key={activeScreen} ref={enterScreen} className="relative">
            {activeScreen === "home" && (
              <>
                <HeroCarousel
                  releases={latestReleases}
                  onSelectRelease={handleSelectRelease}
                  onPlay={playFeatured}
                />
                <div className="px-5 pt-2.5 pb-5 min-[861px]:px-10">
                  <ContinueWatching onSelectRelease={handleSelectRelease} />

                  <ReleasesGrid onSelectRelease={handleSelectRelease} />

                  <ReleaseSchedule onSelectRelease={handleSelectRelease} />
                </div>
              </>
            )}

            {activeScreen === "genres" && <GenresView onSelectGenre={handleSelectGenre} />}

            {activeScreen === "genre" && selectedGenre && (
              <GenreView
                genre={selectedGenre}
                onSelectRelease={handleSelectRelease}
                onBack={() => showScreen("genres")}
              />
            )}

            {activeScreen === "search" && <SearchView onSelectRelease={handleSelectRelease} />}

            {activeScreen === "bookmarks" && (
              <BookmarksView onSelectRelease={handleSelectRelease} />
            )}

            {activeScreen === "downloads" && <DownloadsView />}

            {activeScreen === "details" && selectedRelease && (
              <ReleaseDetails release={selectedRelease} onBack={backFromDetails} />
            )}
          </div>
        </div>
      </main>

      {/* Settings Dialog */}
      <SettingsDialog isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

      {/* Floating Download Widget */}
      <DownloadFloatingWidget />
    </div>
  );
}
