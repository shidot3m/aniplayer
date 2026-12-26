import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useCatalogStore } from "@/features/catalog";
import { usePlayerStore } from "@/features/player";
import { findBookmarkCategory, isReleaseWatched } from "@/shared/lib/releaseUtils";
import { resumePositionOf } from "@/shared/lib/watchProgress";
import type { EpisodeItem, Release } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { useFranchises } from "../hooks/useFranchises";
import { useReleaseDownloader } from "../hooks/useReleaseDownloader";
import { useStartEpisode } from "../hooks/useStartEpisode";
import { EpisodesTabContent } from "./EpisodesTabContent";
import { RelatedTab } from "./RelatedTab";
import { ReleaseHero } from "./ReleaseHero";

interface ReleaseDetailsProps {
  release: Release;
  onBack: () => void;
}

export function ReleaseDetails({ release, onBack }: ReleaseDetailsProps) {
  const {
    bookmarks,
    setBookmark,
    removeBookmark,
    history,
    setEpisodeWatched,
    selectReleaseWithDetails,
  } = useCatalogStore();
  const { playEpisode } = usePlayerStore();
  const [activeTab, setActiveTab] = useState<string>("episodes");
  const { downloadingEpIds, isDownloadingAll, handleDownload, handleDownloadAll } =
    useReleaseDownloader(release);
  const { franchises, isLoading: isLoadingFranchises } = useFranchises(release.id);
  const { startEpisode, startPosition, playButtonText } = useStartEpisode(
    release.id,
    release.episodes,
    history,
  );

  const handlePlay = (episode: EpisodeItem, position?: number) => {
    playEpisode(release, episode, position ?? resumePositionOf(history, release.id, episode.id));
  };

  const currentCategory = findBookmarkCategory(bookmarks, release.id);
  const isWatched = isReleaseWatched(release, history, currentCategory);
  const totalRelatedCount = franchises.reduce(
    (acc, franchise) => acc + (franchise.franchise_releases?.length || 0),
    0,
  );
  const hasEpisodes = (release.episodes?.length ?? 0) > 0;

  return (
    <div className="screen-main pt-[18px]">
      <Button
        variant="ghost"
        size="sm"
        onClick={onBack}
        className="-ml-2 mb-5 gap-1.5 text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Назад в каталог
      </Button>

      <ReleaseHero
        release={release}
        isWatched={isWatched}
        currentCategory={currentCategory}
        startEpisode={startEpisode}
        startPosition={startPosition}
        playButtonText={playButtonText}
        isDownloadingAll={isDownloadingAll}
        canDownload={hasEpisodes}
        onPlay={handlePlay}
        onDownloadAll={handleDownloadAll}
        onBookmarkChange={(category) => setBookmark(release.id, category, release)}
        onRemoveBookmark={() => removeBookmark(release.id)}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-[22px] gap-[26px]">
          <TabsTrigger value="episodes" className="px-0.5 pt-0 pb-3 text-[13px]">
            Эпизоды ({release.episodes?.length || 0})
          </TabsTrigger>
          <TabsTrigger value="related" className="px-0.5 pt-0 pb-3 text-[13px]">
            Связанные {totalRelatedCount > 0 ? `(${totalRelatedCount})` : ""}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="episodes" className="panel-enter">
          <EpisodesTabContent
            episodes={release.episodes}
            releaseId={release.id}
            fallbackSource={release.poster}
            history={history}
            downloadingEpIds={downloadingEpIds}
            isDownloadingAll={isDownloadingAll}
            onPlay={handlePlay}
            onToggleWatched={(episode, completed) =>
              setEpisodeWatched(release.id, episode, completed)
            }
            onDownload={handleDownload}
            onDownloadAll={handleDownloadAll}
          />
        </TabsContent>

        <TabsContent value="related" className="panel-enter">
          <RelatedTab
            isLoading={isLoadingFranchises}
            franchises={franchises}
            currentReleaseId={release.id}
            onSelectRelease={selectReleaseWithDetails}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
