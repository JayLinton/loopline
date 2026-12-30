// One overlay per WebView, outside scroll containers and dialog clipping.
const tip = document.createElement("div");
tip.id = "controlHint";
tip.role = "tooltip";
tip.hidden = true;
document.body.append(tip);
let target: HTMLElement | null = null;
let delay = 0;
let autoHide = 0;
function dismiss() {
  clearTimeout(delay);
  clearTimeout(autoHide);
  target = null;
  tip.hidden = true;
}
function schedule(event: Event) {
  const el =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-tip], button.ib[aria-label]")
      : null;
  if (!el || (event instanceof PointerEvent && event.pointerType === "touch"))
    return;
  const keyboard = event.type === "focusin";
  if (keyboard && !el.matches(":focus-visible")) return;
  if (target === el) return;
  dismiss();
  target = el;
  delay = window.setTimeout(
    () => {
      const label = el.dataset.tip || el.ariaLabel;
      if (!label || !el.isConnected || !el.getClientRects().length)
        return dismiss();
      tip.textContent = label;
      tip.hidden = false;
      const rect = el.getBoundingClientRect();
      const x = rect.left + (rect.width - tip.offsetWidth) / 2;
      const above = rect.top - tip.offsetHeight - 7;
      const y = above >= 8 ? above : rect.bottom + 7;
      tip.style.left =
        Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x)) + "px";
      tip.style.top =
        Math.max(8, Math.min(innerHeight - tip.offsetHeight - 8, y)) + "px";
      autoHide = window.setTimeout(dismiss, 5000);
    },
    keyboard ? 180 : 420,
  );
}
document.addEventListener("pointerover", schedule, true);
document.addEventListener("focusin", schedule, true);
document.addEventListener(
  "pointerout",
  (e) => {
    if (
      target &&
      !(e.relatedTarget instanceof Node && target.contains(e.relatedTarget))
    )
      dismiss();
  },
  true,
);
for (const type of [
  "pointerdown",
  "focusout",
  "scroll",
  "blur",
  "resize",
  "keydown",
  "dragstart",
])
  window.addEventListener(type, dismiss, true);
export {};
