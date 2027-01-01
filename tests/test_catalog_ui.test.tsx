import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AnimeCard,
  catalogApi,
  GenresView,
  HeroCarousel,
  ReleaseSchedule,
  ReleasesGrid,
  SearchView,
  useCatalogStore,
} from "@/features/catalog";
import type {
  BookmarkCategory,
  BookmarkItem,
  Release,
  ScheduleWeekEntry,
} from "../src/shared/types";

const EMPTY_BOOKMARKS: Record<BookmarkCategory, BookmarkItem[]> = {
  WATCHING: [],
  PLANNED: [],
  POSTPONED: [],
  ABANDONED: [],
  NOT_INTERESTED: [],
  FAVORITES: [],
  WATCHED: [],
};

const WEEKDAYS = [
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
  "Воскресенье",
];

function scheduleEntry(id: number, title: string, day: number, ordinal: number): ScheduleWeekEntry {
  return {
    release: {
      id,
      name: { main: title },
      type: { value: "tv", description: "ТВ" },
      year: 2025,
      poster: { src: `/p/${id}.jpg` },
      publish_day: { value: String(day), description: WEEKDAYS[day - 1] },
    },
    full_season_is_released: false,
    published_release_episode: null,
    next_release_episode_number: ordinal,
  };
}

function release(id: number, title: string): Release {
  return {
    id,
    name: { main: title },
    type: { value: "tv", description: "ТВ" },
    year: 2025,
    poster: { src: `/p/${id}.jpg` },
    description: `Описание ${title}`,
    episodes_total: 12,
    episodes: [],
  };
}

