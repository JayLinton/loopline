import { ResizeGutter, usePanelWindow } from "./PanelFrame";
import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen, emitTo } from "@tauri-apps/api/event";
import {
  ArrowUp,
  ArrowUpRight,
  X,
  Square,
  RotateCcw,
  ChevronDown,
} from "lucide-react";
import {
  useApp,
  get,
  set,
  toast,
  openChat,
  defaultChoice,
  modelKey,
  stop,
  run,
  nickname,
  type Provider,
  type Chat,
} from "./store";
import { meta, loadCatalog } from "./catalog";
import { Toggle } from "./Settings";
import { tr, english, syncLanguage } from "./i18n";

const defaults = {
  fresh: "Ctrl+Shift+O",
  search: "Ctrl+K",
  attach: "Ctrl+U",
  find: "Ctrl+F",
  rail: "Ctrl+B",
  settings: "Ctrl+,",
  send: "Enter",
  newline: "Shift+Enter",
  quick: "Ctrl+Alt+Space",
};
type Action = keyof typeof defaults;
const labels: Record<Action, string> = {
  fresh: "新建对话",
  search: "搜索对话",
  attach: "添加附件",
  find: "对话内查找",
  rail: "切换侧栏",
  settings: "打开设置",
  send: "发送消息",
  newline: "换行",
  quick: "快速提问",
};
export let keys = {
  ...defaults,
  ...JSON.parse(localStorage.keys || "{}"),
} as typeof defaults;
export function shortcut(e: KeyboardEvent) {
  const k =
    e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (
    e.isComposing ||
    e.metaKey ||
    ["Control", "Shift", "Alt", "Meta", "Dead", "Process"].includes(k)
  )
    return "";
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", k]
    .filter(Boolean)
    .join("+");
}
const enabled = (k: string) =>
  k === "globalQuick"
    ? localStorage[k] !== "false"
    : localStorage[k] === "true";
