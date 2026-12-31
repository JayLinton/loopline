import { tr, syncLanguage } from "./i18n";
import { Shortcuts, WindowsSettings } from "./Desktop";
import { SyncPage, RemoteBookmarks } from "./Sync";
import { Palette, Cloud } from "lucide-react";
import { Usage, Storage, Trash, type Gate } from "./Management";
import { Wallpaper } from "./Wallpaper";
import { About, UpdateDot } from "./About";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { PanelFrame } from "./PanelFrame";
import { Detail } from "./Detail";
import {
  meta,
  loadCatalog,
  catalog as useDirectory,
  refresh,
  type Details,
} from "./catalog";
import { SlidersVertical, RefreshCw } from "lucide-react";
import { useState, useRef, useEffect, type ReactNode } from "react";
type AnyValue = any;
import * as Dialog from "@radix-ui/react-dialog";
import { useVirtualizer } from "@tanstack/react-virtual";
import { invoke } from "@tauri-apps/api/core";
import {
  SlidersHorizontal,
  Layers,
  Monitor,
  Sun,
  Moon,
  Info,
  X,
  Search,
  Check,
  Plus,
  ChevronRight,
  Keyboard,
  LoaderCircle,
  Bookmark,
  MessageCircle,
  Trash2,
  Archive,
  CirclePlus,
  ChartNoAxesColumn,
  HardDrive,
} from "lucide-react";
import {
  useApp,
  get,
  set,
  valid,
  modal,
  toast,
  defaultChoice,
  modelKey,
  retention,
  init,
  nickname,
  save,
  remove,
  openChat,
  updateTurn,
  type Provider,
  type Chat,
} from "./store";
const presets: Record<string, [string, Provider["protocol"]]> = {
  Anthropic: ["https://api.anthropic.com/v1", "anthropic"],
  DeepSeek: ["https://api.deepseek.com/v1", "openai"],
  "Google Gemini": [
    "https://generativelanguage.googleapis.com/v1beta",
    "gemini",
  ],
  火山方舟: ["https://ark.cn-beijing.volces.com/api/v3", "openai"],
  阶跃星辰: ["https://api.stepfun.com/v1", "openai"],
  Kimi: ["https://api.moonshot.cn/v1", "openai"],
  MiniMax: ["https://api.minimax.cn/v1", "openai"],
  "Mistral AI": ["https://api.mistral.ai/v1", "openai"],
  "Moonshot AI": ["https://api.moonshot.ai/v1", "openai"],
  NVIDIA: ["https://integrate.api.nvidia.com/v1", "openai"],
  OpenAI: ["https://api.openai.com/v1", "openai"],
  OpenRouter: ["https://openrouter.ai/api/v1", "openai"],
  Qwen: ["https://dashscope.aliyuncs.com/compatible-mode/v1", "openai"],
  "Qwen International": [
    "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    "openai",
  ],
  xAI: ["https://api.x.ai/v1", "openai"],
  "Xiaomi MiMo": ["https://api.xiaomimimo.com/v1", "openai"],
  "Z.ai": ["https://api.z.ai/api/paas/v4", "openai"],
  "智谱 AI": ["https://open.bigmodel.cn/api/paas/v4", "openai"],
};
const symbols: Record<string, string> = {
  DeepSeek: "deepseek-color",
  OpenAI: "openai",
  Anthropic: "claude-color",
  "Google Gemini": "gemini-color",
  Qwen: "qwen-color",
  Kimi: "kimi-color",
  OpenRouter: "openrouter",
  "智谱 AI": "zhipu-color",
  阶跃星辰: "stepfun-color",
  火山方舟: "doubao-color",
  xAI: "grok",
  "Mistral AI": "mistral-color",
  MiniMax: "minimax-color",
  "Xiaomi MiMo": "xiaomimimo",
  NVIDIA: "nvidia-color",
  "Z.ai": "zhipu-color",
  "Qwen International": "qwen-color",
  "Moonshot AI": "moonshot",
  gemma: "gemma-color",
  meta: "meta-color",
  perplexity: "perplexity-color",
  hunyuan: "hunyuan-color",
  cohere: "cohere-color",
  baichuan: "baichuan-color",
  yi: "yi-color",
};
export function Logo({ name, size = 21 }: { name: string; size?: number }) {
  const model = name.split("/").at(-1)!.replace(/^ft:/, "");
  const alias: [RegExp, string][] = [
    [/^(gpt|chatgpt|o[134]|codex)/i, "OpenAI"],
    [/^claude/i, "Anthropic"],
    [/^gemini/i, "Google Gemini"],
    [/^(qwq|qvq)/i, "Qwen"],
    [/^grok/i, "xAI"],
    [/^(glm|chatglm|zhipu|z-ai)/i, "智谱 AI"],
    [/^step/i, "阶跃星辰"],
    [/^(doubao|bytedance)/i, "火山方舟"],
    [/^moonshot/i, "Moonshot AI"],
    [/^mistral/i, "Mistral AI"],
    [/^(xiaomi-)?mimo/i, "Xiaomi MiMo"],
    [/^(meta-)?llama/i, "meta"],
    [/^sonar/i, "perplexity"],
  ];
  const id = Object.hasOwn(symbols, name)
    ? name
    : (alias.find(([rx]) => rx.test(model))?.[1] ??
      Object.keys(symbols).find((n) =>
        model.toLowerCase().startsWith(n.toLowerCase()),
      ));
  const icon = id ? symbols[id] : "loopline";
  return (
    <img
      alt=""
      width={size}
      height={size}
      className={"logo " + icon}
      src={"/assets/" + icon + ".svg"}
    />
  );
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      className="switch"
      aria-label={label}
      aria-checked={value}
      onClick={() => onChange(!value)}
    >
      <i />
    </button>
  );
}
function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="setting">
      {label}
      <span className="grow" />
      {children}
    </div>
  );
}
function General({ page }: { page: string }) {
  const { width, compression } = useApp();
  const lang = localStorage.language || "auto";
  function segment(
    names: string[],
    values: string[],
    selected: string,
    apply: (s: string) => void,
  ) {
    return (
      <div className="segment">
        {values.map((v, i) => (
          <button
            key={v}
            className={v === selected ? "sel" : ""}
            onClick={() => apply(v)}
          >
            {tr(names[i])}
          </button>
        ))}
      </div>
    );
  }
  const { providers, theme, strict, tokens, isolated, fontSize } = useApp();
  const [material, setMaterial] = useState(localStorage.menuMaterial || "glass");
  const [start, startAt] = useState(localStorage.start || "last");
  const [pref, prefer] = useState(defaultChoice(providers));
  const [list, expand] = useState(false);
  return (
    <>
      {page === "appearance" && (
        <>
          <div className="themes">
            {["auto", "light", "dark"].map((v, i) => {
              const Icon = [Monitor, Sun, Moon][i];
              return (
                <button
                  key={v}
                  aria-pressed={v === theme}
                  onClick={() => {
                    localStorage.theme = v;
                    set({ theme: v });
                  }}
                >
                  <span className={"sample " + v}>
                    <i />
                    <i />
                    <i />
                    <i />
                    <span className="previewBrand">
                      <img width="12" src="/assets/loopline.svg" /> Loopline
                    </span>
                    <em />
                    <em />
                    {v === "auto" && (
                      <span className="sample dark">
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  </span>
                  <span>
                    <Icon size={15} />
                    {[tr("跟随系统"), tr("浅色"), tr("深色")][i]}
                    {theme === v && <Check size={15} />}
                  </span>
                </button>
              );
            })}
          </div>
          <Setting label={tr("聊天背景")}><Wallpaper/></Setting>
          <Setting label={tr("菜单材质")}>
            {segment(
              ["玻璃", "跟随系统", "纯色"],
              ["glass", "auto", "solid"],
              material,
              (v) => {
                localStorage.menuMaterial = v;
                document.documentElement.dataset.material = v;
                setMaterial(v);
              },
            )}
          </Setting>
          <Setting label={tr("正文字号")}>
            <div className="segment">
              {[14, 16, 18, 20].map((n) => (
                <button
                  key={n}
                  className={fontSize === n ? "sel" : ""}
                  onClick={() => {
                    localStorage.fontSize = String(n);
                    set({ fontSize: n });
                  }}
                >
                  {n} px
                </button>
              ))}
            </div>
          </Setting>
          <Setting label={tr("正文宽度")}>
            {segment(
              [tr("紧凑"), tr("标准"), tr("宽屏")],
              ["compact", "standard", "wide"],
              width,
              (v) => {
                localStorage.width = v;
                set({ width: v });
              },
            )}
          </Setting>
          <div
            className="typePreview"
            style={{
              fontSize,
              maxWidth:
                width === "compact" ? "68%" : width === "wide" ? "100%" : "85%",
            }}
          >
            {tr(
              "雨停以后，山的轮廓慢慢浮了出来。风穿过松林，湖面起了一层细小的波纹。",
            )}
          </div>
        </>
      )}
      {page === "general" && (
        <>
          <Setting label={tr("语言")}>
            {segment(
              [tr("跟随系统"), "简体中文", "English"],
              ["auto", "zh", "en"],
              lang,
              (v) => {
                localStorage.language = v;
                syncLanguage();
                set({ language: v });
                void invoke("desktop_options", {
                  tray: localStorage.tray === "true",
                  english: document.documentElement.lang === "en",
                });
              },
            )}
          </Setting>
          <Setting label={tr("启动时打开")}>
            <div className="segment">
              {["new", "last"].map((v, i) => (
                <button
                  key={v}
                  className={start === v ? "sel" : ""}
                  onClick={() => {
                    localStorage.start = v;
                    startAt(v);
                  }}
                >
                  {[tr("欢迎页"), tr("上次对话")][i]}
                </button>
              ))}
            </div>
          </Setting>
          <Setting label={tr("默认模型")}>
            <button
              className="choice truncate"
              onClick={() =>
                providers.length ? expand(!list) : modal("services")
              }
            >
              <span className="truncate">
                {pref.model
                  ? providers.find((p) => p.id === pref.provider)?.name +
                    " · " +
                    (meta(
                      providers.find((p) => p.id === pref.provider),
                      pref.model,
                    ).name || nickname(pref.model))
                  : tr("添加服务商")}
              </span>
              <ChevronRight size={16} />
            </button>
          </Setting>
          {list && (
            <div className="prefs">
              {providers.map((p) => (
                <div key={p.id}>
                  <small>{p.name}</small>
                  {p.models.map((model) => (
                    <button
                      key={model}
                      className="item"
                      onClick={() => {
                        const choice = { provider: p.id, model };
                        localStorage.preferred = JSON.stringify(choice);
                        prefer(choice);
                        expand(false);
                        if (!get().active)
                          set({
                            selected: choice,
                            web:
                              localStorage["web:" + modelKey(choice)] !==
                              "false",
                          });
                      }}
                    >
                      <Logo name={model} size={18} />
                      <span className="truncate">
                        {meta(p, model).name || nickname(model)}
                      </span>
                      {modelKey(pref) === p.id + "/" + model && (
                        <Check size={16} />
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {page === "preferences" && (
        <>
          <Setting label={tr("上下文压缩策略")}>
            {segment(
              [tr("本地摘录"), tr("保留最近"), tr("关闭")],
              ["extract", "recent", "off"],
              compression,
              (v) => {
                localStorage.compression = v;
                set({ compression: v });
              },
            )}
          </Setting>
          <p className="captionText">
            {tr(
              "接近上限时提醒。启用压缩后，达到 85% 时精简发送内容，原对话保留。",
            )}
          </p>
          <Setting label={tr("显示回答 Token 数")}>
            <Toggle
              label={tr("显示回答 Token 数")}
              value={tokens}
              onChange={(v) => {
                localStorage.tokens = String(v);
                set({ tokens: v });
              }}
            />
          </Setting>
          <Setting label={tr("跨服务商上下文")}>
            <div className="segment">
              {[tr("始终携带"), tr("每次询问"), tr("自动隔离")].map((v, i) => (
                <button
                  key={i}
                  className={(isolated ? 2 : strict ? 1 : 0) === i ? "sel" : ""}
                  onClick={() => {
                    localStorage.strict = String(i === 1);
                    localStorage.isolated = String(i === 2);
                    set({ strict: i === 1, isolated: i === 2 });
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          </Setting>
        </>
      )}
    </>
  );
}
function ModelList({
  provider,
  inspect,
  options,
  selected,
  toggle,
}: {
  provider: Provider;
  inspect: (id: string) => void;
  options: string[];
  selected: string[];
  toggle: (m: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: options.length,
    getScrollElement: () => ref.current,
    estimateSize: () => 38,
    overscan: 6,
  });
  return (
    <div
      ref={ref}
      className="catalog"
      style={{ height: Math.min(194, options.length * 38) }}
    >
      <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
        {virtual.getVirtualItems().map((row) => {
          const m = options[row.index],
            checked = selected.includes(m);
          return (
            <div
              key={m}
              className="modelLine"
              style={{
                position: "absolute",
                top: row.start,
                height: 38,
                width: "100%",
              }}
            >
              <button
                role="checkbox"
                aria-checked={checked}
                className="item"
                data-tip={meta(provider, m).name || m}
                onClick={() => toggle(m)}
              >
                <Logo name={m} size={18} />
                <span className="truncate">{m}</span>
                <span className="grow" />
                <span className={"check " + (checked ? "yes" : "")}>
                  {checked && <Check size={13} />}
                </span>
              </button>
              <button
                className="ib"
                data-tip={tr("模型详情")}
                aria-label={tr("模型详情 ") + m}
                onClick={() => inspect(m)}
              >
                <SlidersVertical size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
const blank: Provider = {
  id: "",
  name: "",
  base: "",
  key: "",
  models: [],
  protocol: "openai",
  responses: false,
};
const tabs = [
  ["general", "通用", SlidersHorizontal],
  ["appearance", "外观", Palette],
  ["preferences", "对话偏好", MessageCircle],
  ["services", "模型服务商", Layers],
  ["shortcuts", "键盘快捷键", Keyboard],
  ["usage", "用量统计", ChartNoAxesColumn],
  ["trash", "回收站", Trash2],
  ["storage", "存储空间", HardDrive],
  ["sync", "跨设备同步", Cloud],
  ["backup", "备份与恢复", Archive],
  ["about", "关于 Loopline", Info],
] as const;
function Confirmation({ gate, ask }: { gate: Gate; ask: (v: null) => void }) {
  return (
    <div className="guard">
      <div className="confirm">
        <h2>{gate.label}</h2>
        <p>{gate.body}</p>
        <div className="confirmbar">
          <button autoFocus onClick={() => ask(null)}>
            {tr("取消")}
          </button>
          <button
            className="primary destructive"
            onClick={() => {
              ask(null);
              gate.action();
            }}
          >
            {gate.ok}
          </button>
        </div>
      </div>
    </div>
  );
}
export function ProviderWindow() {
  const params = new URLSearchParams(location.search);
  const id = params.get("id"),
    name = params.get("preset");
  const [record, loaded] = useState<Provider | null>(null);
  const [error, fail] = useState("");
  useEffect(() => {
    void loadCatalog().catch(() => toast(tr("模型目录加载失败")));
    if (id) {
      void invoke<Provider>("provider_for_edit", { id })
        .then(loaded)
        .catch((e) => fail(String(e)));
    } else if (name && Object.hasOwn(presets, name)) {
      const [base, protocol] = presets[name];
      loaded({ ...blank, name, base, protocol });
    } else loaded(blank);
  }, [id, name]);
  if (!record)
    return (
      <PanelFrame title={id ? tr("编辑服务商") : tr("添加服务商")}>
        {error || <LoaderCircle className="spin" size={18} />}
      </PanelFrame>
    );
  return <ProviderEditor original={record} />;
}
function ProviderEditor({ original }: { original: Provider }) {
  const [edit, form] = useState(original);
  const [catalog, models] = useState(original.models);
  const [inspect, detail] = useState("");
  useDirectory();
  const [q, search] = useState("");
  const [busy, wait] = useState("");
  const [error, fail] = useState("");
  const [gate, ask] = useState<Gate | null>(null);
  const section = useRef<HTMLElement>(null);

  function close(escape = false) {
    if (gate) return ask(null);
    if (escape && inspect) return detail("");
    if (busy === "save" || busy === "delete") return;
    const dismiss = () => void getCurrentWindow().destroy();
    if (JSON.stringify(edit) !== JSON.stringify(original))
      ask({
        label: tr("放弃未保存的更改？"),
        body: tr("服务商信息和模型选择将恢复到上次保存的状态。"),
        ok: tr("放弃更改"),
        action: dismiss,
      });
    else dismiss();
  }
  const [status, setStatus] = useState("");
  function patch(part: Partial<Provider>) {
    setStatus("");
    form({ ...edit, ...part });
    fail("");
  }
  async function submit(action: "fetch" | "save" | "delete" | "test") {
    if (busy) return;
    wait(action);
    setStatus("");
    fail("");
    try {
      if (action === "test") {
        const start = performance.now();
        const catalog = await invoke<Details>("fetch_models", { provider: edit });
        setStatus(tr("可见模型")+" "+Object.keys(catalog).length+" · "+
          tr("模型列表接口可用 · ") +
            Math.round(performance.now() - start) +
            " ms",
        );
        return;
      }
      if (action === "fetch") {
        void refresh().catch(() => {});
        const report = await invoke<Details>("fetch_models", {
          provider: edit,
        });
        const list = Object.keys(report);
        const details = { ...edit.details };
        for (const id of list)
          details[id] = { ...report[id], custom: details[id]?.custom };
        form({ ...edit, details });
        models([...new Set([...list, ...edit.models])]);
        search("");
        setStatus(tr("获取到 ") + list.length + tr(" 个模型"));
      } else {
        if (action === "delete")
          await invoke("delete_provider", { id: edit.id });
        else {
          const details = Object.fromEntries(
            Object.entries(edit.details || {}).filter(([k]) =>
              edit.models.includes(k),
            ),
          );
          await invoke<Provider>("save_provider", {
            provider: { ...edit, details },
          });
        }
        await getCurrentWindow().destroy();
      }
    } catch (e) {
      fail(diagnosis(String(e)));
    } finally {
      wait("");
    }
  }
  function toggle(m: string) {
    patch({
      models: edit.models.includes(m)
        ? edit.models.filter((x) => x !== m)
        : [...edit.models, m],
    });
  }
  const text = q.trim(),
    options = catalog.filter((m) =>
      (m + " " + (meta(edit || undefined, m).name || ""))
        .toLowerCase()
        .includes(text.toLowerCase()),
    );
  const custom = text && !catalog.includes(text);
  const selected = new Set(edit.models);
  const allVisible =
    options.length > 0 && options.every((id) => selected.has(id));
  function toggleVisible() {
    const next = new Set(edit.models);
    for (const id of options) {
      if (allVisible) next.delete(id);
      else next.add(id);
    }
    patch({ models: Array.from(next) });
  }

  return (
    <>
      <PanelFrame
        title={
          inspect
            ? tr("模型详情")
            : edit.id
              ? tr("编辑服务商")
              : tr("添加服务商")
        }
        close={close}
        blocked={!!gate}
      >
        <section ref={section}>
          {inspect ? (
            <Detail
              logo={<Logo name={inspect} size={32} />}
              id={inspect}
              provider={edit}
              back={() => detail("")}
              update={(custom) =>
                patch({
                  details: {
                    ...edit.details,
                    [inspect]: { ...edit.details?.[inspect], custom },
                  },
                })
              }
            />
          ) : (
            <fieldset disabled={!!busy}>
              <label className="formline">
                {tr("名称")}
                <input
                  placeholder={tr("服务商名称")}
                  value={edit.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <div className="formline">
                {tr("接口协议")}
                <div className="segment">
                  {(["openai", "anthropic", "gemini"] as const).map((v, i) => (
                    <button
                      key={v}
                      className={edit.protocol === v ? "sel" : ""}
                      onClick={() => patch({ protocol: v, responses: false })}
                    >
                      {["OpenAI", "Anthropic", "Gemini"][i]}
                    </button>
                  ))}
                </div>
              </div>
              {edit.protocol === "openai" && (
                <div className="formline">
                  {tr("使用 Responses API")}
                  <Toggle
                    label={tr("使用 Responses API")}
                    value={edit.responses}
                    onChange={(responses) => patch({ responses })}
                  />
                </div>
              )}
              <label className="formline">
                {tr("API 地址")}
                <input
                  placeholder="https://api.example.com/v1"
                  value={edit.base}
                  onChange={(e) => patch({ base: e.target.value })}
                />
              </label>
              <label className="formline">
                API Key
                <input
                  type="password"
                  autoComplete="off"
                  placeholder={
                    edit.id ? tr("留空保留原有密钥") : tr("输入 API Key")
                  }
                  value={edit.key}
                  onChange={(e) => patch({ key: e.target.value })}
                />
              </label>
              <div className="fetchbar">
                {tr("模型 · 已选")}
                {edit.models.length}
                <span className="grow" />
                <button
                  data-tip={tr("请求模型列表，不产生对话")}
                  onClick={() => submit("test")}
                >
                  {busy === "test" && (
                    <LoaderCircle className="spin" size={15} />
                  )}
                  {tr("测试连接")}
                </button>
                <button className="fetch" onClick={() => submit("fetch")}>
                  {busy === "fetch" && (
                    <LoaderCircle className="spin" size={15} />
                  )}
                  {tr("获取模型")}
                </button>
              </div>
              <div className="catalogSearch">
                <label className="query">
                  <Search size={17} />
                  <input
                    placeholder={tr("搜索或手动输入模型 ID")}
                    value={q}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {catalog.length > 0 && (
                  <button
                    className="selectModels"
                    disabled={!options.length}
                    onClick={toggleVisible}
                    data-tip={text ? tr("只更改当前搜索结果") : undefined}
                  >
                    {allVisible ? tr("取消全选") : tr("全选")}
                  </button>
                )}
              </div>
              {custom && (
                <button
                  className="item manual"
                  onClick={() => {
                    models([text, ...catalog]);
                    toggle(text);
                    search("");
                  }}
                >
                  <CirclePlus size={17} />
                  <span className="truncate">
                    {tr("添加")}
                    {text}
                  </span>
                </button>
              )}
              <ModelList
                provider={edit}
                inspect={(id) => {
                  detail(id);
                  section.current?.scrollTo(0, 0);
                }}
                options={options}
                selected={edit.models}
                toggle={toggle}
              />
            </fieldset>
          )}
        </section>
        {inspect && (
          <div className="panelFooter modelFoot">
            <span>{tr("返回并保存服务商后生效")}</span>
            <button className="primary" onClick={() => detail("")}>
              {tr("完成")}
            </button>
          </div>
        )}
        {!inspect && (
          <fieldset disabled={!!busy} className="panelFooter">
            {status && <p role="status" className="providerStatus">{status}</p>}
            {error && <p className="danger error">{error}</p>}
            <div className="confirmbar">
              {edit.id && (
                <button
                  className="danger"
                  aria-label={tr("删除服务商")}
                  onClick={() =>
                    ask({
                      label: tr("删除服务商？"),
                      body: tr("将移除配置和密钥，已保存的对话会保留。"),
                      action: () => submit("delete"),
                      ok: tr("删除"),
                    })
                  }
                >
                  <Trash2 size={17} />
                </button>
              )}
              <span className="grow" />
              <button onClick={() => close()}>{tr("取消")}</button>
              <button className="primary" onClick={() => submit("save")}>
                {tr("保存")}
              </button>
            </div>
          </fieldset>
        )}
      </PanelFrame>
      {gate && <Confirmation gate={gate} ask={ask} />}
    </>
  );
}

function diagnosis(message: string) {
 const hint = /401|403/.test(message)?"检查密钥和访问权限":/402/.test(message)?"检查服务商余额":/404|405/.test(message)?"检查接口地址和协议":/429/.test(message)?"稍后重试或检查配额":/5\d\d/.test(message)?"服务暂不可用，稍后重试":/网络|超时|timeout|network/i.test(message)?"检查网络及代理设置":""
 return hint?message+" · "+tr(hint):message
}
function Settings({
  closer,
}: {
  closer: { current: (escape?: boolean) => void };
}) {
  const [filter, filterBy] = useState("");
  const words: Record<string, string> = {
    general:
      "语言 跟随系统 简体中文 English 默认模型 启动时打开 上次对话 欢迎页 language system startup model 窗口行为 关闭到托盘 保持后台运行 开机自动启动 开机启动 主窗口置顶 全局快捷键唤起快速提问 windows window behavior tray launch quick global top background",
    appearance:
      "聊天背景 图片 background wallpaper 深色 浅色 主题 菜单材质 玻璃 纯色 透明 模糊 glass menu solid material 正文字号 正文宽度 紧凑 标准 宽屏 theme font width compact wide light dark",
    preferences:
      "Token 计数 上下文压缩策略 本地摘录 保留最近 记录 自动隔离 每次询问 始终携带 跨服务商上下文 context compression isolation",
    services: "协议 API Key 密钥 模型 连接 providers",
    shortcuts: "快捷键 冲突 快速提问 hotkey",
    about: "更新 日志 开源许可 官网 官方网站 GitHub updates licenses website",
    usage: "热力图 token tokens",
    trash: "删除 保留 retention",
    storage: "缓存 占用 cache",
    sync: "同步 云端 增量 WebDAV cloud sync",
    backup: "导入 导出 import export",
  };
  const entries = tabs.filter(([id, name]) =>
    (tr(name) + " " + name + " " + words[id])
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  const { providers, modal: page, jobs } = useApp();
  const directory = useDirectory();
  const [updating, sync] = useState(false);
  async function refreshNow() {
    sync(true);
    try {
      const n = await refresh(true);
      toast(tr("已更新 ") + n + tr(" 条模型记录"));
    } catch (e) {
      toast(String(e));
    } finally {
      sync(false);
    }
  }

  const [gate, ask] = useState<Gate | null>(null);
  const opening = useRef(false);
  async function openProvider(id?: string, preset?: string) {
    if (opening.current) return;
    if (Object.keys(jobs).length)
      return toast(tr("请在本次生成完成后修改服务商"));
    opening.current = true;
    try {
      const next = await invoke<Provider[] | null>("open_panel", {
        kind: "provider",
        id,
        preset,
      });
      if (!next) return;
      const before = get();
      if (JSON.stringify(before.providers) !== JSON.stringify(next)) {
        set({
          providers: next,
          selected: valid(next, before.selected),
          web:
            localStorage["web:" + modelKey(valid(next, before.selected))] !==
            "false",
        });
        toast(
          next.length < before.providers.length
            ? tr("已删除服务商")
            : tr("服务商已保存"),
        );
      }
      void loadCatalog().catch(() => {});
    } catch (e) {
      toast(String(e));
    } finally {
      opening.current = false;
    }
  }
  closer.current = () => {
    if (gate) ask(null);
    else modal(null);
  };
  return (
    <>
      <nav inert={!!gate}>
        <Dialog.Title>{tr("设置")}</Dialog.Title>
        <label className="settingSearch">
          <Search size={15} />
          <input
            placeholder={tr("搜索设置")}
            value={filter}
            onChange={(e) => filterBy(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && entries[0]) {
                modal(entries[0][0]);
                filterBy("");
              }
            }}
          />
        </label>
        {!entries.length && (
          <p className="captionText">{tr("没有匹配的设置")}</p>
        )}
        {entries.map(([id, name, Icon]) => (
          <button
            className={"item " + (page === id ? "sel" : "")}
            key={id}
            onClick={() => {
              filterBy("");
              modal(id);
            }}
          >
            <Icon size={18} />
            {tr(name)}{id==="about" && <UpdateDot/>}
          </button>
        ))}
      </nav>
      <section key={page} inert={!!gate}>
        {page === "sync" ? (
          <SyncPage />
        ) : page === "backup" ? (
          <Backup />
        ) : page === "usage" ? (
          <Usage />
        ) : page === "storage" ? (
          <Storage ask={ask} />
        ) : page === "trash" ? (
          <Trash ask={ask} />
        ) : page === "general" ||
          page === "appearance" ||
          page === "preferences" ? (
          <>
            <h2>{tr(tabs.find((t) => t[0] === page)![1])}</h2>
            <General page={page} />
            {page === "general" && <WindowsSettings />}
          </>
        ) : page === "about" ? (
          <About />
        ) : page === "shortcuts" ? (
          <Shortcuts />
        ) : (
          <>
            <h2>{tr("模型服务商")}</h2>
            <div className="catalogStatus">
              <small>
                {directory.time
                  ? tr("目录更新于 ") +
                    new Date(directory.time * 1000).toLocaleDateString()
                  : tr("内置模型目录")}
              </small>
              <button disabled={updating} onClick={refreshNow}>
                <RefreshCw className={updating ? "spin" : ""} size={13} />
                {tr("更新目录")}
              </button>
            </div>
            {providers.map((p) => (
              <button
                key={p.id}
                className="item service"
                onClick={() => openProvider(p.id)}
              >
                <span className="truncate">{p.name}</span>
                <span className="grow" />
                <small>
                  {p.models.length} {tr("个模型")}
                </small>
                <ChevronRight size={16} />
              </button>
            ))}
            <button className="item add" onClick={() => openProvider()}>
              <Plus size={18} />
              {tr("自定义服务商")}
            </button>
            <h3 className="official">{tr("官方服务商")}</h3>
            <div className="presetGrid">
              {Object.keys(presets).map((name) => (
                <button
                  key={name}
                  className="item preset"
                  onClick={() => openProvider(undefined, name)}
                >
                  <Logo name={name} />
                  {tr(name)}
                  <span className="grow" />
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      {gate && <Confirmation gate={gate} ask={ask} />}
    </>
  );
}
export function jump(id: string, i: number) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = document.getElementById(id + "-" + i);
      if (el) {
        el.scrollIntoView({ block: "center" });
        el.animate(
          [
            { backgroundColor: "var(--aqua)" },
            { backgroundColor: "transparent" },
          ],
          { duration: 1250 },
        );
      }
    }),
  );
}
function SearchBox({ saved }: { saved: boolean }) {
  const chats = useApp((s) => s.chats);
  const [q, search] = useState("");
  function highlight(text: string) {
    const query = q.trim(),
      i = text.toLowerCase().indexOf(query.toLowerCase());
    if (!query || i < 0) return text;
    return (
      <>
        {i > 16 ? "…" : ""}
        {text.slice(Math.max(0, i - 16), i)}
        <mark>{text.slice(i, i + query.length)}</mark>
        {text.slice(i + query.length)}
      </>
    );
  }
  const matches = (t: string) =>
    t.toLowerCase().includes(q.trim().toLowerCase());
  const hits = chats.flatMap((c) =>
    c.turns.flatMap((t, i) => {
      if (saved)
        return t.answers.flatMap((a, j) =>
          a.saved && matches(a.text) ? [{ c, i, j, line: a.text }] : [],
        );
      if (!q.trim() && i > 0) return [];
      const a = t.answers[t.index];
      return matches(t.prompt) || matches(a.text) || (!i && matches(c.title))
        ? [{ c, i, j: t.index, line: matches(t.prompt) ? t.prompt : a.text }]
        : [];
    }),
  );
  return (
    <>
      <Dialog.Title>{saved ? tr("收藏") : tr("搜索对话")}</Dialog.Title>
      <label className="query">
        <Search size={18} />
        <input
          autoFocus
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder={
            saved ? tr("搜索收藏的回答") : tr("搜索标题、问题或回答")
          }
        />
      </label>
      <div id="hits">
        {saved && <RemoteBookmarks query={q} />}
        {hits.map(({ c, i, j, line }) => (
          <button
            className="hit"
            key={c.id + "-" + i + "-" + j}
            onClick={() => {
              const t = c.turns[i];
              if (j !== t.index) {
                if (get().jobs[c.id]) return toast(tr("请等待生成完成"));
                updateTurn(c, i, { ...t, index: j });
              }
              openChat(c);
              jump(c.id, i);
            }}
          >
            {saved ? <Bookmark size={18} /> : <MessageCircle size={18} />}
            <span>
              <b>{highlight(c.title)}</b>
              <span>{highlight(line)}</span>
            </span>
          </button>
        ))}
        {!hits.length && (
          <div className="nothing">
            {q
              ? tr("没有找到匹配内容")
              : saved
                ? tr("还没有收藏的回答")
                : tr("还没有对话")}
          </div>
        )}
      </div>
    </>
  );
}
function Confirm({ chat, del }: { chat: Chat; del: boolean }) {
  const [title, rename] = useState(chat.title);
  function done() {
    if (del) void remove(chat);
    else if (title.trim()) {
      save({ ...chat, title: title.trim() });
      modal(null);
    }
  }
  return (
    <>
      <Dialog.Title>{del ? tr("移入回收站？") : tr("重命名对话")}</Dialog.Title>
      {del ? (
        <p>
          「{chat.title}
          {tr("」及其中的收藏和附件可在")}
          {retention()} {tr("天内恢复。")}
        </p>
      ) : (
        <input
          autoFocus
          value={title}
          onFocus={(e) => e.target.select()}
          onChange={(e) => rename(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) done();
          }}
        />
      )}
      <div className="confirmbar">
        <button onClick={() => modal(null)}>{tr("取消")}</button>
        <button
          onClick={done}
          className={"primary " + (del ? "destructive" : "")}
        >
          {del ? tr("删除") : tr("保存")}
        </button>
      </div>
    </>
  );
}
function Backup() {
  const generating = useApp((s) => Object.keys(s.jobs).length > 0);
  const [pass, setPass] = useState(""),
    [keys, setKeys] = useState(false),
    [attachments, includeFiles] = useState(true),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState<AnyValue | null>(null);
  async function go(exporting: boolean) {
    if (pass.length < 8) return toast(tr("请输入至少 8 位备份密码"));
    setBusy(true);
    try {
      const info = await invoke<any>("transfer", {
        export: exporting,
        password: pass,
        keys,
        attachments,
      });
      if (info && !exporting) setConfirm(info);
      else if (info) toast(tr("备份已导出"));
    } catch (e) {
      toast(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="backupPage">
      <h2>{tr("数据备份与恢复")}</h2>
      <p className="sub">
        {tr("备份包含服务商、对话、回收站、回答版本和附件，使用密码加密。")}
      </p>
      <label className="formline">
        {tr("备份密码")}
        <input
          type="password"
          autoComplete="new-password"
          placeholder={tr("至少 8 位")}
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />
      </label>
      <div className="item">
        <span>{tr("包含图片与附件")}</span>
        <span className="grow" />
        <Toggle
          label={tr("包含图片与附件")}
          value={attachments}
          onChange={includeFiles}
        />
      </div>
      <div className="item">
        <span className="truncate">{tr("包含 API Key")}</span>
        <span className="grow" />
        <Toggle label={tr("包含 API Key")} value={keys} onChange={setKeys} />
      </div>
      <div className="backupActions">
        <button disabled={busy} onClick={() => go(true)}>
          {tr("导出加密备份")}
        </button>
        <button
          disabled={busy || generating}
          data-tip={generating ? tr("请等待生成结束再恢复备份") : undefined}
          onClick={() => go(false)}
        >
          {tr("从文件恢复")}
        </button>
      </div>
      <p className="captionText">
        {tr(
          "关闭「包含 API Key」后，恢复服务商时需要重新填写密钥。备份密码不会保存到本机。",
        )}
      </p>
      {confirm && (
        <div className="guard">
          <div className="confirm">
            <h2>{tr("确认恢复备份？")}</h2>
            <p>
              {tr("发现")}
              {confirm.chats} {tr("个对话、")}
              {confirm.providers} {tr("个服务商和")} {confirm.media}{" "}
              {tr("个附件。恢复后会追加到当前数据。")}
            </p>
            <div className="confirmbar">
              <button
                onClick={async () => {
                  await invoke("finish_import", { apply: false });
                  setConfirm(null);
                }}
              >
                {tr("取消")}
              </button>
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await invoke("finish_import", { apply: true });
                    setConfirm(null);
                    await init();
                    toast(tr("已恢复备份"));
                  } catch (e) {
                    toast(String(e));
                  }
                }}
              >
                {tr("确认恢复")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export function Modals() {
  const mode = useApp((s) => s.modal),
    target = useApp((s) => s.target);
  const closer = useRef<(escape?: boolean) => void>(() => modal(null));
  if (!mode) return null;
  const search = mode === "search" || mode === "saved",
    sure = mode === "rename" || mode === "delete";
  function close() {
    if (search || sure) modal(null);
    else closer.current();
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay id="shade">
          <Dialog.Content
            id="modal"
            aria-describedby={undefined}
            className={search ? "searchbox" : sure ? "confirm" : "settings"}
            onEscapeKeyDown={(e) => {
              if (mode === "about") {
                e.preventDefault();
                closer.current(true);
              }
            }}
            onOpenAutoFocus={(e) => {
              if (document.activeElement?.tagName === "INPUT")
                e.preventDefault();
            }}
          >
            {search ? (
              <SearchBox saved={mode === "saved"} />
            ) : sure && target ? (
              <Confirm chat={target} del={mode === "delete"} />
            ) : (
              <Settings closer={closer} />
            )}
            <button
              className="ib close"
              onClick={close}
              aria-label={tr("关闭")}
            >
              <X size={18} />
            </button>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
