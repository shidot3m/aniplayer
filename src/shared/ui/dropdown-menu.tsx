import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/utils";

interface DropdownContextValue {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  /** Which item receives focus when the menu opens from the keyboard. */
  initialFocus: React.MutableRefObject<"first" | "last">;
}

const DropdownContext = React.createContext<DropdownContextValue | null>(null);

export function DropdownMenu({
  children,
  open,
  onOpenChange,
}: {
  children: React.ReactNode;
  /** Controlled open state; omit to let the menu keep its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : uncontrolledOpen;
  const setIsOpen = React.useCallback<React.Dispatch<React.SetStateAction<boolean>>>(
    (value) => {
      const next = typeof value === "function" ? value(isOpen) : value;
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, isOpen, onOpenChange],
  );
  const containerRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const initialFocus = React.useRef<"first" | "last">("first");

  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        contentRef.current &&
        !contentRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        // Closes only the menu: the capture phase keeps the event from also
        // reaching window-level handlers (a dialog's own Escape, fullscreen).
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("keydown", handleKeyDown, true);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen, setIsOpen]);

  return (
    <DropdownContext.Provider
      value={{ isOpen, setIsOpen, containerRef, contentRef, triggerRef, initialFocus }}
    >
      <div ref={containerRef} className="relative inline-block text-left">
        {children}
      </div>
    </DropdownContext.Provider>
  );
}

export function DropdownMenuTrigger({
  children,
  className,
  onKeyDown,
  "aria-haspopup": hasPopup = "menu",
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "aria-haspopup"> & {
  children: React.ReactNode;
  className?: string;
  "aria-haspopup"?: React.AriaAttributes["aria-haspopup"];
}) {
  const context = React.useContext(DropdownContext);
  if (!context) throw new Error("DropdownMenuTrigger must be used within DropdownMenu");

  return (
    <button
      type="button"
      {...props}
      ref={context.triggerRef}
      aria-haspopup={hasPopup}
      aria-expanded={context.isOpen}
      onClick={(e) => {
        e.stopPropagation();
        context.setIsOpen((prev) => !prev);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
        e.preventDefault();
        context.initialFocus.current = e.key === "ArrowUp" ? "last" : "first";
        context.setIsOpen(true);
      }}
      className={cn(
        "inline-block cursor-pointer bg-transparent border-0 p-0 text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent rounded-lg",
        className,
      )}
    >
      {children}
    </button>
  );
}

const MENU_ITEM_SELECTOR = '[role^="menuitem"]';

export function DropdownMenuContent({
  children,
  align = "right",
  className,
  role,
  ariaLabel,
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
  role?: React.AriaRole;
  ariaLabel?: string;
}) {
  const context = React.useContext(DropdownContext);
  const [coords, setCoords] = React.useState<{
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  }>({});

  const isOpen = context?.isOpen ?? false;
  const containerRef = context?.containerRef;
  const contentRef = context?.contentRef;
  const initialFocus = context?.initialFocus;
  const setIsOpen = context?.setIsOpen;

  React.useLayoutEffect(() => {
    if (!isOpen || !containerRef?.current) return;

    const updatePosition = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const menu = contentRef?.current;
      if (!menu) return;
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const spaceAbove = rect.top - 14;
      const openUpwards = spaceBelow < menu.scrollHeight && spaceAbove > spaceBelow;
      menu.style.maxHeight = `min(var(--menu-limit, 100vh), ${Math.max(0, openUpwards ? spaceAbove : spaceBelow)}px)`;
      const maxOffset = Math.max(8, window.innerWidth - menu.offsetWidth - 8);

      const newCoords: { top?: number; bottom?: number; left?: number; right?: number } = {};

      if (openUpwards) {
        newCoords.bottom = Math.max(8, window.innerHeight - rect.top + 6);
      } else {
        newCoords.top = Math.max(8, rect.bottom + 6);
      }

      if (align === "right") {
        newCoords.right = Math.min(maxOffset, Math.max(8, window.innerWidth - rect.right));
      } else {
        newCoords.left = Math.min(maxOffset, Math.max(8, rect.left));
      }

      setCoords(newCoords);
    };

    updatePosition();
    // A menu takes focus when it opens; a panel of controls (settings) keeps the
    // trigger focused and leaves the entry to the user.
    if (role === "menu") {
      const items = contentRef?.current?.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR);
      const target = initialFocus?.current === "last" ? items?.[items.length - 1] : items?.[0];
      target?.focus();
      if (initialFocus) initialFocus.current = "first";
    }

    // Leaving the menu by Tab or focus loss dismisses it; focus moving to an
    // item or back to the trigger does not.
    const content = contentRef?.current;
    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && (content?.contains(next) || containerRef.current?.contains(next))) return;
      setIsOpen?.(false);
    };
    content?.addEventListener("focusout", handleFocusOut);

    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    return () => {
      content?.removeEventListener("focusout", handleFocusOut);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [isOpen, containerRef, contentRef, align, role, initialFocus, setIsOpen]);

  if (!isOpen) return null;

  // The label is only valid on an element that has a role, and the role is
  // chosen by the surface (menu, dialog).
  const ariaProps: React.AriaAttributes & { role?: React.AriaRole } = role
    ? { role, "aria-label": ariaLabel }
    : {};

  const content = (
    <div
      ref={contentRef}
      {...ariaProps}
      style={{
        position: "fixed",
        top: coords.top !== undefined ? `${coords.top}px` : undefined,
        bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
        left: coords.left !== undefined ? `${coords.left}px` : undefined,
        right: coords.right !== undefined ? `${coords.right}px` : undefined,
        zIndex: 99999,
      }}
      className={cn(
        "menu-enter glass bg-surface/95 min-w-[12rem] overflow-y-auto rounded-xl p-1.5 text-foreground",
        className,
      )}
    >
      {children}
    </div>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
}

export function DropdownMenuItem({
  children,
  onClick,
  className,
  role = "menuitem",
  onKeyDown,
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  children: React.ReactNode;
  onClick?: () => void;
  role?: React.AriaRole;
}) {
  const context = React.useContext(DropdownContext);

  // Arrow keys move between menu items only: a dropdown that hosts form controls
  // (the player settings menu) keeps its native key handling.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(e);
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = Array.from(
      context?.contentRef.current?.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR) ?? [],
    );
    if (items.length === 0) return;
    e.preventDefault();
    const index = items.indexOf(e.currentTarget);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : e.key === "ArrowDown"
            ? (index + 1) % items.length
            : index <= 0
              ? items.length - 1
              : index - 1;
    items[next]?.focus();
  };

  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClick?.();
    context?.setIsOpen(false);
    context?.triggerRef.current?.focus();
  };

  return (
    <button
      type="button"
      {...props}
      role={role}
      onClick={handleSelect}
      onKeyDown={handleKeyDown}
      className={cn(
        "flex w-full cursor-pointer select-none items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors duration-[var(--motion-hover)] hover:bg-white/10 hover:text-foreground focus:outline-hidden focus-visible:bg-white/10",
        className,
      )}
    >
      {children}
    </button>
  );
}
