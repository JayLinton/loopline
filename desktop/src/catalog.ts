import { tr } from "./i18n";
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import type { Provider } from "./store";
export type Meta = {
  search?: boolean | null;
  limit?: number | null;
  name?: string | null;
  input?: string[] | null;
  output?: string[] | null;
  steps?: string[] | null;
};
export type Details = Record<string, { reported?: Meta; custom?: Meta }>;
type Cache = { time: number; models: Record<string, Meta> };
export const catalog = create<Cache>(() => ({ time: 0, models: {} }));
const local = new Map<string, Meta>();
export async function loadCatalog() {
  const [raw, cache] = await Promise.all([
    import("./modelinfo.tsv?raw"),
    invoke<Cache | null>("cached_catalog").catch(() => null),
  ]);
  for (const line of raw.default.split("\n")) {
    const [id, data] = line.split("\t");
    if (!data) continue;
    const { name, modalities, steps } = JSON.parse(data);
    local.set(id, { name, ...modalities, steps });
  }
  if (cache && cache.time > catalog.getState().time) catalog.setState(cache);
  else catalog.setState({ models: { ...catalog.getState().models } });
}
let pending: Promise<number> | undefined;
export function refresh(force = false) {
  if (pending) return pending;
  pending = invoke<Cache>("refresh_catalog", { force })
    .then((cache) => {
      catalog.setState(cache);
      return Object.keys(cache.models).length;
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}
export const effortNames: Record<string, string> = {
  none: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra",
  max: "Max",
};
// Use the same fallback order as Android, including models without Medium.
export function currentEffort(steps: string[], saved?: string) {
  if (saved && steps.includes(saved)) return saved;
  return ["medium", "high", "low", "minimal", "xhigh", "max", "none"].find(
    (step) => steps.includes(step),
  );
}
export const formatNames: Record<string, string> = {
  text: tr("文本"),
  image: tr("图片"),
  document: tr("文档"),
  audio: tr("音频"),
  video: tr("视频"),
};
export function meta(p: Provider | undefined, id: string) {
  const key = id.toLowerCase(),
    short = key.split("/").at(-1)!;
  const live = catalog.getState().models;
  const db = live[key] ?? live[short];
  const bundled = local.get(key) ?? local.get(short);
  const d = p?.details?.[id],
    u = d?.custom,
    r = d?.reported;
  function entries(k: "input" | "output" | "steps") {
    const a = u?.[k] ?? r?.[k] ?? db?.[k] ?? bundled?.[k];
    if (!a) return undefined;
    return [
      ...new Set(
        a
          .map(
            (x) =>
              ({
                pdf: "document",
                file: "document",
                off: "none",
                disabled: "none",
                extra: "xhigh",
              })[x] || x,
          )
          .filter((x) =>
            Object.hasOwn(k === "steps" ? effortNames : formatNames, x),
          ),
      ),
    ];
  }
  const steps = entries("steps") ?? [];
  return {
    name: u?.name || r?.name || db?.name || bundled?.name || undefined,
    limit: r?.limit ?? db?.limit ?? 32768,
    search:
      u?.search ??
      r?.search ??
      db?.search ??
      (!/embed|audio|image|tts|realtime|transcri|rerank|moderation|codex-mini/.test(
        short,
      ) &&
        (p?.protocol === "gemini"
          ? /^gemini-[234]/.test(short)
          : p?.protocol === "anthropic"
            ? /^claude-(3-5|3-7|[456]|(sonnet|haiku|opus)-[456])/.test(short)
            : !!p?.responses && /^(gpt-(4o|4\.1|[56])|o[34])/.test(short))),
    input: entries("input"),
    output: entries("output"),
    steps: Object.keys(effortNames).filter((step) => steps.includes(step)),
  };
}
