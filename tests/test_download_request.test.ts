import { describe, expect, it } from "vitest";
import {
  downloadFailureNotice,
  downloadRequestOf,
  NO_DOWNLOAD_STREAM_MESSAGE,
} from "@/shared/lib/downloadRequest";
import type { EpisodeItem } from "@/shared/types";

function episode(overrides: Partial<EpisodeItem> = {}): EpisodeItem {
  return { id: "ep-100", ordinal: 3, ...overrides };
}

describe("Download request", () => {
  it("keeps the preferred Quality when the Episode has it", () => {
    const ep = episode({
      hls_1080: "https://cdn/1080/index.m3u8",
      hls_720: "https://cdn/720/index.m3u8",
    });

    expect(downloadRequestOf({ id: 42 }, ep, "1080p")).toEqual({
      releaseId: 42,
      episode: {
        episodeId: "ep-100",
        ordinal: 3,
        m3u8Url: "https://cdn/1080/index.m3u8",
        quality: "1080p",
        opStart: null,
        opStop: null,
        edStart: null,
        edStop: null,
      },
    });
  });

  it("falls back to the best available Quality, as playback does", () => {
    const ep = episode({ hls_720: "https://cdn/720/index.m3u8" });

    const request = downloadRequestOf({ id: 42 }, ep, "1080p");

    expect(request?.episode.quality).toBe("720p");
    expect(request?.episode.m3u8Url).toBe("https://cdn/720/index.m3u8");
  });

  it("carries the Skip timecodes of the Episode", () => {
    const ep = episode({
      hls_1080: "https://cdn/1080/index.m3u8",
      opening: { start: 23, stop: 113 },
      ending: { start: 800 },
    });

    expect(downloadRequestOf({ id: 42 }, ep, "1080p")?.episode).toMatchObject({
      opStart: 23,
      opStop: 113,
      edStart: 800,
      edStop: null,
    });
  });

  it("has no request for an Episode without a stream", () => {
    expect(downloadRequestOf({ id: 42 }, episode(), "1080p")).toBeNull();
  });

  it("names the one failure shape for a Download that cannot start", () => {
    expect(
      downloadFailureNotice(
        { episodeId: "ep-100", releaseId: 42, episodeOrdinal: 3 },
        NO_DOWNLOAD_STREAM_MESSAGE,
      ),
    ).toEqual({
      episodeId: "ep-100",
      releaseId: 42,
      episodeOrdinal: 3,
      message: "Поток для скачивания не найден",
    });
  });
});
