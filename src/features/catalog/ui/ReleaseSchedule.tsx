import { type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CATEGORY_NAMES, findBookmarkCategory } from "@/shared/lib/releaseUtils";
import { plural } from "@/shared/lib/utils";
import type { Release, ScheduleWeekEntry } from "@/shared/types";
import { PosterOverlay } from "@/shared/ui/poster-overlay";
import { SlidingIndicator } from "@/shared/ui/sliding-indicator";
import { useCatalogStore } from "../state/catalogStore";

interface ReleaseScheduleProps {
  onSelectRelease: (release: Release) => void;
}

interface WeekDay {
  id: number;
  short: string;
  full: string;
}

const WEEK: WeekDay[] = [
  { id: 1, short: "Пн", full: "Понедельник" },
  { id: 2, short: "Вт", full: "Вторник" },
  { id: 3, short: "Ср", full: "Среда" },
  { id: 4, short: "Чт", full: "Четверг" },
  { id: 5, short: "Пт", full: "Пятница" },
  { id: 6, short: "Сб", full: "Суббота" },
  { id: 7, short: "Вс", full: "Воскресенье" },
];

/** An airing the API did not place on a weekday: shown, never dropped, in its own tab. */
const UNDATED = 0;
const UNDATED_DAY: WeekDay = { id: UNDATED, short: "Без дня", full: "Без дня" };

/** Sunday is 0 in Date; the Schedule numbers Monday as 1 through Sunday as 7. */
function todayId(): number {
  const day = new Date().getDay();
  return day === 0 ? 7 : day;
}

/** The weekday an airing belongs to, from the API's number or its Russian name. */
function dayOf(entry: ScheduleWeekEntry): number | null {
  const publishDay = entry.release?.publish_day;
  const parsed = Number.parseInt(String(publishDay?.value ?? ""), 10);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 7) return parsed;
  return WEEK.find((day) => day.full === publishDay?.description)?.id ?? null;
}

function episodeOf(entry: ScheduleWeekEntry): number | null {
  return entry.next_release_episode_number ?? entry.published_release_episode?.ordinal ?? null;
}

