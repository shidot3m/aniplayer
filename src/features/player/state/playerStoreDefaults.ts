import type {
  Anime4kPresetItem,
  EpisodeItem,
  PlayerHotkeysConfig,
  ReleaseDetails,
  VideoQuality,
} from "@/shared/types";

export const DEFAULT_ANIME4K_PRESET = "Mode A+A (HQ)";

export const ANIME4K_PRESETS: Anime4kPresetItem[] = [
  {
    id: "Mode A (HQ)",
    label: "Mode A (HQ)",
    description: "Восстановление четких контуров и апскейл. Идеально для качественного 1080p.",
  },
  {
    id: "Mode A+A (HQ)",
    label: "Mode A+A (HQ)",
    description:
      "Максимальная четкость: двухпроходная CNN-реконструкция линий. Рекомендуется для мощных GPU.",
  },
  {
    id: "Mode B (HQ)",
    label: "Mode B (HQ)",
    description:
      "Шумоподавление и сглаживание артефактов компрессии. Идеально для 720p/1080p с дефектами.",
  },
  {
    id: "Mode B+B (HQ)",
    label: "Mode B+B (HQ)",
    description: "Усиленное подавление сильных артефактов и мягкая реконструкция контуров.",
  },
  {
    id: "Mode C (HQ)",
    label: "Mode C (HQ)",
    description: "Глубокое удаление шумов и артефактов. Для старых аниме, DVD-рипов и 480p.",
  },
  {
    id: "Mode C+A (HQ)",
    label: "Mode C+A (HQ)",
    description: "Удаление тяжелых шумов с последующим резким восстановлением контуров Mode A.",
  },
];

export const DEFAULT_HOTKEYS: PlayerHotkeysConfig = {
  togglePlay: "Space",
  seekBack: "ArrowLeft",
  seekForward: "ArrowRight",
  volumeUp: "ArrowUp",
  volumeDown: "ArrowDown",
  toggleMute: "KeyM",
  toggleFullscreen: "KeyF",
  skipOpEd: "KeyS",
  nextEpisode: "KeyN",
  prevEpisode: "KeyP",
};

export interface PlayerState {
  isPlayerOpen: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  speed: number;
  anime4kPreset: string;
  anime4kEnabled: boolean;
  /** Why the WebGPU renderer gave up this session, or null while it is not running. */
  enhancementFault: string | null;
  autoSkipOpening: boolean;
  autoSkipEnding: boolean;
  autoSkipOpEd: boolean;
  autoplayNext: boolean;
  activeQuality: VideoQuality;
  preferredQuality: VideoQuality;
  hotkeys: PlayerHotkeysConfig;
  currentRelease: ReleaseDetails | null;
  currentEpisode: EpisodeItem | null;
  isDrawerOpen: boolean;
  isSettingsOpen: boolean;
  playbackError: string | null;

  // Actions
  openPlayer: (release: ReleaseDetails, episode: EpisodeItem, startPos?: number) => Promise<void>;
  playEpisode: (release: ReleaseDetails, episode: EpisodeItem, startPos?: number) => Promise<void>;
  closePlayer: () => Promise<void>;
  /** Ends the session after playback failed, keeping the overlay to show why. */
  reportFault: (message: string) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  togglePlay: () => Promise<void>;
  seek: (seconds: number) => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  seekRelative: (offset: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  toggleMute: () => Promise<void>;
  setSpeed: (speed: number) => Promise<void>;
  setAnime4kPreset: (preset: string) => Promise<void>;
  setAnime4kEnabled: (enabled: boolean) => Promise<void>;
  setEnhancementFault: (fault: string | null) => void;
  setAutoSkipOpening: (enabled: boolean) => void;
  setAutoSkipEnding: (enabled: boolean) => void;
  setAutoSkipOpEd: (enabled: boolean) => void;
  setAutoplayNext: (enabled: boolean) => void;
  setQuality: (quality: VideoQuality) => Promise<void>;
  setPreferredQuality: (quality: VideoQuality) => Promise<void>;
  setHotkey: (action: keyof PlayerHotkeysConfig, code: string) => Promise<void>;
  resetHotkeys: () => Promise<void>;
  initSettings: () => Promise<void>;
  playNextEpisode: () => Promise<void>;
  playPrevEpisode: () => Promise<void>;
  setDrawerOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  updateTime: (time: number, duration: number) => void;
}