const globalKey = (v = keys.quick) => (enabled("globalQuick") ? v : "");
export function startDesktop() {
  invoke("desktop_options", {
    tray: enabled("tray"),
    top: enabled("topWindow"),
    key: globalKey(),
    english,
  }).catch((e) => toast(String(e)));
  const add = async (id: string, jump: boolean) => {
    if (!id) return;
    const chat = await invoke<Chat>("quick_chat", { id });
    if (!chat) return;
    if (
      !get().chats.some((c) => c.id === id) &&
      !get().trash.some((c) => c.id === id)
    )
      set({ chats: [chat, ...get().chats] });
    if (jump) openChat(get().chats.find((c) => c.id === id));
  };
  void listen<string>("quick-chat", (e) => add(e.payload, true));
  void listen<string>("quick-saved", (e) => add(e.payload, false));
}
export function Shortcuts() {
  const [target, record] = useState<Action | null>(null),
    [error, fail] = useState("");
  const [busy, pending] = useState(false);
  async function update(next: typeof keys) {
    pending(true);
    try {
      if (next.quick !== keys.quick)
        await invoke("desktop_options", { key: globalKey(next.quick) });
      localStorage.keys = JSON.stringify(next);
      keys = next;
      record(null);
      fail("");
      set({ toast: "" });
    } catch (e) {
      fail(tr(String(e)));
    } finally {
      pending(false);
    }
  }
  function capture(e: React.KeyboardEvent, k: Action) {
    if (target !== k) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      record(null);
      return;
    }
    const v = shortcut(e.nativeEvent);
    if (!v) return;
    if (
      !/^(Ctrl\+|Alt\+|Shift\+)*(Enter|Space|[A-Z0-9,]|F(?:[1-9]|1[0-2]))$/.test(
        v,
      ) ||
      (!e.ctrlKey &&
        !e.altKey &&
        !/^F\d+$/.test(v) &&
        !((k === "send" || k === "newline") && e.key === "Enter")) ||
      [
        "Ctrl+C",
        "Ctrl+V",
        "Ctrl+X",
        "Ctrl+A",
        "Ctrl+Z",
        "Ctrl+Y",
        "Alt+F4",
        "Ctrl+R",
        "Ctrl+W",
        "Ctrl+T",
      ].includes(v)
    )
      return fail(tr("请使用未被系统或编辑功能占用的组合键"));
    const conflict = (Object.keys(keys) as Action[]).find(
      (a) => a !== k && keys[a] === v,
    );
    if (conflict) return fail(tr("快捷键冲突") + " · " + tr(labels[conflict]));
    void update({ ...keys, [k]: v });
  }
  return (
    <>
      <h2>
        {tr("键盘快捷键")}
        <span className="grow" />
        <button
          disabled={busy}
          className="choice"
          onClick={() => update(defaults)}
        >
          <RotateCcw size={15} />
          {tr("恢复默认")}
        </button>
      </h2>
      <div className="keymap">
        {(Object.keys(keys) as Action[]).map((k) => (
          <div key={k}>
            {tr(labels[k])}
            <span className="grow" />
            <button
              className="keyBind"
              disabled={busy}
              onClick={() => {
                fail("");
                record(k);
              }}
              onBlur={() => record(null)}
              onKeyDown={(e) => capture(e, k)}
            >
              {target === k
                ? tr("按下组合键")
                : keys[k].split("+").map((v) => <kbd key={v}>{v}</kbd>)}
            </button>
          </div>
        ))}
      </div>
      <p className={error ? "error" : "captionText"}>
        {error ||
          tr("点击快捷键即可修改，按 Esc 取消。全局唤起可在通用设置中关闭。")}
      </p>
    </>
  );
}
export function WindowsSettings() {
  const [prefs, change] = useState<Record<string, boolean>>({
    tray: enabled("tray"),
    topWindow: enabled("topWindow"),
    globalQuick: enabled("globalQuick"),
  });
  const [busy, pending] = useState(false);
  useEffect(() => {
    invoke<boolean>("desktop_options")
      .then((startup) => change((v) => ({ ...v, startup })))
      .catch((e) => toast(String(e)));
  }, []);
  async function toggle(k: string, v: boolean) {
    if (busy) return;
    pending(true);
    try {
      const opt =
        k === "globalQuick"
          ? { key: v ? keys.quick : "" }
          : { [k === "topWindow" ? "top" : k]: v };
      const startup = await invoke<boolean>("desktop_options", {
        ...opt,
        english,
      });
      if (k !== "startup") localStorage[k] = String(v);
      change({ ...prefs, [k]: v, startup });
    } catch (e) {
      toast(String(e));
    } finally {
      pending(false);
    }
  }
  return (
    <>
      <h3 className="windowGroup">{tr("窗口行为")}</h3>
      {[
        ["tray", tr("关闭到托盘，保持后台运行")],
        ["startup", tr("开机自动启动")],
        ["topWindow", tr("主窗口置顶")],
        ["globalQuick", tr("全局快捷键唤起快速提问")],
      ].map(([k, label]) => (
        <div className="setting" key={k}>
          {tr(label)}
          <span className="grow" />
          <Toggle
            label={tr(label)}
            value={!!prefs[k]}
            onChange={(v) => toggle(k, v)}
          />
        </div>
      ))}
      <p className="captionText">
        {tr("快速提问")} · {keys.quick}
      </p>
    </>
  );
}
export function Quick() {
  usePanelWindow();
  const app = useApp(),
    input = useRef<HTMLTextAreaElement>(null);
  const [draft, write] = useState(""),
    [list, expand] = useState(false);
  const chat = app.chats.find((c) => c.id === app.active),
    live = !!app.jobs[app.active];
  const answer = chat?.turns.at(-1)?.answers.at(-1);
  const close = () => getCurrentWindow().close();
  const refresh = async () => {
    syncLanguage();
    keys = { ...defaults, ...JSON.parse(localStorage.keys || "{}") };
    const providers = await invoke<Provider[]>("quick_data");
    if (
      !providers.some(
        (p) =>
          p.id === get().selected.provider &&
          p.models.includes(get().selected.model),
      )
    )
      set({ providers, selected: defaultChoice(providers) });
    else set({ providers });
    input.current?.focus();
  };
  useEffect(() => {
    void loadCatalog().catch((e) => toast(String(e)));
    void refresh();
    const off = listen("ask-focus", refresh);
    return () => {
      void off.then((f) => f());
    };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") list ? expand(false) : close();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
    };
  }, [list]);
  async function submit() {
    if (live) return stop();
    if (!draft.trim() || !app.selected.model) return;
    const text = draft.trim();
    write("");
    expand(false);
    set({
      active: "",
      web: localStorage["web:" + modelKey(app.selected)] !== "false",
    });
    const response = run(text, false, undefined, [], get().isolated, true);
    const id = get().active;
    await response;
    await emitTo("main", "quick-saved", id);
  }
  return (
    <>
      <ResizeGutter />
      <div id="quick" className="panelWindow">
        <header data-tauri-drag-region>
          <img src="/assets/loopline.svg" width="26" />
          <b>Loopline</b>
          <span className="grow" data-tauri-drag-region />
          <button
            className="choice"
            disabled={live}
            onClick={() => expand(!list)}
          >
            {meta(
              app.providers.find((p) => p.id === app.selected.provider),
              app.selected.model,
            ).name ||
              nickname(app.selected.model) ||
              tr("选择模型")}
            <ChevronDown size={14} />
          </button>
          <button
            className="ib"
            aria-label={tr("在主窗口打开")}
            data-tip={tr("在主窗口打开")}
            onClick={async () => {
              await invoke("show_main", {
                chat: live ? null : app.active || null,
              });
              close();
            }}
            disabled={live}
          >
            <ArrowUpRight size={18} />
          </button>
          <button className="ib" aria-label={tr("关闭窗口")} onClick={close}>
            <X size={17} />
          </button>
        </header>
        {list && (
          <div className="quickList">
            {app.providers.map((p) => (
              <section key={p.id}>
                <small>{p.name}</small>
                {p.models.map((model) => (
                  <button
                    key={model}
                    className="item"
                    onClick={() => {
                      set({ selected: { provider: p.id, model } });
                      expand(false);
                    }}
                  >
                    {meta(p, model).name || nickname(model)}
                  </button>
                ))}
              </section>
            ))}
          </div>
        )}
        <div className="quickBody">
          {!app.providers.length ? (
            tr("请先在主窗口添加服务商")
          ) : chat ? (
            <>
              <small>{chat.title}</small>
              <p>
                {answer?.text ||
                  answer?.thought ||
                  (live ? tr("正在生成…") : "")}
              </p>
              <span className="error">{answer?.error}</span>
            </>
          ) : (
            <b>{tr("快速提问")}</b>
          )}
        </div>
        <div className="quickBar">
          <textarea
            ref={input}
            placeholder={tr("每次提问开启独立对话")}
            value={draft}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (shortcut(e.nativeEvent) === keys.newline) {
                e.preventDefault();
                document.execCommand("insertText", false, "\n");
              } else if (shortcut(e.nativeEvent) === keys.send && !live) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <button
            className="ib"
            disabled={!live && (!app.selected.model || !draft.trim())}
            onClick={submit}
          >
            {live ? <Square size={15} /> : <ArrowUp size={20} />}
          </button>
        </div>
        {app.toast && <div id="toast">{app.toast}</div>}
      </div>
    </>
  );
}
