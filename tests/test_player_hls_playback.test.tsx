import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "@/features/player/state/playerStore";
import { pause, play, seekTo, setSpeed, setVolume } from "@/features/player/state/playerTransport";
import { PlayerOverlay } from "@/features/player/ui/PlayerOverlay";
import type { EpisodeItem, Release } from "@/shared/types";
import {
  activeSession,
  FakeHls,
  installMediaElementStub,
  resetHlsStub,
  setMediaDuration,
} from "./helpers/playbackStubs";
import { closePlayerShell } from "./helpers/playerShell";

const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauri.invoke(...(args as [])),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

const EPISODE_1080 = "https://cache.test/videos/10303/5/1080/x.m3u8";
const EPISODE_720 = "https://cache.test/videos/10303/5/720/y.m3u8";
const NEXT_EPISODE_1080 = "https://cache.test/videos/10303/6/1080/z.m3u8";
const OFFLINE_PLAYLIST = "C:\\aniplayer\\downloads\\10303\\5\\index.m3u8";
// The shape `playback::asset_url` returns: one segment per directory, so hls.js resolves the
// Episode's bare segment names beside the playlist instead of at the origin's root.
const OFFLINE_ASSET_URL = "http://asset.localhost/C%3A/aniplayer/downloads/10303/5/index.m3u8";

const first: EpisodeItem = {
  id: "ep-1",
  ordinal: 5,
  name: "Серия 5",
  duration: 1440,
  hls_1080: EPISODE_1080,
  hls_720: EPISODE_720,
};

const next: EpisodeItem = {
  id: "ep-2",
  ordinal: 6,
  name: "Серия 6",
  duration: 1440,
  hls_1080: NEXT_EPISODE_1080,
};

const release: Release = {
  id: 10303,
  name: { main: "Одно окно" },
  type: { value: "tv", description: "ТВ" },
  year: 2026,
  episodes_total: 2,
  poster: { src: "/poster.jpg" },
  episodes: [first, next],
};

/** Answers like the backend does: a stream URL passes through, a path becomes an asset URL. */
function resolveSources(local: Record<string, string> = {}): void {
  tauri.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
    if (command !== "player_resolve_source") return null;
    const source = String(args?.source ?? "");
    return local[source] ?? source;
  });
}

/** The shell's own order of operations: the overlay mounts, the store opens the session. */
function Harness({ episode, startPos = 0 }: { episode: EpisodeItem; startPos?: number }) {
  useEffect(() => {
    void usePlayerStore.getState().openPlayer(release, episode, startPos);
  }, [episode, startPos]);
  return (
    <PlayerOverlay release={release} episode={episode} onBack={() => {}} onGoToRelease={() => {}} />
  );
}

async function openPlayer(episode: EpisodeItem = first, startPos = 0) {
  const view = render(<Harness episode={episode} startPos={startPos} />);
  await act(async () => {});
  return {
    ...view,
    video: () => view.container.querySelector("video") as HTMLVideoElement,
  };
}

async function whenReady(video: HTMLVideoElement): Promise<void> {
  await act(async () => {
    video.dispatchEvent(new Event("loadedmetadata"));
  });
}

