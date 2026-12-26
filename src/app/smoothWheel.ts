export function smoothWheelRef(main: HTMLElement | null) {
  if (!main) return;
  main.addEventListener("wheel", smoothWheel, { passive: false });
  return () => main.removeEventListener("wheel", smoothWheel);
}

function smoothWheel(this: HTMLElement, event: WheelEvent) {
  if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  for (
    let node = event.target as HTMLElement;
    node && node !== this;
    node = node.parentElement as HTMLElement
  ) {
    if (
      node.scrollHeight > node.clientHeight &&
      /auto|scroll/.test(getComputedStyle(node).overflowY)
    )
      return;
  }
  if (event.deltaMode === 0 && Math.abs(event.deltaY) < 48) return;
  event.preventDefault();
  this.scrollBy({
    top:
      event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.clientHeight : 1),
    behavior: "smooth",
  });
}
