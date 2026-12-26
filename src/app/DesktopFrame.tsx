import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { inTauri } from "@/shared/lib/ipc";

import { LatestRelease } from "./LatestRelease";

const RESIZE_HANDLES = {
  North: "inset-x-3 top-0 h-1 cursor-n-resize",
  South: "inset-x-3 bottom-0 h-1 cursor-s-resize",
  West: "inset-y-3 left-0 w-1 cursor-w-resize",
  East: "inset-y-3 right-0 w-1 cursor-e-resize",
  NorthWest: "top-0 left-0 size-3 cursor-nw-resize",
  NorthEast: "top-0 right-0 size-3 cursor-ne-resize",
  SouthWest: "bottom-0 left-0 size-3 cursor-sw-resize",
  SouthEast: "bottom-0 right-0 size-3 cursor-se-resize",
} as const;

export function DesktopFrame({ children }: { children: ReactNode }) {
  const [frame, setFrame] = useState({ visible: false, maximized: false });
  useEffect(() => {
    if (!inTauri()) return;
    const app = getCurrentWindow();
    let closed = false;
    let revision = 0;
    const sync = async () => {
      const current = ++revision;
      const [maximized, fullscreen] = await Promise.all([app.isMaximized(), app.isFullscreen()]);
      if (!closed && current === revision) setFrame({ visible: !fullscreen, maximized });
    };
    const update = () => void sync().catch(console.error);
    let dispose: (() => void) | undefined;
    void app
      .isDecorated()
      .then((decorated) => {
        if (!decorated && !closed) {
          void app
            .onResized(update)
            .then((unlisten) => {
              if (closed) unlisten();
              else dispose = unlisten;
            })
            .catch(console.error);
          update();
          window.addEventListener("aniplayer-fullscreen", update);
        }
      })
      .catch(console.error);
    return () => {
      closed = true;
      window.removeEventListener("aniplayer-fullscreen", update);
      dispose?.();
    };
  }, []);
  const app = frame.visible ? getCurrentWindow() : null;
  return (
    <div
      className="relative flex h-full flex-col"
      data-windowed={frame.visible && !frame.maximized}
    >
      {app && (
        <div
          className="flex h-8 shrink-0 items-center bg-background text-foreground"
          data-tauri-drag-region=""
        >
          <div
            data-tauri-drag-region=""
            className="flex h-full flex-1 items-center gap-2 pl-4 text-[12px] font-semibold tracking-tight"
          >
            <svg
              viewBox="0 0 32 32"
              aria-hidden="true"
              className="pointer-events-none size-5 text-accent"
            >
              <path
                fill="currentColor"
                fillRule="evenodd"
                d="M3 5Q3 2 6 4L13 8Q16 7 19 8L26 4Q29 2 29 5L28 18Q27 26 16 30Q5 26 4 18Z M13 12Q12 11 12 13V23Q12 24 13 23L21 18Q22 17.5 21 17Z"
              />
              <path fill="var(--accent-soft)" d="M3 5L10 9L5 12ZM29 5L22 9L27 12Z" />
            </svg>
            <span className="pointer-events-none">Aniplayer</span>
            <LatestRelease />
          </div>
          <button
            type="button"
            className="frame-button"
            aria-label="Свернуть"
            onClick={() => void app.minimize()}
          >
            <Minus />
          </button>
          <button
            type="button"
            className="frame-button"
            aria-label={frame.maximized ? "Восстановить" : "Развернуть"}
            onClick={() => void app.toggleMaximize()}
          >
            {frame.maximized ? <Copy /> : <Square />}
          </button>
          <button
            type="button"
            className="frame-button hover:bg-red-600!"
            aria-label="Закрыть приложение"
            onClick={() => void app.close()}
          >
            <X />
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1">{children}</div>
      {app &&
        !frame.maximized &&
        (Object.keys(RESIZE_HANDLES) as Array<keyof typeof RESIZE_HANDLES>).map((direction) => (
          <div
            key={direction}
            aria-hidden="true"
            data-resize={direction}
            className={`absolute z-[100000] touch-none select-none ${RESIZE_HANDLES[direction]}`}
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.preventDefault();
              void app.startResizeDragging(direction).catch(console.error);
            }}
          />
        ))}
    </div>
  );
}