describe("WebView playback", () => {
  beforeEach(() => {
    resetHlsStub();
    installMediaElementStub();
    setMediaDuration(1440);
    localStorage.clear();
    tauri.invoke.mockReset();
    resolveSources();
    (window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {};
    closePlayerShell();
  });

  it("plays a stream in the application window, with no second surface to stack", async () => {
    const { video } = await openPlayer();
    const session = activeSession();

    expect(video()).not.toBeNull();
    expect(session?.media).toBe(video());
    expect(session?.loadedSource).toBe(EPISODE_1080);
    expect(FakeHls.instances).toHaveLength(1);
  });

  it("loads full Release details through the catalog gateway when the Episode has no HLS source", async () => {
    const bare: EpisodeItem = { id: "ep-bare", ordinal: 7, name: "Серия 7", duration: 1440 };
    const detailed: EpisodeItem = { ...bare, hls_1080: EPISODE_1080 };
    tauri.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === "api_get_release") return { ...release, episodes: [detailed] };
      if (command === "player_resolve_source") return String(args?.source ?? "");
      return null;
    });

    await openPlayer(bare);

    expect(tauri.invoke).toHaveBeenCalledWith("api_get_release", {
      idOrAlias: String(release.id),
    });
    expect(usePlayerStore.getState().currentEpisode?.hls_1080).toBe(EPISODE_1080);
  });

  it("plays a downloaded Offline playlist from disk over the asset protocol", async () => {
    const offline: EpisodeItem = {
      ...first,
      hls_1080: OFFLINE_PLAYLIST,
      hls_720: undefined,
      hls_480: undefined,
    };
    resolveSources({ [OFFLINE_PLAYLIST]: OFFLINE_ASSET_URL });

    await openPlayer(offline);

    expect(tauri.invoke).toHaveBeenCalledWith("player_resolve_source", {
      source: OFFLINE_PLAYLIST,
    });
    expect(activeSession()?.loadedSource).toBe(OFFLINE_ASSET_URL);
  });

  it("resumes an Episode at its Watch progress when the media can be measured", async () => {
    const { video } = await openPlayer(first, 300);

    await whenReady(video());

    expect(video().currentTime).toBe(300);
    expect(video().play).toHaveBeenCalledOnce();
    expect(usePlayerStore.getState().isPlaying).toBe(true);
  });

  it("switches Quality under the live session, keeping the position and the frame", async () => {
    resolveSources();
    const { video } = await openPlayer();
    const session = activeSession() as FakeHls;
    const before = video();

    await act(async () => {
      before.currentTime = 640;
      before.dispatchEvent(new Event("timeupdate"));
    });
    await act(async () => {
      await usePlayerStore.getState().setQuality("720p");
    });
    await whenReady(before);

    expect(activeSession()).toBe(session);
    expect(FakeHls.instances).toHaveLength(1);
    expect(session.loadedSource).toBe(EPISODE_720);
    expect(before.currentTime).toBe(640);
    expect(usePlayerStore.getState().playbackError).toBeNull();
  });

  it("takes volume, speed and seek from the React controls onto the media element", async () => {
    const { video } = await openPlayer();
    const element = video();
    await whenReady(element);

    await act(async () => {
      await setVolume(40);
      await setSpeed(1.5);
      await seekTo(90);
      await pause();
    });

    expect(element.volume).toBeCloseTo(0.4);
    expect(element.playbackRate).toBeCloseTo(1.5);
    expect(element.currentTime).toBe(90);
    expect(element.paused).toBe(true);
    expect(usePlayerStore.getState().isPlaying).toBe(false);

    await act(async () => {
      await play();
    });
    expect(element.paused).toBe(false);
  });

  it("boosts only while Space is held and restores the selected rate", async () => {
    const { video } = await openPlayer();
    const element = video();
    await whenReady(element);
    const rate = element.playbackRate;
    const paused = element.paused;
    vi.useFakeTimers();
    try {
      fireEvent.keyDown(window, { code: "Space" });
      vi.advanceTimersByTime(310);
      expect(element.playbackRate).toBe(2);
      fireEvent.keyUp(window, { code: "Space" });
      expect(element.playbackRate).toBe(rate);
      expect(element.paused).toBe(paused);
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves play/pause through the one transport, from the button and from the hotkey", async () => {
    const { video } = await openPlayer();
    const element = video();
    await whenReady(element);

    fireEvent.click(screen.getByTestId("player-play-pause-btn"));
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(element.paused).toBe(true);

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });
    expect(usePlayerStore.getState().isPlaying).toBe(true);
    expect(element.paused).toBe(false);
  });

  it("recovers a media error once before it explains the failure to the user", async () => {
    await openPlayer();
    const session = activeSession() as FakeHls;

    act(() => {
      session.emit(FakeHls.Events.ERROR, {
        type: FakeHls.ErrorTypes.MEDIA_ERROR,
        fatal: true,
      });
    });

    expect(session.recoverMediaError).toHaveBeenCalledOnce();
    expect(usePlayerStore.getState().playbackError).toBeNull();

    act(() => {
      session.emit(FakeHls.Events.ERROR, {
        type: FakeHls.ErrorTypes.MEDIA_ERROR,
        fatal: true,
      });
    });
    await act(async () => {});

    expect(screen.getByText("Этот поток не декодируется на машине")).toBeDefined();
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    expect(session.destroy).toHaveBeenCalledOnce();
  });

  it("carries the element's position and ending into the store and the next Episode", async () => {
    usePlayerStore.setState({ autoplayNext: true });
    const { video } = await openPlayer();
    const session = activeSession() as FakeHls;

    await act(async () => {
      video().currentTime = 100;
      video().dispatchEvent(new Event("timeupdate"));
    });
    expect(usePlayerStore.getState().currentTime).toBe(100);
    expect(usePlayerStore.getState().duration).toBe(1440);

    await act(async () => {
      video().dispatchEvent(new Event("ended"));
    });
    await whenReady(video());

    expect(session.loadedSource).toBe(NEXT_EPISODE_1080);
    expect(FakeHls.instances).toHaveLength(1);
    expect(usePlayerStore.getState().currentEpisode?.id).toBe("ep-2");
  });

  it("takes the position and the duration only from the session observer", async () => {
    const { video } = await openPlayer(first, 300);
    const element = video();

    expect(usePlayerStore.getState().currentTime).toBe(0);
    expect(usePlayerStore.getState().duration).toBe(0);

    await act(async () => {
      seekTo(120);
    });
    expect(usePlayerStore.getState().currentTime).toBe(0);

    await act(async () => {
      element.currentTime = 120;
      element.dispatchEvent(new Event("timeupdate"));
    });
    expect(usePlayerStore.getState().currentTime).toBe(120);
    expect(usePlayerStore.getState().duration).toBe(1440);
  });

  it("does not advance from the near-end threshold, only from ended", async () => {
    usePlayerStore.setState({ autoplayNext: true });
    const { video } = await openPlayer();
    const session = activeSession() as FakeHls;

    await act(async () => {
      video().currentTime = 1439;
      video().dispatchEvent(new Event("timeupdate"));
    });

    expect(session.loadedSource).toBe(EPISODE_1080);
    expect(usePlayerStore.getState().currentEpisode?.id).toBe("ep-1");
  });

  it("advances on ended once, even when the event repeats", async () => {
    usePlayerStore.setState({ autoplayNext: true });
    const { video } = await openPlayer();
    const session = activeSession() as FakeHls;

    await act(async () => {
      video().dispatchEvent(new Event("ended"));
      video().dispatchEvent(new Event("ended"));
    });
    await whenReady(video());

    const nextLoads = session.loadSource.mock.calls.filter(([url]) => url === NEXT_EPISODE_1080);
    expect(nextLoads).toHaveLength(1);
    expect(usePlayerStore.getState().currentEpisode?.id).toBe("ep-2");
  });

  it("keeps the active Quality when the tier cannot be resolved and shows the error", async () => {
    await openPlayer();
    const session = activeSession() as FakeHls;
    tauri.invoke.mockImplementation(async (command: string) => {
      if (command === "player_resolve_source") throw new Error("нет соединения");
      return null;
    });

    await act(async () => {
      await usePlayerStore.getState().setQuality("720p");
    });

    expect(usePlayerStore.getState().activeQuality).toBe("1080p");
    expect(usePlayerStore.getState().playbackError).toBe("нет соединения");
    expect(session.loadedSource).toBe(EPISODE_1080);
  });
});
