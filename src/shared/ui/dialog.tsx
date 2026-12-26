import { X } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils";

const DialogTitleIdContext = React.createContext<string | undefined>(undefined);

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  isOpen,
  onClose,
  children,
  className,
}: {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const restoreFocus = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    restoreFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();

    // Keep Tab inside the panel; a portaled menu manages its own focus.
    function trapTab(e: KeyboardEvent) {
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        e.preventDefault();
        panelRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (current === first || current === panelRef.current)) {
        e.preventDefault();
        last.focus();
      }
    }

    window.addEventListener("keydown", trapTab);
    return () => {
      window.removeEventListener("keydown", trapTab);
      restoreFocus.current?.focus();
    };
  }, [isOpen]);

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Закрыть"
        tabIndex={-1}
        className="fixed inset-0 cursor-default bg-black/60"
        onClick={onClose}
      />
      <DialogTitleIdContext.Provider value={titleId}>
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={cn(
            "dialog-enter glass bg-background/95 relative z-50 w-full max-w-lg rounded-2xl p-6 text-foreground focus:outline-hidden",
            className,
          )}
        >
          <button
            type="button"
            aria-label="Закрыть окно"
            onClick={onClose}
            className="absolute right-4 top-4 cursor-pointer rounded-lg p-1 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
          {children}
        </div>
      </DialogTitleIdContext.Provider>
    </div>
  );
}

export function DialogHeader({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-col space-y-1.5 text-left", className)}>{children}</div>
  );
}

export function DialogTitle({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const titleId = React.useContext(DialogTitleIdContext);

  return (
    <h3
      id={titleId}
      className={cn("text-lg font-bold leading-none tracking-tight text-foreground", className)}
    >
      {children}
    </h3>
  );
}
