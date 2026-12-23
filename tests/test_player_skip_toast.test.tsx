import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlayerSkipToasts } from "@/features/player/ui/PlayerSkipToasts";
import { SkipToast } from "@/features/player/ui/SkipToast";
import { formatTime } from "@/shared/lib/utils";

describe("skip prompt", () => {
  it("names the zone and the timecode it skips to", () => {
    render(<SkipToast type="opening" skipTo={90} onSkip={() => {}} />);

    expect(screen.getByText(`Пропустить опенинг ${formatTime(90)}`)).toBeDefined();
  });

  it("shows the ending timecode for the ending zone", () => {
    render(<SkipToast type="ending" skipTo={1390} onSkip={() => {}} />);

    expect(screen.getByText(`Пропустить эндинг ${formatTime(1390)}`)).toBeDefined();
  });

  it("carries the Episode's stop timecode from the chrome into the prompt", () => {
    const onSeek = vi.fn();
    render(
      <PlayerSkipToasts
        autoSkipOpEd={false}
        isInsideOpening={true}
        isInsideEnding={false}
        openingStop={90}
        endingStop={1390}
        isAutoplayCountdown={false}
        timeLeft={0}
        onSeek={onSeek}
        onNext={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Пропустить опенинг/ }));
    expect(onSeek).toHaveBeenCalledWith(90);
  });
});
