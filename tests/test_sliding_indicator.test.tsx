import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";

const originalAnimate = Element.prototype.animate;
const originalMatchMedia = window.matchMedia;

function stubAnimate() {
  const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
  Element.prototype.animate = animate as unknown as Element["animate"];
  return animate;
}

function stubMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function stubOffsets(name: string, left: number, width: number) {
  const element = screen.getByRole("button", { name });
  Object.defineProperty(element, "offsetLeft", { configurable: true, value: left });
  Object.defineProperty(element, "offsetWidth", { configurable: true, value: width });
}

function TabsHarness() {
  const [value, setValue] = useState("episodes");
  return (
    <Tabs value={value} onValueChange={setValue}>
      <TabsList>
        <TabsTrigger value="episodes">Эпизоды</TabsTrigger>
        <TabsTrigger value="related">Связанные</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

beforeEach(() => {
  stubMatchMedia(false);
});

afterEach(() => {
  Element.prototype.animate = originalAnimate;
  window.matchMedia = originalMatchMedia;
});

describe("SlidingIndicator", () => {
  it("places the hairline under the active trigger without animating the first time", () => {
    const animate = stubAnimate();
    render(<TabsHarness />);

    expect(animate).not.toHaveBeenCalled();
  });

  it("measures the next trigger and animates from the previous geometry", () => {
    const animate = stubAnimate();
    render(<TabsHarness />);

    stubOffsets("Связанные", 120, 96);
    fireEvent.click(screen.getByRole("button", { name: "Связанные" }));

    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0] as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ];
    expect(keyframes).toEqual([
      { transform: "translateX(0px) scaleX(0)" },
      { transform: "translateX(120px) scaleX(96)" },
    ]);
    expect(options.duration).toBe(260);
    expect(options.easing).toBe("cubic-bezier(0.23, 1, 0.32, 1)");
  });

  it("moves the indicator to the target when prefers-reduced-motion is set", () => {
    stubMatchMedia(true);
    const animate = stubAnimate();
    render(<TabsHarness />);

    stubOffsets("Связанные", 120, 96);
    fireEvent.click(screen.getByRole("button", { name: "Связанные" }));

    expect(animate).not.toHaveBeenCalled();
    const indicator = document.querySelector<HTMLElement>("[data-sliding-indicator]");
    expect(indicator?.style.transform).toBe("translateX(120px) scaleX(96)");
  });

  it("still places the indicator when Web Animations is unavailable", () => {
    Element.prototype.animate = undefined as unknown as Element["animate"];
    render(<TabsHarness />);

    stubOffsets("Связанные", 64, 72);
    fireEvent.click(screen.getByRole("button", { name: "Связанные" }));

    const indicator = document.querySelector<HTMLElement>("[data-sliding-indicator]");
    expect(indicator?.style.transform).toBe("translateX(64px) scaleX(72)");
  });

  it("is presentational and does not capture pointer events", () => {
    render(<TabsHarness />);

    const indicator = document.querySelector<HTMLElement>("[data-sliding-indicator]");
    expect(indicator?.getAttribute("aria-hidden")).toBe("true");
    expect(indicator?.className).toContain("pointer-events-none");
  });
});
