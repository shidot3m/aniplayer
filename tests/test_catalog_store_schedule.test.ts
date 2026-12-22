import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScheduleWeekEntry } from "@/shared/types";

const { scheduleWeek } = vi.hoisted(() => ({ scheduleWeek: vi.fn() }));

vi.mock("@/features/catalog/api/catalogApi", () => ({ catalogApi: { scheduleWeek } }));

import { useCatalogStore } from "@/features/catalog";

const ENTRY: ScheduleWeekEntry = {
  release: {
    id: 1,
    name: { main: "Понедельничный" },
    publish_day: { value: "1", description: "Понедельник" },
  },
  full_season_is_released: false,
  published_release_episode: null,
  next_release_episode_number: 4,
};

describe("catalog store schedule", () => {
  beforeEach(() => {
    scheduleWeek.mockReset();
    useCatalogStore.setState({ scheduleWeek: [] });
  });

  it("loads the week of airings through the gateway", async () => {
    scheduleWeek.mockResolvedValue([ENTRY]);

    await useCatalogStore.getState().loadScheduleWeek();

    expect(useCatalogStore.getState().scheduleWeek).toEqual([ENTRY]);
  });

  it("keeps the last week when the gateway fails", async () => {
    useCatalogStore.setState({ scheduleWeek: [ENTRY] });
    scheduleWeek.mockRejectedValue(new Error("schedule is down"));

    await useCatalogStore.getState().loadScheduleWeek();

    expect(useCatalogStore.getState().scheduleWeek).toEqual([ENTRY]);
  });
});