function ScheduleCard({
  entry,
  onSelectRelease,
}: {
  entry: ScheduleWeekEntry;
  onSelectRelease: (release: Release) => void;
}) {
  const { bookmarks, setBookmark, removeBookmark } = useCatalogStore();
  const release = entry.release;
  if (!release) return null;

  const title = release.name?.main ?? `Аниме #${release.id}`;
  const episode = episodeOf(entry);
  const category = findBookmarkCategory(bookmarks, release.id);
  // The schedule carries a Release preview, not its Episodes: the empty list is the
  // truth here, and the details fetch fills it when the Release opens.
  const openRelease = () => onSelectRelease({ ...release, episodes: [] });

  return (
    <div className="group card-tone min-w-0">
      <PosterOverlay
        source={release}
        alt={title}
        status={category ? { label: CATEGORY_NAMES[category], tone: "accent" } : undefined}
        facts={[
          release.type?.description,
          release.episodes_total ? `${release.episodes_total} эп.` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        bookmark={{
          currentCategory: category,
          onSelect: (category) => setBookmark(release.id, category, { ...release, episodes: [] }),
          onRemove: () => removeBookmark(release.id),
        }}
        className="aspect-[2/3]"
      >
        <button
          type="button"
          aria-label={`Открыть ${title}`}
          onClick={openRelease}
          className="absolute inset-0 z-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
        />
      </PosterOverlay>
      <p className="mt-2 line-clamp-2 text-[12.5px] leading-[1.35] text-foreground">{title}</p>
      <span className="mt-[3px] block text-[11px] text-muted-foreground">
        {[episode !== null ? `серия ${episode}` : null, release.type?.description]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </div>
  );
}

/**
 * The week in the Schedule: one tab per weekday with its airing count and a gliding
 * hairline, one panel for the selected day, and an explicit message where a day or the
 * whole week has nothing. The airings come from the catalog gateway through the store.
 */
export function ReleaseSchedule({ onSelectRelease }: ReleaseScheduleProps) {
  const { scheduleWeek } = useCatalogStore();
  const listRef = useRef<HTMLDivElement>(null);
  const [chosenDay, setChosenDay] = useState<number | null>(null);
  const [indicatorTarget, setIndicatorTarget] = useState<HTMLElement | null>(null);

  const byDay = useMemo(() => {
    const grouped = new Map<number, ScheduleWeekEntry[]>([[todayId(), []]]);
    for (const entry of scheduleWeek) {
      if (!entry.release) continue;
      const day = dayOf(entry) ?? UNDATED;
      const list = grouped.get(day) ?? [];
      list.push(entry);
      grouped.set(day, list);
    }
    return grouped;
  }, [scheduleWeek]);

  const days = (byDay.get(UNDATED)?.length ?? 0) > 0 ? [...WEEK, UNDATED_DAY] : WEEK;
  const airingDays = days.filter((day) => (byDay.get(day.id) ?? []).length > 0);
  const totalAirings = airingDays.reduce((sum, day) => sum + (byDay.get(day.id) ?? []).length, 0);
  const startDay = byDay.get(todayId())?.length ? todayId() : (airingDays[0]?.id ?? todayId());
  const activeDay = chosenDay ?? startDay;
  const [leavingDay, setLeavingDay] = useState<number | null>(null);
  useEffect(() => {
    if (leavingDay === null) return;
    const timer = window.setTimeout(() => setLeavingDay(null), 180);
    return () => window.clearTimeout(timer);
  }, [leavingDay]);

  useLayoutEffect(() => {
    const tab = listRef.current?.querySelector<HTMLElement>(`[data-day="${activeDay}"]`) ?? null;
    setIndicatorTarget(tab);
  }, [activeDay]);

  const activate = (day: number, focus = false) => {
    if (day !== activeDay) {
      setLeavingDay(
        window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches ? activeDay : null,
      );
      setChosenDay(day);
    }
    if (focus) {
      listRef.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
    }
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = days.findIndex((day) => day.id === activeDay);
    if (index === -1) return;
    let next = -1;
    if (event.key === "ArrowRight") next = (index + 1) % days.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + days.length) % days.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = days.length - 1;
    if (next === -1) return;
    event.preventDefault();
    event.stopPropagation();
    activate(days[next].id, true);
  };

  return (
    <section className="mt-9">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="flex items-baseline gap-2.5 text-[15px] font-semibold tracking-tight text-foreground">
          На неделе
          {totalAirings > 0 && (
            <span className="text-[11px] font-normal text-faint">
              {totalAirings} {plural(totalAirings, ["серия", "серии", "серий"])} ·{" "}
              {airingDays.length} {plural(airingDays.length, ["день", "дня", "дней"])}
            </span>
          )}
        </h2>
      </div>

      {totalAirings === 0 ? (
        <div className="flex h-32 items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 text-xs text-muted-foreground">
          Расписание на неделю пока пусто
        </div>
      ) : (
        <>
          <div
            ref={listRef}
            role="tablist"
            aria-label="День недели"
            onKeyDown={onTabKeyDown}
            className="relative flex border-b border-border"
          >
            {days.map((day) => {
              const isActive = day.id === activeDay;
              const count = byDay.get(day.id)?.length ?? 0;
              return (
                <button
                  key={day.id}
                  type="button"
                  role="tab"
                  id={`schedule-tab-${day.id}`}
                  data-day={day.id}
                  aria-selected={isActive}
                  aria-controls={isActive ? `schedule-panel-${day.id}` : undefined}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => activate(day.id)}
                  className={`flex flex-1 items-baseline justify-center gap-1.5 px-2 py-2.5 text-xs transition-colors duration-[var(--motion-hover)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden ${
                    isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {day.id === todayId() && (
                    <span
                      aria-hidden="true"
                      className="h-1 w-1 self-center rounded-full bg-accent-soft"
                    />
                  )}
                  {day.short}
                  <span
                    className={`text-[10px] tabular-nums ${
                      isActive ? "text-accent-soft" : "text-faint"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
            <SlidingIndicator target={indicatorTarget} />
          </div>

          <div className="relative mt-4">
            {[leavingDay, activeDay].map((day) => {
              if (day === null) return null;
              const entries = byDay.get(day) ?? [];
              const leaving = day !== activeDay;
              return (
                <div
                  key={day}
                  id={`schedule-panel-${day}`}
                  role="tabpanel"
                  aria-labelledby={`schedule-tab-${day}`}
                  aria-hidden={leaving}
                  inert={leaving}
                  className={leaving ? "day-exit absolute inset-x-0 top-0" : "day-enter"}
                >
                  {entries.length ? (
                    <div className="poster-grid gap-y-5">
                      {entries.map((entry) => (
                        <ScheduleCard
                          key={`${entry.release?.id}-${episodeOf(entry)}`}
                          entry={entry}
                          onSelectRelease={onSelectRelease}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="px-0.5 py-6 text-[13px] text-muted-foreground">
                      В этот день новых серий нет
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
