import { tr } from "./i18n";
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type PointerEvent,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { currentEffort, effortNames } from "./catalog";
import { get, set, useApp } from "./store";
import "./effort.css";

// Match Android's deterministic 720 × 80 star field. Only CSS moves the painted layers.
function paintStars(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let seed = 27;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < 850; i++) {
    const x = rand() * w,
      y = rand() * h,
      r = rand();
    ctx.fillStyle = "rgba(255,255,255," + (0.1 + r ** 6 * 0.8) + ")";
    ctx.beginPath();
    ctx.arc(x, y, 0.35 + 1.3 * r ** 9, 0, Math.PI * 2);
    ctx.fill();
  }
}

type Props = { model: string; steps: string[] };
type Drag = {
  id: number;
  left: number;
  width: number;
  last: number;
  time: number;
};

export function EffortControl({ model, steps }: Props) {
  const saved = useApp((s) => s.efforts[model]);
  const current = currentEffort(steps, saved);
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!current || steps.length < 2) return null;
  const title = tr("思考强度 · ") + effortNames[current];
  return (
    <Dialog.Root open={open} onOpenChange={show}>
      <Dialog.Trigger
        id="effort"
        ref={trigger}
        data-level={current}
        data-tip={title}
        aria-label={title}
      >
        {effortNames[current]}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="effortShade" />
        <EffortPanel
          model={model}
          steps={steps}
          current={current}
          trigger={trigger}
        />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function EffortPanel({
  model,
  steps,
  current,
  trigger,
}: Props & { current: string; trigger: RefObject<HTMLButtonElement | null> }) {
  const panel = useRef<HTMLDivElement>(null),
    rail = useRef<HTMLDivElement>(null),
    stars = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null),
    relax = useRef(0);
  const [preview, paint] = useState<number | null>(null);
  const max = steps.length - 1;
  const position = preview ?? steps.indexOf(current);
  const label = effortNames[steps[Math.round(position)]];
  const percent = (v: number) => (100 * v) / max + "%";
  useLayoutEffect(() => {
    const el = panel.current!,
      composer = trigger.current?.closest<HTMLElement>("#composer");
    if (!composer) return;
    const place = () => {
      const rect = composer.getBoundingClientRect();
      // The welcome wordmark occupies the space immediately above the composer.
      const fitsBelow = innerHeight - rect.bottom >= el.offsetHeight + 18;
      const above =
        !fitsBelow ||
        (!composer.closest(".empty") && rect.top >= el.offsetHeight + 18);
      el.dataset.side = above ? "top" : "bottom";
      const top = above ? rect.top - el.offsetHeight - 8 : rect.bottom + 8;
      el.style.left =
        Math.max(
          10,
          Math.min(rect.left + 6, innerWidth - el.offsetWidth - 10),
        ) + "px";
      el.style.top =
        Math.max(10, Math.min(top, innerHeight - el.offsetHeight - 10)) + "px";
      el.style.transformOrigin = above ? "38% 100%" : "38% 0%";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(composer);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [trigger]);
  useLayoutEffect(() => {
    paintStars(stars.current!);
    return () => clearTimeout(relax.current);
  }, []);
  function commit(index: number) {
    const value = steps[index];
    if (!value || get().efforts[model] === value) return;
    const efforts = { ...get().efforts, [model]: value };
    localStorage.efforts = JSON.stringify(efforts);
    set({ efforts });
  }
  function move(e: PointerEvent<HTMLDivElement>, d: Drag) {
    const v = Math.max(
      0,
      Math.min(max, ((e.clientX - d.left) * max) / d.width),
    );
    const speed =
      Math.abs(e.clientX - d.last) / Math.max(1, e.timeStamp - d.time);
    d.last = e.clientX;
    d.time = e.timeStamp;
    const style = rail.current!.style;
    style.setProperty("--stretch", String(Math.min(0.32, speed * 0.23)));
    clearTimeout(relax.current);
    relax.current = window.setTimeout(
      () => style.setProperty("--stretch", "0"),
      65,
    );
    paint(v);
    return v;
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (e.type === "pointerup") commit(Math.round(move(e, d)));
    clearTimeout(relax.current);
    rail.current!.style.setProperty("--stretch", "0");
    drag.current = null;
    paint(null);
  }
  return (
    <Dialog.Content
      ref={panel}
      className="effortPanel"
      aria-describedby={undefined}
    >
      <div className="effortHeader">
        <Dialog.Title>{tr("思考强度")}</Dialog.Title>
        <output>{label}</output>
      </div>
      <div
        className={"effortTrack" + (preview === null ? "" : " dragging")}
        style={{ "--pos": percent(position) } as CSSProperties}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || drag.current) return;
          const { left, width } = rail.current!.getBoundingClientRect();
          if (width <= 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            left,
            width,
            last: e.clientX,
            time: e.timeStamp,
          };
          move(e, drag.current);
        }}
        onPointerMove={(e) => {
          if (drag.current?.id === e.pointerId) move(e, drag.current);
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
      >
        <div className="rail" ref={rail} aria-hidden="true">
          {steps.map((step, i) => (
            <i key={step} style={{ left: percent(i) }} />
          ))}
          <div className="energy">
            <canvas ref={stars} width="720" height="80" />
          </div>
          <span className="thumb" />
        </div>
        <input
          type="range"
          aria-label={tr("思考强度")}
          aria-valuetext={label}
          min={0}
          max={max}
          step={1}
          value={Math.round(position)}
          onChange={(e) => {
            if (!drag.current) commit(e.currentTarget.valueAsNumber);
          }}
        />
      </div>
    </Dialog.Content>
  );
}
