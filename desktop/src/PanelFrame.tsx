import { tr } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { toast, useApp } from "./store";

const win = getCurrentWindow();

export function useMaximizedClass() {
  useEffect(() => {
    const update = () =>
      win
        .isMaximized()
        .then((v) => document.documentElement.classList.toggle("maximized", v));
    void update();
    const off = win.onResized(update);
    return () => {
      off.then((f) => f());
    };
  }, []);
}

// The transparent gutter belongs to the window, so resizing should start
// at the visible frame too, not just at the invisible native edge.
export function ResizeGutter() {
  useMaximizedClass();
  const edges = [
    ["NorthWest", "nwse"],
    ["North", "ns"],
    ["NorthEast", "nesw"],
    ["West", "ew"],
    ["East", "ew"],
    ["SouthWest", "nesw"],
    ["South", "ns"],
    ["SouthEast", "nwse"],
  ] as const;
  return edges.map(([direction, cursor]) => (
    <div
      aria-hidden="true"
      key={direction}
      className="resizeEdge"
      style={{ cursor: cursor + "-resize" }}
      onPointerDown={(e) => {
        if (e.button === 0) void win.startResizeDragging(direction);
      }}
    />
  ));
}

export function PanelFrame({
  title,
  children,
  close = () => void win.destroy(),
  blocked = false,
}: {
  title: string;
  children: ReactNode;
  close?: (escape: boolean) => void;
  blocked?: boolean;
}) {
  const handler = useRef(close);
  handler.current = close;
  const message = useApp((s) => s.toast);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        handler.current(true);
      }
    };
    const unlisten = win.onCloseRequested((e) => {
      e.preventDefault();
      handler.current(false);
    });
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("keydown", esc);
      void unlisten.then((f) => f());
    };
  }, []);
  return (
    <>
      <ResizeGutter />
      <div className="settings panelWindow" inert={blocked}>
        <header data-tauri-drag-region>
          <h1 data-tauri-drag-region>{title}</h1>
          <button
            className="ib panelClose"
            onClick={() => close(false)}
            aria-label={tr("关闭窗口")}
            data-tip={tr("关闭窗口")}
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
      {message && (
        <div role="status" id="toast">
          {message}
        </div>
      )}
    </>
  );
}

export function usePanelWindow() {
  useEffect(() => {
    document.documentElement.classList.add("settingsWindow");
    const media = matchMedia("(prefers-color-scheme: dark)");
    function applyTheme() {
      const preference = localStorage.theme || "auto";
      document.documentElement.classList.toggle(
        "dark",
        preference === "dark" || (preference === "auto" && media.matches),
      );
    }
    applyTheme();
    media.addEventListener("change", applyTheme);
    window.addEventListener("storage", applyTheme);
    void invoke("show_panel").catch((e) => toast(String(e)));
    return () => {
      media.removeEventListener("change", applyTheme);
      window.removeEventListener("storage", applyTheme);
    };
  }, []);
}
