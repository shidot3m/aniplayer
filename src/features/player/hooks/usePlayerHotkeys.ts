import { useEffect, useRef } from "react";
import type { PlayerHotkeysConfig } from "@/shared/types";
import { playback } from "../renderer/playbackSession";
import { usePlayerStore } from "../state/playerStore";
import { ANIME4K_PRESETS } from "../state/playerStoreDefaults";
import { usePlayerUiStore } from "../state/playerUiStore";

export interface UsePlayerHotkeysProps {
  onUserActivity: () => void;
  togglePlay: () => void;
  seekRelative: (offset: number) => void;
  seekTo: (pos: number) => void;
  setVolume: (vol: number) => void;
  volume: number;
  toggleMute: () => void;
  toggleFullscreen: () => void;
  exitFullscreen?: () => void | Promise<void>;
  isFullscreen?: boolean;
  onBack?: () => void;
  isInsideOpening: boolean;
  isInsideEnding: boolean;
  openingStop?: number | null;
  endingStop?: number | null;
  onNext: () => void;
  onPrev: () => void;
  setAnime4kPreset: (preset: string) => void;
  setAnime4kEnabled: (enabled: boolean) => void;
}

/** Shift+1..4 select the presets in the order Settings shows them, so the two cannot drift. */
const PRESET_HOTKEYS: Record<string, string> = Object.fromEntries(
  ANIME4K_PRESETS.map((preset, index) => [`Digit${index + 1}`, preset.id]),
);

/**
 * Only typing suppresses the player hotkeys. Range inputs (seek bar, volume slider) stay
 * focusable controls whose arrow keys belong to the player, and the handlers call
 * `preventDefault` so the native step cannot move them as well.
 */
const TEXT_ENTRY_INPUT_TYPES = new Set([
  "email",
  "number",
  "password",
  "search",
  "tel",
  "text",
  "url",
]);

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) return TEXT_ENTRY_INPUT_TYPES.has(target.type);
  return false;
}

function handlePlayerKey(e: KeyboardEvent, p: UsePlayerHotkeysProps, hk: PlayerHotkeysConfig) {
  if (isTextEntry(e.target)) return;

  p.onUserActivity();

  if (e.shiftKey && PRESET_HOTKEYS[e.code]) {
    e.preventDefault();
    p.setAnime4kPreset(PRESET_HOTKEYS[e.code]);
    return;
  }

  if (e.shiftKey && e.code === "Digit0") {
    e.preventDefault();
    p.setAnime4kEnabled(false);
    return;
  }

  const code = e.code;

  if (code === hk.togglePlay || (hk.togglePlay === "Space" && code === "KeyK")) {
    e.preventDefault();
    p.togglePlay();
  } else if (code === hk.seekBack) {
    e.preventDefault();
    p.seekRelative(e.shiftKey ? -30 : -5);
  } else if (code === hk.seekForward) {
    e.preventDefault();
    p.seekRelative(e.shiftKey ? 30 : 5);
  } else if (code === hk.volumeUp) {
    e.preventDefault();
    p.setVolume(Math.min(100, p.volume + 5));
  } else if (code === hk.volumeDown) {
    e.preventDefault();
    p.setVolume(Math.max(0, p.volume - 5));
  } else if (code === hk.toggleMute) {
    e.preventDefault();
    p.toggleMute();
  } else if (code === hk.toggleFullscreen || (hk.toggleFullscreen === "KeyF" && code === "F11")) {
    e.preventDefault();
    p.toggleFullscreen();
  } else if (code === "Escape") {
    e.preventDefault();
    // A chrome surface is the innermost thing Escape can close: it never reaches
    // fullscreen or the player itself while the settings panel or the drawer is open.
    const chrome = usePlayerUiStore.getState();
    if (chrome.isDrawerOpen || chrome.isSettingsOpen) {
      chrome.closeChrome();
    } else if (p.isFullscreen) {
      p.exitFullscreen?.();
    } else if (p.onBack) {
      p.onBack();
    }
  } else if (code === hk.skipOpEd) {
    e.preventDefault();
    if (p.isInsideOpening && p.openingStop != null) {
      p.seekTo(p.openingStop + 0.5);
    } else if (p.isInsideEnding && p.endingStop != null) {
      p.seekTo(p.endingStop + 0.5);
    }
  } else if (code === hk.nextEpisode) {
    e.preventDefault();
    p.onNext();
  } else if (code === hk.prevEpisode) {
    e.preventDefault();
    p.onPrev();
  }
}

export function usePlayerHotkeys(p: UsePlayerHotkeysProps) {
  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  }, [p]);
  const hotkeys = usePlayerStore((s) => s.hotkeys);

  useEffect(() => {
    let timer: number | undefined;
    let boosted = false;
    const reset = () => {
      window.clearTimeout(timer);
      timer = undefined;
      if (boosted) playback.setSpeed(usePlayerStore.getState().speed);
      boosted = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || hotkeys.togglePlay !== "Space" || isTextEntry(e.target)) {
        handlePlayerKey(e, latest.current, hotkeys);
        return;
      }
      e.preventDefault();
      if (e.repeat || timer !== undefined) return;
      latest.current.onUserActivity();
      timer = window.setTimeout(() => {
        boosted = true;
        playback.setSpeed(2);
      }, 300);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || timer === undefined) return;
      const tap = !boosted;
      reset();
      if (tap) latest.current.togglePlay();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", reset);
    return () => {
      reset();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", reset);
    };
  }, [hotkeys]);
}
