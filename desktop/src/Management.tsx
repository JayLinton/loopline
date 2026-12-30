import { english, tr } from "./i18n";
import { useState, useEffect, useMemo, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Trash2,
  RotateCcw,
  LoaderCircle,
  HardDrive,
} from "lucide-react";
import {
  useApp,
  toast,
  retention,
  expired,
  restoreChat,
  purge,
  estimate,
  nickname,
  type Answer,
} from "./store";
import { catalog, meta } from "./catalog";
export type Gate = {
  label: string;
  body: string;
  action: () => void;
  ok: string;
};
type Props = { ask: (gate: Gate) => void };

function Filter({
  value,
  items,
  change,
  label,
}: {
  value: string;
  items: Map<string, string>;
  change: (id: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const hide = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", hide);
    return () => document.removeEventListener("pointerdown", hide);
  }, [open]);
  return (
    <div
      className="filter"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        className="filterValue"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="truncate">{items.get(value) || label}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="choices">
          {[["", label], ...items].map(([id, text]) => (
            <button
              key={id}
              className="item"
              data-tip={text}
              onClick={() => {
                change(id);
                setOpen(false);
              }}
            >
              <span className="truncate">{text}</span>
              {value === id && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function Usage() {
  const { chats, trash, providers } = useApp();
  const [provider, choose] = useState(""),
    [model, pick] = useState(""),
    [day, focus] = useState(0);
  const now = new Date();
  const [month, go] = useState(
    () => new Date(now.getFullYear(), now.getMonth(), 1),
  );
  const offset = (n: number) =>
    new Date(month.getFullYear(), month.getMonth() + n, 1);
  const rows = useMemo(() => {
    const map = new Map<string, Answer>();
    for (const c of [...chats, ...trash])
      for (const t of c.turns)
        for (const a of t.answers)
          if (
            a.requestId &&
            typeof a.completedAt === "number" &&
            a.text &&
            !a.error
          )
            map.set(a.requestId, a);
    return [...map.values()];
  }, [chats, trash]);
  const ps = new Map(providers.map((p) => [p.id, p.name]));
  const ms = new Map<string, string>();
  const key = (a: Answer) => a.provider + "/" + a.model;
  for (const a of rows) {
    if (!ps.has(a.provider))
      ps.set(a.provider, tr("已移除 · ") + a.provider.slice(0, 5));
    if (provider && a.provider !== provider) continue;
    const name =
      meta(
        providers.find((p) => p.id === a.provider),
        a.model,
      ).name || nickname(a.model);
    ms.set(key(a), name + (provider ? "" : " · " + ps.get(a.provider)));
  }
  const last = offset(1),
    days = new Date(+last - 1).getDate(),
    pad = (month.getDay() + 6) % 7;
  const groups = Array.from({ length: days }, () => [] as Answer[]);
  for (const a of rows) {
    if ((provider && provider !== a.provider) || (model && model !== key(a)))
      continue;
    if (a.completedAt! >= +month && a.completedAt! < +last)
      groups[new Date(a.completedAt!).getDate() - 1].push(a);
  }
  const data = day ? groups[day - 1] : groups.flat();
  const input = data.reduce(
    (sum, a) => sum + (a.inputTokens ?? a.estimateIn ?? 0),
    0,
  );
  const output = data.reduce(
    (sum, a) => sum + (a.tokens ?? estimate(a.text + a.thought)),
    0,
  );
  const format = (n: number, approx = false) =>
    (approx ? "≈ " : "") + n.toLocaleString();
  return (
    <div className="statsPage">
      <h2>{tr("用量统计")}</h2>
      <div className="filters">
        <Filter
          value={provider}
          items={ps}
          change={(id) => {
            choose(id);
            pick("");
          }}
          label={tr("全部服务商")}
        />
        <Filter value={model} items={ms} change={pick} label={tr("全部模型")} />
      </div>
      <div className="statCards">
        {[
          [tr("成功回答"), format(data.length)],
          [
            tr("输入 Token"),
            format(
              input,
              data.some((a) => a.inputTokens == null),
            ),
          ],
          [
            tr("输出 Token"),
            format(
              output,
              data.some((a) => a.tokens == null),
            ),
          ],
        ].map(([title, value]) => (
          <div key={title}>
            <small>{title}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="calendar">
        <div className="panelHeading">
          <button
            className="ib"
            aria-label={tr("上个月")}
            onClick={() => {
              go(offset(-1));
              focus(0);
            }}
          >
            <ChevronLeft size={16} />
          </button>
          <b>
            {new Date(
              month.getFullYear(),
              month.getMonth(),
              day || 1,
            ).toLocaleDateString(english ? "en-US" : "zh-CN", {
              year: "numeric",
              month: "long",
              day: day ? "numeric" : undefined,
            })}
          </b>
          <button
            className="ib"
            aria-label={tr("下个月")}
            disabled={+last > +now}
            onClick={() => {
              go(last);
              focus(0);
            }}
          >
            <ChevronRight size={16} />
          </button>
          <span className="grow" />
          {day ? (
            <button className="choice" onClick={() => focus(0)}>
              {tr("查看整月")}
            </button>
          ) : (
            <small>
              {tr("活跃")}
              {groups.filter((g) => g.length).length} {tr("天")}
            </small>
          )}
        </div>
        <div className="heatmap">
          {Array.from(tr("一二三四五六日"), (d, n) => (
            <small key={n}>{d}</small>
          ))}
          {groups.map((g, i) => (
            <button
              key={i}
              style={i ? undefined : { gridColumnStart: pad + 1 }}
              disabled={
                +month === +new Date(now.getFullYear(), now.getMonth(), 1) &&
                i + 1 > now.getDate()
              }
              data-tip={g.length + tr(" 次回答")}
              aria-pressed={i + 1 === day}
              data-level={Math.min(4, Math.ceil(Math.log2(g.length + 1)))}
              onClick={() => focus(day === i + 1 ? 0 : i + 1)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      <p className="captionText">
        {tr(
          "统计自 0.4.0 起保留的成功回答，含回收站。分支去重，重新生成单独计数。≈ 表示按文本估算，未计入附件。",
        )}
      </p>
    </div>
  );
}
type Sizes = {
  disk: number;
  chat: number;
  media: number;
  provider: number;
  cache: number;
};
function units(n: number) {
  const i = n < 1024 ? 0 : n < 1048576 ? 1 : n < 1073741824 ? 2 : 3;
  return (
    (n / 1024 ** i).toFixed(i ? 2 : 0) + " " + ["B", "KiB", "MiB", "GiB"][i]
  );
}
export function Storage({ ask }: Props) {
  const [sizes, show] = useState<Sizes>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function load(clear = false) {
    wait(true);
    fail("");
    try {
      show(await invoke<Sizes>(clear ? "clear_catalog" : "storage_report"));
      if (clear) {
        catalog.setState({ time: 0, models: {} });
        toast(tr("已清理模型目录缓存"));
      }
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  if (error)
    return (
      <>
        <p className="error">{error}</p>
        <button className="choice" onClick={() => load()}>
          {tr("重试")}
        </button>
      </>
    );
  if (!sizes) return <LoaderCircle className="spin" />;
  const parts = [
    [tr("对话与回收站"), sizes.chat],
    [tr("图片与文件"), sizes.media],
    [tr("服务商配置"), sizes.provider],
    [tr("模型目录缓存"), sizes.cache],
  ] as const;
  return (
    <>
      <h2>{tr("存储空间")}</h2>
      <div className="storageHero">
        <HardDrive size={20} /> {tr("本地数据库")}
        <strong>{units(sizes.disk)}</strong>
      </div>
      <div className="meter">
        {parts.map(([name, bytes]) => (
          <i
            key={name}
            style={{ width: (100 * bytes) / Math.max(1, sizes.disk) + "%" }}
          />
        ))}
      </div>
      <div className="storageRows">
        {parts.map(([name, bytes], i) => (
          <div className="setting" key={name}>
            <i />
            {name}
            <span className="grow" />
            <span>{units(bytes)}</span>
            {i === 3 &&
              (busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <button
                  className="choice"
                  disabled={!bytes}
                  onClick={() =>
                    ask({
                      label: tr("清理模型目录缓存？"),
                      body: tr(
                        "将使用内置目录，已保存的模型、附件和对话都会保留。",
                      ),
                      ok: tr("清理缓存"),
                      action: () => load(true),
                    })
                  }
                >
                  {tr("清理缓存")}
                </button>
              ))}
          </div>
        ))}
      </div>
      <p className="captionText">
        {tr(
          "总占用包含 SQLite 日志、索引和预留空间。各项按加密记录大小统计。清理后数据库可复用空闲空间，磁盘占用可能不会立即减少。",
        )}
      </p>
    </>
  );
}
export function Trash({ ask }: Props) {
  const trash = useApp((s) => s.trash);
  const [days, setDays] = useState(retention),
    [input, write] = useState(String(days));
  const n = Number(input);
  async function clear(items: typeof trash, change = false) {
    try {
      await purge(items);
      if (change) {
        localStorage.retention = String(n);
        setDays(n);
        toast(tr("保留期限已更新"));
      } else toast(tr("已永久删除"));
    } catch (e) {
      toast(String(e));
    }
  }
  function apply() {
    const items = expired(n);
    if (items.length)
      ask({
        label: tr("缩短保留期？"),
        body: tr("将立即永久删除 ") + items.length + tr(" 条过期对话。"),
        ok: tr("确认修改"),
        action: () => clear(items, true),
      });
    else void clear([], true);
  }
  return (
    <>
      <h2>{tr("回收站")}</h2>
      <div className="setting retention">
        {tr("保留天数")}
        <span className="grow" />
        <input
          inputMode="numeric"
          aria-label={tr("保留天数")}
          maxLength={3}
          value={input}
          onChange={(e) => write(e.target.value.replace(/\D/g, ""))}
        />{" "}
        {tr("天")}
        <button
          className="choice"
          disabled={n === days || n < 1 || n > 365}
          onClick={apply}
        >
          {tr("应用")}
        </button>
      </div>
      <p className="sub">
        {tr("可设为 1 至 365 天。对话、收藏和回答版本将在删除")}
        {days} {tr("天后自动清除，附件在下次启动时清理。")}
      </p>
      <div className="panelHeading">
        <b>
          {trash.length} {tr("条对话")}
        </b>
        <span className="grow" />
        {!!trash.length && (
          <button
            className="choice danger"
            onClick={() =>
              ask({
                label: tr("清空回收站？"),
                body:
                  tr("将永久删除全部 ") +
                  trash.length +
                  tr(" 条对话，无法撤销。"),
                ok: tr("清空"),
                action: () => clear(trash),
              })
            }
          >
            {tr("清空回收站")}
          </button>
        )}
      </div>
      {!trash.length && (
        <div className="nothing">
          <Trash2 size={30} />
          {tr("回收站为空")}
        </div>
      )}
      {trash.map((c) => (
        <div key={c.id} className="setting binRow">
          <div className="truncate">
            {c.title}
            <small>
              {tr("剩余")}{" "}
              {Math.max(
                0,
                days - Math.floor((Date.now() - c.deletedAt!) / 86400000),
              )}{" "}
              {tr("天")}
            </small>
          </div>
          <span className="grow" />
          <button className="choice" onClick={() => restoreChat(c)}>
            <RotateCcw size={15} />
            {tr("恢复")}
          </button>
          <button
            className="ib danger"
            aria-label={tr("永久删除")}
            onClick={() =>
              ask({
                label: tr("永久删除这条对话？"),
                body: "「" + c.title + tr("」将无法恢复。"),
                ok: tr("永久删除"),
                action: () => clear([c]),
              })
            }
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </>
  );
}
