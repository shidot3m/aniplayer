import { fireEvent, render, screen } from "@testing-library/react";
import { CheckCircle2, Trash2 } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { MediaRow } from "@/shared/ui/media-row";

describe("MediaRow", () => {
  it("lays out the media, title, badges, metadata, actions and extra content", () => {
    render(
      <MediaRow
        media={<img alt="Постер эпизода" src="ep.jpg" />}
        title="Эпизод 3"
        badges={[
          { label: "Просмотрен", tone: "success", icon: CheckCircle2 },
          { label: "1080p", tone: "neutral" },
          { label: "Не завершено", tone: "warning" },
        ]}
        meta={<span>Размер: 1 МБ</span>}
        actions={
          <button type="button" aria-label="Удалить эпизод">
            <Trash2 />
          </button>
        }
      >
        <div>Прогресс 50%</div>
      </MediaRow>,
    );

    expect(screen.getByRole("img", { name: "Постер эпизода" })).toBeDefined();
    expect(screen.getByText("Эпизод 3")).toBeDefined();
    expect(screen.getByText("Просмотрен")).toBeDefined();
    expect(screen.getByText("1080p")).toBeDefined();
    expect(screen.getByText("Не завершено")).toBeDefined();
    expect(screen.getByText("Размер: 1 МБ")).toBeDefined();
    expect(screen.getByText("Прогресс 50%")).toBeDefined();
    expect(screen.getByRole("button", { name: "Удалить эпизод" })).toBeDefined();
  });

  it("makes the whole row one labeled button when onClick is set", () => {
    const onClick = vi.fn();
    render(<MediaRow title="Эпизод 3" onClick={onClick} ariaLabel="Открыть эпизод 3" isCurrent />);

    const row = screen.getByRole("button", { name: "Открыть эпизод 3" });
    expect(row.getAttribute("aria-current")).toBe("true");

    fireEvent.click(row);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders the title as a heading when the surface asks for one", () => {
    render(<MediaRow title="Заголовок релиза" titleAs="h3" />);

    expect(screen.getByRole("heading", { name: "Заголовок релиза" })).toBeDefined();
  });

  it("keeps the row actions independent from the row button", () => {
    const onRow = vi.fn();
    const onDelete = vi.fn();
    render(
      <MediaRow
        title="Эпизод 3"
        onClick={onRow}
        ariaLabel="Открыть эпизод 3"
        actions={
          <button type="button" aria-label="Удалить эпизод" onClick={onDelete}>
            <Trash2 />
          </button>
        }
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Удалить эпизод" }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onRow).not.toHaveBeenCalled();
  });
});
