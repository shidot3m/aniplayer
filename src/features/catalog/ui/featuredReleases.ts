import type { Release, ScheduleWeekEntry } from "@/shared/types";

type FeaturedRelease = Release & { day?: string; episode?: number | null };
const SLIDE_LIMIT = 6;

/** Highlight one airing per weekday, favoring season finales. Fill gaps from the catalog. */
export function featuredReleases(latest: Release[], week: ScheduleWeekEntry[]): FeaturedRelease[] {
  const days = new Map<number, FeaturedRelease>();
  for (const entry of week) {
    const { release, next_release_episode_number: episode } = entry;
    const day = Number(release?.publish_day?.value);
    if (!release || !episode || !Number.isInteger(day) || day < 1 || day > 7) continue;
    const current = days.get(day);
    if (
      current &&
      (current.episode === current.episodes_total || episode !== release.episodes_total)
    )
      continue;
    days.set(day, {
      ...release,
      episodes: [],
      day: release.publish_day?.description ?? undefined,
      episode,
    });
  }
  const picked = new Map<number, FeaturedRelease>();
  for (const [, release] of [...days].sort(([a], [b]) => a - b)) {
    if (picked.size === SLIDE_LIMIT) break;
    picked.set(release.id, release);
  }
  for (const release of latest) {
    if (picked.size === SLIDE_LIMIT) break;
    if (!picked.has(release.id)) picked.set(release.id, release);
  }
  return [...picked.values()];
}
