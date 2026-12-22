import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export interface ToastProps {
  title: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  /** A control beside the text: an undo button, a countdown, a cancel action. */
  action?: ReactNode;
  onClose?: () => void;
  className?: string;
}

/** One glass toast; the feature that shows it owns when it appears. */
export function Toast({ title, description, icon: Icon, action, onClose, className }: ToastProps) {
  return (
    <div
      role="status"
      className={cn(
        "toast-enter glass pointer-events-auto flex w-full items-start gap-3 rounded-xl px-4 py-3 text-foreground",
        className,
      )}
    >
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent-soft" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
      {onClose && (
        <button
          type="button"
          aria-label="Закрыть уведомление"
          onClick={onClose}
          className="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** The fixed corner stack Toasts render into. */
export function ToastViewport({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "pointer-events-none fixed right-6 bottom-6 z-50 flex w-full max-w-sm flex-col gap-2",
        className,
      )}
    >
      {children}
    </div>
  );
}
