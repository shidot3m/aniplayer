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
import type { GenreItem, Release } from "@/shared/types";
import { Header } from "./Header";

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

  const handleSelectGenre = (genre: GenreItem) => {
    selectGenre(genre);
    showScreen("genre");
  };

  if (isPlayerOpen && currentRelease && currentEpisode) {
    return (
      <Suspense
        fallback={
          <div className="heart-field flex h-screen w-full flex-col bg-background text-foreground font-sans selection:bg-accent selection:text-background overflow-hidden">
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
            await closePlayer();
            if (selectedRelease) {
              showDetails();
            } else {
              showScreen("home");
            }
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
    <div className="heart-field flex h-screen w-full flex-col bg-background text-foreground font-sans selection:bg-accent selection:text-background overflow-hidden">
      {/* Header */}
      <Header onOpenSettings={() => setIsSettingsOpen(true)} />

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto overflow-x-hidden">
        <div key={activeScreen} className="screen-enter">
          {activeScreen === "home" && (
            <div className="mx-auto max-w-7xl px-6 py-6">
              <HeroCarousel releases={latestReleases} onSelectRelease={handleSelectRelease} />

              <ContinueWatching onSelectRelease={handleSelectRelease} />

              <ReleasesGrid onSelectRelease={handleSelectRelease} />

              <ReleaseSchedule onSelectRelease={handleSelectRelease} />
            </div>
          )}

          {activeScreen === "genres" && (
            <GenresView selectedGenre={selectedGenre} onSelectGenre={handleSelectGenre} />
          )}

          {activeScreen === "genre" && selectedGenre && (
            <GenreView
              genre={selectedGenre}
              onSelectRelease={handleSelectRelease}
              onBack={() => showScreen("genres")}
            />
          )}

          {activeScreen === "search" && <SearchView onSelectRelease={handleSelectRelease} />}

          {activeScreen === "bookmarks" && <BookmarksView onSelectRelease={handleSelectRelease} />}

          {activeScreen === "downloads" && <DownloadsView />}

          {activeScreen === "details" && selectedRelease && (
            <ReleaseDetails release={selectedRelease} onBack={backFromDetails} />
          )}
        </div>
      </main>

      {/* Settings Dialog */}
      <SettingsDialog isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />

      {/* Floating Download Widget */}
      <DownloadFloatingWidget />
    </div>
  );
}