describe("HeroCarousel", () => {
  const slides = [release(1, "Первый"), release(2, "Второй"), release(3, "Третий")];

  it("features the weekly finale once and fills the remaining slots with latest releases", () => {
    const previous = useCatalogStore.getState().scheduleWeek;
    const finale = scheduleEntry(2, "Второй", 1, 12);
    if (finale.release) finale.release.episodes_total = 12;
    useCatalogStore.setState({ scheduleWeek: [scheduleEntry(4, "Другой", 1, 3), finale] });
    try {
      render(<HeroCarousel releases={slides} onSelectRelease={() => {}} />);
      expect(screen.getByRole("heading", { name: "Второй" })).toBeDefined();
      expect(screen.getByText("Понедельник")).toBeDefined();
      expect(screen.getAllByRole("button", { name: /^Слайд / })).toHaveLength(3);
    } finally {
      useCatalogStore.setState({ scheduleWeek: previous });
    }
  });

  it("does not flash the portrait poster before landscape artwork arrives", () => {
    const { container, rerender } = render(
      <HeroCarousel releases={[slides[0]]} onSelectRelease={() => {}} />,
    );
    expect(container.querySelector("img")).toBeNull();
    const featured = { ...slides[0], background_covers: [{ preview: "/wide.jpg" }] };
    rerender(<HeroCarousel releases={[featured]} onSelectRelease={() => {}} />);
    expect(container.querySelector("img")?.src).toMatch(/wide\.jpg$/);
  });

  it("shows the poster when the details request returns no artwork", async () => {
    const previous = useCatalogStore.getState().fetchReleaseDetails;
    useCatalogStore.setState({ fetchReleaseDetails: vi.fn().mockResolvedValue(null) });
    try {
      const { container } = render(
        <HeroCarousel releases={[slides[0]]} onSelectRelease={() => {}} />,
      );
      expect(container.querySelector("img")).toBeNull();
      expect((await screen.findByAltText("")).getAttribute("src")).toMatch(/p\/1\.jpg$/);
    } finally {
      useCatalogStore.setState({ fetchReleaseDetails: previous });
    }
  });

  it("prefers landscape artwork and separates playback from release details", () => {
    const featured = { ...slides[0], background_covers: [{ preview: "/wide.jpg" }] };
    const play = vi.fn();
    const select = vi.fn();
    const { container } = render(
      <HeroCarousel releases={[featured]} onPlay={play} onSelectRelease={select} />,
    );
    expect(container.querySelector("img")?.src).toMatch(/wide\.jpg$/);
    fireEvent.click(screen.getByRole("button", { name: "Смотреть" }));
    expect(play).toHaveBeenCalledWith(featured);
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Подробнее" }));
    expect(select).toHaveBeenCalledWith(featured);
  });

  it("shows one slide at a time and moves with the arrows", () => {
    render(<HeroCarousel releases={slides} onSelectRelease={() => {}} />);

    expect(screen.getByRole("heading", { name: "Первый" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Второй" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Следующий слайд" }));
    expect(screen.getByRole("heading", { name: "Второй" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Первый" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Предыдущий слайд" }));
    expect(screen.getByRole("heading", { name: "Первый" })).toBeDefined();
  });

  it("moves with the keyboard and wraps around", () => {
    render(<HeroCarousel releases={slides} onSelectRelease={() => {}} />);
    const hero = screen.getByRole("region", { name: "Последние релизы" });

    fireEvent.keyDown(hero, { key: "ArrowLeft" });
    expect(screen.getByRole("heading", { name: "Третий" })).toBeDefined();

    fireEvent.keyDown(hero, { key: "ArrowRight" });
    expect(screen.getByRole("heading", { name: "Первый" })).toBeDefined();
  });

  it("jumps through the dots", () => {
    render(<HeroCarousel releases={slides} onSelectRelease={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Слайд 3: Третий" }));

    expect(screen.getByRole("heading", { name: "Третий" })).toBeDefined();
  });

  it("keeps a single slide without arrows or dots", () => {
    render(<HeroCarousel releases={[slides[0]]} onSelectRelease={() => {}} />);

    expect(screen.getByRole("heading", { name: "Первый" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Следующий слайд" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Слайд 1/ })).toBeNull();
  });

  it("shows an empty state when the catalog has no releases", () => {
    render(<HeroCarousel releases={[]} onSelectRelease={() => {}} />);

    expect(screen.getByText(/Последние релизы появятся здесь/)).toBeDefined();
  });

  it("opens the active Release", () => {
    const onSelectRelease = vi.fn();
    render(<HeroCarousel releases={slides} onSelectRelease={onSelectRelease} />);

    fireEvent.click(screen.getByRole("button", { name: "Смотреть" }));

    expect(onSelectRelease).toHaveBeenCalledWith(slides[0]);
  });
});

describe("AnimeCard", () => {
  it("renders correctly with API fields without fallback artifacts", () => {
    const mockRelease: Release = {
      id: 10239,
      name: {
        main: "Адский режим",
        english: "Hell Mode",
        alternative: "ヘルモード",
      },
      type: {
        value: "tv",
        description: "ТВ",
      },
      year: 2025,
      season: {
        value: "winter",
        description: "Зима",
      },
      poster: {
        src: "/poster.jpg",
        preview: "/preview.jpg",
        thumbnail: "/thumb.jpg",
      },
      description: "Тестовое описание",
      episodes_total: 12,
      average_duration_of_episode: 24,
      genres: [{ id: 1, name: "Приключения" }],
      episodes: [],
    };

    render(<AnimeCard release={mockRelease} onClick={() => {}} />);
    expect(screen.getByText("Адский режим")).toBeDefined();
    expect(screen.getByText("ТВ · 2025")).toBeDefined();
    expect(screen.getByText("ТВ · 12 эп.")).toBeDefined();
  });

  it("opens the Release from the card", () => {
    const onClick = vi.fn();
    render(<AnimeCard release={release(5, "Пятый")} onClick={onClick} />);

    fireEvent.click(screen.getByRole("button", { name: "Открыть Пятый" }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps the quick Bookmark from opening the Release", () => {
    const onClick = vi.fn();
    useCatalogStore.setState({ bookmarks: EMPTY_BOOKMARKS });
    render(<AnimeCard release={release(5, "Пятый")} onClick={onClick} />);

    fireEvent.click(screen.getByRole("button", { name: "Добавить в закладки" }));

    expect(onClick).not.toHaveBeenCalled();
  });

  it("states the Bookmark category as a plate on the poster", () => {
    useCatalogStore.setState({
      bookmarks: {
        ...EMPTY_BOOKMARKS,
        WATCHING: [{ release_id: 5, category: "WATCHING", release_data_json: "{}" }],
      },
    });
    render(<AnimeCard release={release(5, "Пятый")} onClick={() => {}} />);

    expect(screen.getByText("Смотрю")).toBeDefined();
  });
});

describe("ReleasesGrid", () => {
  beforeEach(() => {
    useCatalogStore.setState({
      latestReleases: [release(1, "Первый")],
      searchQuery: "второй",
      searchResults: [release(2, "Второй")],
      bookmarks: EMPTY_BOOKMARKS,
    });
  });

  it("keeps the catalog grid when a search query is set", () => {
    render(<ReleasesGrid onSelectRelease={() => {}} />);

    expect(screen.getByText("Первый")).toBeDefined();
    expect(screen.queryByText("Второй")).toBeNull();
  });

  it("shows an empty state without releases", () => {
    useCatalogStore.setState({ latestReleases: [] });
    render(<ReleasesGrid onSelectRelease={() => {}} />);

    expect(screen.getByText(/Релизы появятся/)).toBeDefined();
  });
});

describe("ReleaseSchedule", () => {
  beforeEach(() => {
    useCatalogStore.setState({
      scheduleWeek: [
        scheduleEntry(1, "Понедельничный", 1, 2),
        scheduleEntry(2, "Вторничный", 2, 3),
      ],
      bookmarks: EMPTY_BOOKMARKS,
    });
  });

  it("counts the airings of each weekday in its tab", () => {
    render(<ReleaseSchedule onSelectRelease={() => {}} />);

    expect(screen.getByText(/2 серии · 2 дня/)).toBeDefined();
    expect(screen.getByRole("tab", { name: /Пн/ }).textContent).toContain("1");
    expect(screen.getByRole("tab", { name: /Вт/ }).textContent).toContain("1");
    expect(screen.getByRole("tab", { name: /Ср/ }).textContent).toContain("0");
  });

  it("shows the airings of the selected day and a message for an empty one", () => {
    render(<ReleaseSchedule onSelectRelease={() => {}} />);

    fireEvent.click(screen.getByRole("tab", { name: /Вт/ }));
    expect(screen.getByText("Вторничный")).toBeDefined();
    expect(screen.getByText("серия 3 · ТВ")).toBeDefined();

    fireEvent.click(screen.getByRole("tab", { name: /Ср/ }));
    expect(screen.getByText("В этот день новых серий нет")).toBeDefined();
    expect(screen.queryByText("Вторничный")).toBeNull();
  });

  it("opens the Release of an airing", () => {
    const onSelectRelease = vi.fn();
    render(<ReleaseSchedule onSelectRelease={onSelectRelease} />);

    fireEvent.click(screen.getByRole("tab", { name: /Пн/ }));
    fireEvent.click(screen.getByRole("button", { name: /Открыть Понедельничный/ }));

    expect(onSelectRelease).toHaveBeenCalledWith(expect.objectContaining({ id: 1, episodes: [] }));
  });

  it("says so when the week has no airings", () => {
    useCatalogStore.setState({ scheduleWeek: [] });
    render(<ReleaseSchedule onSelectRelease={() => {}} />);

    expect(screen.getByText(/Расписание на неделю пока пусто/)).toBeDefined();
    expect(screen.queryByRole("tab")).toBeNull();
  });
});

describe("GenresView", () => {
  it("shows every genre with its Release count and opens one", () => {
    const onSelectGenre = vi.fn();
    useCatalogStore.setState({
      genres: [
        { id: 1, name: "Экшн", total_releases: 12 },
        { id: 2, name: "Драма", total_releases: 3 },
      ],
    });
    render(<GenresView onSelectGenre={onSelectGenre} />);

    expect(screen.getByRole("heading", { name: "Жанры" })).toBeDefined();
    expect(screen.getByText("12 релизов")).toBeDefined();
    expect(screen.getByText(/3 релиза/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Жанр Экшн" }));
    expect(onSelectGenre).toHaveBeenCalledWith({ id: 1, name: "Экшн", total_releases: 12 });
  });

  it("distinguishes an in-flight genre request from an empty response", () => {
    useCatalogStore.setState({ genres: [], genreStatus: "loading" });
    const view = render(<GenresView onSelectGenre={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("Загружаем жанры…");
    useCatalogStore.setState({ genreStatus: "ready" });
    view.rerender(<GenresView onSelectGenre={() => {}} />);
    expect(screen.getByRole("button", { name: /Список жанров пуст/ })).toBeDefined();
  });
});

describe("SearchView", () => {
  it("renders the search results as Release cards", () => {
    useCatalogStore.setState({
      searchQuery: "второй",
      searchResults: [release(2, "Второй")],
      searchResultsQuery: "второй",
      isSearching: false,
      bookmarks: EMPTY_BOOKMARKS,
    });
    const onSelectRelease = vi.fn();
    render(<SearchView onSelectRelease={onSelectRelease} />);

    expect(screen.getByText("1 релиз по запросу «второй»")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Открыть Второй" }));
    expect(onSelectRelease).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  });

  it("never renders the catalog grid", () => {
    useCatalogStore.setState({
      latestReleases: [release(1, "Первый")],
      searchQuery: "",
      searchResults: [],
      searchResultsQuery: "",
      isSearching: false,
    });
    render(<SearchView onSelectRelease={() => {}} />);

    expect(screen.queryByText("Первый")).toBeNull();
    expect(screen.getByText("Начните вводить запрос")).toBeDefined();
  });

  it("captions the query the visible results belong to", () => {
    useCatalogStore.setState({
      searchQuery: "новый",
      searchResults: [release(2, "Второй")],
      searchResultsQuery: "старый",
      isSearching: false,
    });
    render(<SearchView onSelectRelease={() => {}} />);

    expect(screen.getByText("1 релиз по запросу «старый»")).toBeDefined();
  });

  it("distinguishes an empty query from no matches", () => {
    useCatalogStore.setState({
      searchQuery: "ничего",
      searchResults: [],
      searchResultsQuery: "ничего",
      isSearching: false,
    });
    render(<SearchView onSelectRelease={() => {}} />);

    expect(screen.getByText("Ничего не нашлось")).toBeDefined();
  });
});

describe("catalogStore search", () => {
  afterEach(() => vi.restoreAllMocks());

  it("applies only the newest search answer", async () => {
    let resolveSlow: (results: Release[]) => void = () => {};
    const slow = new Promise<Release[]>((resolve) => {
      resolveSlow = resolve;
    });
    vi.spyOn(catalogApi, "searchReleases")
      .mockImplementationOnce(() => slow)
      .mockResolvedValueOnce([release(3, "Новый")]);

    const first = useCatalogStore.getState().performSearch("старый");
    await useCatalogStore.getState().performSearch("новый");
    resolveSlow([release(2, "Старый")]);
    await first;

    expect(useCatalogStore.getState().searchResults.map((item) => item.id)).toEqual([3]);
    expect(useCatalogStore.getState().searchResultsQuery).toBe("новый");
  });
});
