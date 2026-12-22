import { useMemo } from "react";
import { nextWatchTarget, type WatchIntent } from "@/shared/lib/watchProgress";
import type { EpisodeItem, HistoryItem } from "@/shared/types";

interface StartEpisodeInfo {
  startEpisode: EpisodeItem | null;
  startPosition: number;
  playButtonText: string;
}

const PLAY_BUTTON_TEXT: Record<WatchIntent, (ordinal: number) => string> = {
  start: (ordinal) => `Смотреть с ${ordinal} эпизода`,
  resume: (ordinal) => `Продолжить с ${ordinal} эпизода`,
  next: (ordinal) => `Продолжить с ${ordinal} эпизода`,
  rewatch: (ordinal) => `Пересмотреть с ${ordinal} эпизода`,
};

export function useStartEpisode(
  releaseId: number,
  episodes: EpisodeItem[] | undefined,
  history: HistoryItem[],
): StartEpisodeInfo {
  return useMemo(() => {
    const target = nextWatchTarget(episodes ?? [], history, releaseId);
    if (!target) {
      return { startEpisode: null, startPosition: 0, playButtonText: "Эпизоды недоступны" };
    }

    return {
      startEpisode: target.episode,
      startPosition: target.startPosition,
      playButtonText: PLAY_BUTTON_TEXT[target.intent](target.episode.ordinal),
    };
  }, [episodes, history, releaseId]);
}
