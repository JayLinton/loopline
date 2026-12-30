import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Crop, Pencil, Check, Undo2 } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { readMedia, type FileRef } from "./Files";
import { toast } from "./store";
import { tr } from "./i18n";
export function MessageMenu({
  point,
  actions,
  close,
}: {
  point: { x: number; y: number };
  actions: [string, () => void][];
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.style.left =
      Math.max(6, Math.min(innerWidth - node.offsetWidth - 8, point.x)) + "px";
    node.style.top =
      Math.max(6, Math.min(innerHeight - node.offsetHeight - 8, point.y)) +
      "px";
    const pointer = (e: Event) => {
      if (!node.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("scroll", pointer, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("scroll", pointer, true);
      window.removeEventListener("keydown", key);
    };
  }, [point, close]);
  return createPortal(
    <div
      className="messageMenu"
      role="menu"
      ref={ref}
      onContextMenu={(e) => e.preventDefault()}
    >
      {actions.map(([label, act]) => (
        <button
          role="menuitem"
          className="item"
          key={label}
          onClick={() => {
            close();
            act();
          }}
        >
          {tr(label)}
        </button>
      ))}
    </div>,
    document.body,
  );
}
function Editor({
  children,
  close,
  title,
}: {
  children: React.ReactNode;
  close: () => void;
  title: string;
}) {
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay id="shade">
          <Dialog.Content className="editLayer" aria-describedby={undefined}>
            <header>
              <Dialog.Title>{tr(title)}</Dialog.Title>
              <span className="grow" />
              <button className="ib" onClick={close} aria-label={tr("关闭")}>
                <X size={18} />
              </button>
            </header>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Expanded({
  text,
  change,
  close,
}: {
  text: string;
  change: (s: string) => void;
  close: () => void;
}) {
  return (
    <Editor title={tr("展开编辑")} close={close}>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => change(e.target.value)}
      />
      <div className="editBtns">
        <small>{text.length.toLocaleString()}</small>
        <span className="grow" />
        <button className="primary" onClick={close}>
          {tr("完成")}
        </button>
      </div>
    </Editor>
  );
}
export function ImageEditor({
  file,
  apply,
  close,
}: {
  file: FileRef;
  apply: (f: FileRef) => void;
  close: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    history = useRef<HTMLCanvasElement[]>([]),
    origin = useRef<[number, number] | null>(null);
  const [tool, select] = useState("pen"),
    [steps, count] = useState(0),
    [busy, wait] = useState(true);
  useEffect(() => {
    let ignore = false;
    invoke<string>("preview_image", { id: file.id })
      .then(async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (ignore) return;
        const el = canvas.current!,
          ratio = Math.min(1, 4096 / Math.max(image.width, image.height));
        el.width = Math.round(image.width * ratio);
        el.height = Math.round(image.height * ratio);
        el.getContext("2d")!.drawImage(image, 0, 0, el.width, el.height);
        wait(false);
      })
      .catch((e) => {
        toast(String(e));
        close();
      });
    return () => {
      ignore = true;
    };
  }, [file.id]);
  function coord(e: React.PointerEvent<HTMLCanvasElement>): [number, number] {
    const el = e.currentTarget,
      r = el.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(el.width, ((e.clientX - r.left) * el.width) / r.width),
      ),
      Math.max(
        0,
        Math.min(el.height, ((e.clientY - r.top) * el.height) / r.height),
      ),
    ];
  }
  function restore(src: HTMLCanvasElement) {
    const el = canvas.current!;
    el.width = src.width;
    el.height = src.height;
    el.getContext("2d")!.drawImage(src, 0, 0);
  }
  function undo() {
    const last = history.current.pop();
    if (last) restore(last);
    count(history.current.length);
  }
  function end(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!origin.current) return;
    const [x, y] = coord(e),
      [a, b] = origin.current;
    origin.current = null;
    if (tool !== "crop") return;
    const src = history.current.at(-1)!,
      el = e.currentTarget,
      w = Math.abs(x - a),
      h = Math.abs(y - b);
    if (w < 4 || h < 4) return undo();
    el.width = w;
    el.height = h;
    el.getContext("2d")!.drawImage(
      src,
      Math.min(x, a),
      Math.min(y, b),
      w,
      h,
      0,
      0,
      w,
      h,
    );
  }
  function commit() {
    if (!steps) return close();
    wait(true);
    canvas.current!.toBlob(async (blob) => {
      try {
        if (!blob) throw Error(tr("无法处理图片"));
        apply(
          await readMedia(
            new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", {
              type: "image/png",
            }),
          ),
        );
      } catch (e) {
        toast(String(e));
        wait(false);
      }
    });
  }
  return (
    <Editor title={tr("图片预览")} close={close}>
      <div className="canvasWell">
        <canvas
          ref={canvas}
          onPointerDown={(e) => {
            if (busy || origin.current || e.button !== 0) return;
            const el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            const copy = document.createElement("canvas");
            copy.width = el.width;
            copy.height = el.height;
            copy.getContext("2d")!.drawImage(el, 0, 0);
            history.current.push(copy);
            if (
              history.current.length >
              Math.min(10, Math.ceil(24000000 / (el.width * el.height)))
            )
              history.current.shift();
            count(history.current.length);
            origin.current = coord(e);
          }}
          onPointerMove={(e) => {
            if (
              !origin.current ||
              !e.currentTarget.hasPointerCapture(e.pointerId)
            )
              return;
            const el = e.currentTarget,
              ctx = el.getContext("2d")!,
              [x, y] = coord(e),
              [a, b] = origin.current;
            ctx.lineWidth = (3 * el.width) / el.clientWidth;
            ctx.strokeStyle = "#eb473a";
            if (tool === "crop") {
              ctx.clearRect(0, 0, el.width, el.height);
              ctx.drawImage(history.current.at(-1)!, 0, 0);
              ctx.strokeStyle = "#328dff";
              ctx.strokeRect(a, b, x - a, y - b);
            } else {
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(a, b);
              ctx.lineTo(x, y);
              ctx.stroke();
              origin.current = [x, y];
            }
          }}
          onPointerUp={end}
          onPointerCancel={() => {
            if (origin.current) undo();
            origin.current = null;
          }}
        />
      </div>
      <div className="editBtns">
        <button aria-pressed={tool === "pen"} onClick={() => select("pen")}>
          <Pencil size={16} />
          {tr("标注")}
        </button>
        <button aria-pressed={tool === "crop"} onClick={() => select("crop")}>
          <Crop size={16} />
          {tr("裁剪")}
        </button>
        <button disabled={!steps || busy} onClick={undo}>
          <Undo2 size={16} />
          {tr("撤销")}
        </button>
        <span className="grow" />
        <button className="primary" onClick={commit} disabled={busy}>
          <Check size={16} />
          {tr("完成")}
        </button>
      </div>
    </Editor>
  );
}
