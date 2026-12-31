import { tr } from "./i18n";
import "./hints";
import { Brand } from "./Brand";
import { afterSync, scheduleSync } from "./Sync";
import { Quick, keys, shortcut, startDesktop } from "./Desktop";
import { MessageMenu, Expanded, ImageEditor } from "./Editors";

import { invoke } from "@tauri-apps/api/core";
import { meta, catalog } from "./catalog";
import { Files, draftsFiles, readMedia, type FileRef } from "./Files";
import { createRoot } from "react-dom/client";
import {
  useEffect,
  useState,
  useRef,
  useCallback,
  useLayoutEffect,
  lazy,
  memo,
  Suspense,
  type ReactNode,
} from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Maximize2,
  ArrowUp,
  ArrowDown,
  PanelLeft,
  SquarePen,
  Search,
  Ellipsis,
  Plus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  RotateCw,
  GitBranch,
  Pencil,
  Copy,
  ListTree,
  X,
  Square,
  Layers,
  Archive,
  Paperclip,
  ScanLine,
} from "lucide-react";
import {
  useApp,
  sameSource,
  sourceOf,
  contextRatio,
  init,
  modal,
  set,
  get,
  copy,
  toast,
  current,
  picked,
  nickname,
  modelKey,
  run,
  stop,
  uid,
  save,
  branch,
  openChat,
  updateTurn,
  setContext,
  outgoing,
  waitForWrites,
  purgeExpired,
  estimate,
  type Turn,
} from "./store";
import { applyWallpaper } from "./Wallpaper";
import { Changes, startupUpdates } from "./About";
import { PanelFrame, usePanelWindow, useMaximizedClass } from "./PanelFrame";
import { Logo, Modals, jump, ProviderWindow } from "./Settings";
import { Sidebar, MenuView, type Menu, type Pop } from "./Menus";
import "./base.css";
import "./desktop.css";
import "./surfaces.css";
import "./management.css";
import "./about.css";
import { EffortControl } from "./EffortControl";
const Markdown = lazy(() => import("./Markdown"));
const win = getCurrentWindow();
function Caption() {
  useMaximizedClass();
  return (
    <div className="caption">
      {[tr("最小化"), tr("最大化"), tr("关闭窗口")].map((s, i) => (
        <button
          key={s}
          id={["winMin", "winMax", "winClose"][i]}
          data-tip={s}
          aria-label={s}
          onClick={() =>
            [
              () => win.minimize(),
              () => win.toggleMaximize(),
              () => win.close(),
            ][i]()
          }
        >
          <span />
        </button>
      ))}
    </div>
  );
}
function icon(label: string, child: ReactNode, action: () => void, extra = "") {
  return (
    <button
      className={"ib " + extra}
      data-tip={label}
      aria-label={label}
      onClick={action}
    >
      {child}
    </button>
  );
}
const Message = memo(function Message({
  id,
  t,
  i,
  live,
  edit,
  retry,
  repeat,
}: {
  id: string;
  t: Turn;
  i: number;
  live: boolean;
  edit: (i: number) => void;
  retry: (i: number, resume?: boolean) => void;
  repeat: boolean;
}) {
  const from = useApp((s) => current(s)?.contextFrom);
  const tokens = useApp((s) => s.tokens),
    a = t.answers[t.index];
  catalog();
  const source = useApp((s) => s.providers.find((p) => p.id === a.provider));
  useApp((s) => s.language);
  const chat = () => current(get())!;
  const [context, menu] = useState<{
    x: number;
    y: number;
    user: boolean;
    selection: string;
  } | null>(null);
  function right(e: React.MouseEvent, user: boolean) {
    e.preventDefault();
    const sel = window.getSelection();
    menu({
      x: e.clientX,
      y: e.clientY,
      user,
      selection: e.currentTarget.contains(sel?.anchorNode || null)
        ? String(sel)
        : "",
    });
  }
  function move(delta: number) {
    updateTurn(chat(), i, { ...t, index: t.index + delta });
  }
  function star() {
    const answers = t.answers.slice();
    answers[t.index] = { ...a, saved: !a.saved };
    updateTurn(chat(), i, { ...t, answers });
  }
  return (
    <div id={id + "-" + i} className="pair">
      {from === i && i > 0 && (
        <button className="contextLine" onClick={() => setContext(0)}>
          {tr("上下文从这里开始 · 恢复全部")}
        </button>
      )}
      {context && (
        <MessageMenu
          point={context}
          close={() => menu(null)}
          actions={
            [
              ...(context.selection
                ? [
                    [tr("复制选中文字"), () => copy(context.selection)] as [
                      string,
                      () => void,
                    ],
                  ]
                : []),
              [tr("复制"), () => copy(context.user ? t.prompt : a.text)],
              ...(context.user
                ? [[tr("重新编辑"), () => edit(i)] as [string, () => void]]
                : ([
                    [tr("重新生成"), () => retry(i)],
                    [a.saved ? tr("取消收藏") : tr("收藏回答"), star],
                  ] as [string, () => void][])),
              [tr("从这里开始上下文"), () => setContext(i)],
              [tr("从此处创建分支"), () => branch(chat(), i)],
            ].filter(
              ([label]) => !live || String(label).startsWith(tr("复制")),
            ) as [string, () => void][]
          }
        />
      )}
      <article className="user" onContextMenu={(e) => right(e, true)}>
        <Files files={t.files} />
        {t.prompt && <div className="bubble">{t.prompt}</div>}
        <div className="userbar">
          {icon(tr("从这里开始上下文"), <ScanLine size={16} />, () =>
            setContext(i),
          )}
          {icon(tr("复制"), <Copy size={15} />, () => copy(t.prompt))}
          {!live && icon(tr("重新编辑"), <Pencil size={15} />, () => edit(i))}
        </div>
      </article>
      <article className="assistant" onContextMenu={(e) => right(e, false)}>
        <div className={"author"+(repeat?" sameModel":"")}>
          <Logo name={a.model} />
          {meta(source, a.model).name || nickname(a.model)}
        </div>
        {a.thought && (
          <details className="thought">
            <summary>
              <Logo name="loopline" size={17} />
              {live && !a.text ? tr("思考中") : tr("思考过程")}
              <ChevronRight className="ic" size={14} />
            </summary>
            <div className="reasonText">{a.thought}</div>
          </details>
        )}
        {a.text && (
          <div className="answer">
            <Suspense fallback={<div className="plain">{a.text}</div>}>
              <Markdown text={a.text} live={live} />
            </Suspense>
          </div>
        )}
        {a.error && <div className="replyIssue" role="status"><span>{a.error}</span>
          <button onClick={()=>retry(i,!!a.text)}>{tr(a.text?"继续生成":"重试")}</button></div>}
        {live ? (
          !a.text && (
            <div className="thinking">
              <svg
                width="32"
                height="32"
                viewBox="0 0 100 100"
                aria-label={tr("正在生成")}
              >
                <path
                  pathLength="100"
                  d="M10 73C30 62 64 29 64 17C64 5 45 12 34 31C11 72 39 99 69 71C87 54 88 32 73 46C49 69 49 117 93 62"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          )
        ) : (
          <div className="answerbar">
            {t.answers.length > 1 && (
              <div className="variants">
                {icon(tr("上一版"), <ChevronLeft size={15} />, () =>
                  move((t.index ? 0 : t.answers.length) - 1),
                )}
                {t.index + 1} / {t.answers.length}
                {icon(tr("下一版"), <ChevronRight size={15} />, () =>
                  move(
                    t.index + 1 === t.answers.length ? 1 - t.answers.length : 1,
                  ),
                )}
              </div>
            )}
            {a.text &&
              icon(tr("复制回答"), <Copy size={16} />, () => copy(a.text))}
            {icon(tr("重新生成"), <RotateCw size={16} />, () => retry(i))}
            {a.text &&
              icon(
                a.saved ? tr("取消收藏") : tr("收藏回答"),
                <Bookmark size={16} fill={a.saved ? "currentColor" : "none"} />,
                star,
                a.saved ? "saved" : "",
              )}
            {icon(tr("从此处创建分支"), <GitBranch size={16} />, () =>
              branch(chat(), i),
            )}
            <span className="grow" />
            {tokens && !!a.text && (
              <small
                data-tip={
                  a.tokens == null
                    ? tr("按文本估算")
                    : tr("服务商返回的输出 Token")
                }
              >
                {a.tokens ?? "≈ " + estimate(a.text + a.thought)} tokens
              </small>
            )}
          </div>
        )}
      </article>
    </div>
  );
});
const drafts = new Map<string, string>();
async function welcomeDraft() {
  const draft = await invoke<{ text: string; files: FileRef[] } | null>(
    "welcome_draft",
  );
  if (draft) {
    drafts.set("", draft.text);
    draftsFiles.set("", draft.files);
  }
}
const draftTimers = new Map<string, number>();
function scheduleDraft(id: string) {
  clearTimeout(draftTimers.get(id));
  draftTimers.set(
    id,
    window.setTimeout(() => storeDraft(id), 260),
  );
}
let pendingWelcome = Promise.resolve();
async function flushDrafts() {
  for (const id of draftTimers.keys()) storeDraft(id);
  await Promise.all([pendingWelcome, waitForWrites()]);
}
function storeDraft(id: string) {
  clearTimeout(draftTimers.get(id));
  draftTimers.delete(id);
  const draft = drafts.get(id) || "",
    draftFiles = draftsFiles.get(id) || [];
  if (!id) {
    pendingWelcome = pendingWelcome
      .then(() =>
        invoke<void>("welcome_draft", {
          value: { text: draft, files: draftFiles },
        }),
      )
      .catch((e) => toast(String(e)));
    return;
  }
  const chat = get().chats.find((c) => c.id === id);
  if (chat) save({ ...chat, draft, draftFiles });
}
function App() {
  catalog();
  const [expanded, expand] = useState(false);
  const [preview, editImage] = useState<{ file: FileRef; chat: string } | null>(
    null,
  );
  const [dragging, drag] = useState(false);
  const [files, setFiles] = useState<FileRef[]>([]);
  const [loadingFiles, loading] = useState(false);
  function updateFiles(next: FileRef[]) {
    if (editing === null) {
      draftsFiles.set(s.active, next);
      storeDraft(s.active);
    }
    setFiles(next);
  }
  async function attachFiles(list: File[]) {
    if (!list.length || loadingFiles) return;
    if (files.length + list.length > 6)
      return toast(tr("一次最多添加 6 个文件"));
    loading(true);
    const active = s.active;
    try {
      let appended = "";
      const next = [...files];
      for (const f of list) {
        if (
          f.type.startsWith("image/") ||
          /\.(pdf|png|jpg|jpeg|webp)$/i.test(f.name)
        ) {
          next.push(await readMedia(f));
        } else {
          if (f.size > 250000) throw Error(tr("文本文件最多 250 KB"));
          const text = new TextDecoder("utf-8", { fatal: true }).decode(
            await f.arrayBuffer(),
          );
          if (text.includes("\u0000")) throw Error(tr("仅支持 UTF-8 文本文件"));
          appended += "\n" + f.name + "\n" + text + "\n";
        }
      }
      if (active !== get().active)
        return toast(tr("已切换对话，请重新添加附件"));
      updateFiles(next);
      if (appended) change((input.current?.value || "") + appended);
      input.current?.focus();
    } catch (e) {
      toast(String(e));
    } finally {
      loading(false);
    }
  }
  const s = useApp(),
    c = current(s),
    p = picked(s),
    live = !!c && !!s.jobs[c.id];
  useEffect(() => {
    const timer = window.setInterval(purgeExpired, 3600000);
    return () => clearInterval(timer);
  }, []);
  useLayoutEffect(
    () =>
      document.documentElement.style.setProperty("--size", s.fontSize + "px"),
    [s.fontSize],
  );
  const [sys, system] = useState(
    matchMedia("(prefers-color-scheme:dark)").matches,
  );
  const dark = s.theme === "dark" || (s.theme === "auto" && sys);
  const [folded, fold] = useState(localStorage.folded === "true"),
    [outline, outlineOpen] = useState(false),
    [find, finding] = useState(false),
    [query, search] = useState(""),
    [match, at] = useState(0);
  useEffect(() => {
    localStorage.folded = String(folded);
  }, [folded]);
  const [menu, popup] = useState<Menu | null>(null),
    [bottom, pinned] = useState(true);
  const [draft, write] = useState(""),
    [editing, editAt] = useState<number | null>(null);
  const input = useRef<HTMLTextAreaElement>(null),
    file = useRef<HTMLInputElement>(null),
    reading = useRef<HTMLElement>(null),
    thread = useRef<HTMLDivElement>(null),
    stick = useRef(true);
  useLayoutEffect(() => {
    const dock = document.querySelector("main footer"),
      main = document.querySelector("main");
    if (!dock || !main || !c) return;
    const observer = new ResizeObserver(() =>
      main.style.setProperty("--dock", dock.clientHeight + "px"),
    );
    observer.observe(dock);
    return () => observer.disconnect();
  }, [c?.id]);
  const [permission, ask] = useState<null | {
    send: (isolate: boolean) => void;
    canIsolate: boolean;
  }>(null);
  const close = useCallback(() => popup(null), []);
  const pop: Pop = (kind, el, chat, point) =>
    popup(
      !point && menu?.kind === kind && menu.chat?.id === chat?.id
        ? null
        : { kind, anchor: point || el.getBoundingClientRect(), chat },
    );
  const model = s.selected.model;
  const steps = meta(p, model).steps;
  function latest() {
    stick.current = true;
    const el = reading.current;
    if (el) el.scrollTop = el.scrollHeight;
    pinned(true);
  }
  function fresh() {
    if (!get().active) {
      write("");
      drafts.delete("");
      draftsFiles.delete("");
      storeDraft("");
      setFiles([]);
      editAt(null);
    }
    openChat();
    close();
    input.current?.focus();
  }
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme:dark)"),
      change = () => system(mq.matches);
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        get().modal ||
        permission ||
        document.querySelector(".reader, .webLink, .lightbox, .effortPanel")
      )
        return;
      if (e.key === "Escape") {
        if (menu) close();
        else if (find) {
          finding(false);
          search("");
        } else outlineOpen(false);
      }
      const k = shortcut(e);
      if (
        !k ||
        e.defaultPrevented ||
        document.querySelector(".messageMenu,.editLayer")
      )
        return;
      if (k === keys.quick) {
        e.preventDefault();
        void invoke("quick");
        return;
      }
      if (k === keys.settings) {
        e.preventDefault();
        modal("general");
      }
      if (k === keys.attach) {
        e.preventDefault();
        close();
        file.current?.click();
      }
      if (k === keys.search) {
        e.preventDefault();
        modal("search");
      }
      if (k === keys.fresh) {
        e.preventDefault();
        fresh();
      }
      if (k === keys.find) {
        e.preventDefault();
        if (c) finding(true);
      }
      if (k === keys.rail) {
        e.preventDefault();
        fold((x) => !x);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useLayoutEffect(() => {
    if (c && !drafts.has(c.id)) {
      drafts.set(c.id, c.draft || "");
      draftsFiles.set(c.id, c.draftFiles || []);
    }
    write(drafts.get(s.active) || "");
    setFiles(draftsFiles.get(s.active) || []);
    editAt(null);
    expand(false);
    editImage(null);
    finding(false);
    search("");
    close();
    latest();
    input.current?.focus();
  }, [s.active, s.ready]);
  useLayoutEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = Math.min(145, box.scrollHeight) + "px";
  }, [draft, s.fontSize, folded, outline]);
  useLayoutEffect(() => {
    const el = thread.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (stick.current) latest();
    });
    ro.observe(el);
    ro.observe(reading.current!);
    return () => ro.disconnect();
  }, [s.ready]);
  const hits =
    query.trim() && c
      ? c.turns.flatMap((t, i) =>
          (t.prompt + " " + t.answers[t.index].text)
            .toLowerCase()
            .includes(query.trim().toLowerCase())
            ? [i]
            : [],
        )
      : [];
  function go(n: number) {
    if (c && hits.length) {
      const i = (n + hits.length) % hits.length;
      at(i);
      jump(c.id, hits[i]);
    }
  }
  useEffect(() => {
    if (query) go(0);
  }, [query]);
  useEffect(() => {
    if (!find || !query.trim() || !thread.current || !("highlights" in CSS))
      return;
    const root = thread.current;
    const pattern = new RegExp(
      query.trim().replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&"),
      "giu",
    );
    const paint = () => {
      const all = new Highlight(),
        active = new Highlight();
      for (const el of root.querySelectorAll(".bubble,.answer")) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          for (const found of node.textContent!.matchAll(pattern)) {
            const range = new Range();
            range.setStart(node, found.index);
            range.setEnd(node, found.index + found[0].length);
            (el.closest(".pair")?.id === c?.id + "-" + hits[match]
              ? active
              : all
            ).add(range);
          }
        }
      }
      CSS.highlights.set("results", all);
      CSS.highlights.set("match", active);
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      CSS.highlights.delete("results");
      CSS.highlights.delete("match");
    };
  }, [find, query, match, c?.id, hits.length]);
  function change(text: string) {
    if (editing === null) {
      drafts.set(get().active, text);
      scheduleDraft(get().active);
    }
    write(text);
  }
  const edit = useCallback((i: number) => {
    if (get().jobs[get().active]) return toast(tr("请先等待生成完成"));
    editAt(i);
    setFiles(current(get())!.turns[i].files || []);
    write(current(get())!.turns[i].prompt);
    input.current?.focus();
  }, []);
  const submit = useCallback(
    (retryAt?: number, resume = false) => {
      const state = get(),
        chat = current(state);
      if (state.jobs[state.active]) {
        toast(tr("请等待本次生成完成或先停止生成"));
        return;
      }
      if (!state.selected.model) {
        modal("services");
        return;
      }
      const prompt =
        retryAt !== undefined ? chat!.turns[retryAt].prompt : draft.trim();
      const attachments =
        retryAt !== undefined ? chat!.turns[retryAt].files || [] : files;
      if (loadingFiles || (!prompt && !attachments.length)) return;
      const caps = meta(picked(state), state.selected.model);
      const unsupported = attachments.find(
        (f) =>
          caps.input &&
          !caps.input.includes(
            f.mime === "application/pdf" ? "document" : "image",
          ),
      );
      const history = (isolate: boolean) =>
        outgoing(
          chat,
          retryAt ?? editing ?? chat?.turns.length,
          prompt,
          attachments,
          isolate,
        );
      if (unsupported)
        return toast(tr("当前模型未标记支持该附件，请切换模型或修改模型详情"));
      const reused = retryAt ?? editing;
      const changed =
        reused !== null &&
        (chat?.turns[reused].origin !== sourceOf(picked(state)) || (resume && chat?.turns[reused].answers[chat.turns[reused].index].origin !== sourceOf(picked(state))));
      if (changed && state.isolated)
        return toast(tr("跨服务商隔离中，请重新输入问题"));
      const destination = sourceOf(picked(state));
      const start = (isolate: boolean) => {
        if (
          history(isolate).some((t) =>
            t.files?.some(
              (f) =>
                caps.input &&
                !caps.input.includes(
                  f.mime === "application/pdf" ? "document" : "image",
                ),
            ),
          )
        )
          return toast(
            tr("当前模型未标记支持该附件，请切换模型或修改模型详情"),
          );
        if (
          destination !== sourceOf(picked(get())) ||
          get().active !== state.active
        )
          return toast(tr("目标已更改，请重新发送"));
        let origin = chat;
        const end = retryAt !== undefined ? retryAt + 1 : editing;
        if (chat && end !== null && end < chat.turns.length) {
          origin = {
            ...chat,
            id: uid(),
            title: chat.title + tr(" · 分支"),
            pin: false,
            turns: chat.turns.slice(0, end),
            contextFrom: Math.min(chat.contextFrom || 0, end),
          };
        }
        if (retryAt === undefined) {
          if (editing === null) {
            drafts.delete(state.active);
            draftsFiles.delete(state.active);
            clearTimeout(draftTimers.get(state.active));
            draftTimers.delete(state.active);
            if (!state.active) storeDraft("");
          }
          setFiles([]);
          write("");
          editAt(null);
        }
        latest();
        void run(prompt, retryAt !== undefined, origin, attachments, isolate, false, resume);
      };
      if (
        state.strict &&
        (changed || history(false).some((t) => !sameSource(t)))
      )
        ask({ send: start, canIsolate: !changed });
      else start(state.isolated);
    },
    [draft, editing, files, loadingFiles],
  );
  const submitRef = useRef(submit);
  useLayoutEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  const retry = useCallback((i: number, resume = false) => submitRef.current(i, resume), []);
  if (!s.ready)
    return (
      <>
        <div className="loading">
          <Brand/>
          {s.failure && (
            <>
              <p>{s.failure}</p>
              <button
                className="item"
                style={{ width: "auto" }}
                onClick={() => win.close()}
              >
                {tr("关闭窗口")}
              </button>
            </>
          )}
        </div>
        <Caption />
      </>
    );
  return (
    <>
      <div
        id="layout"
        data-width={s.width}
        inert={!!permission}
        className={(folded ? "folded " : "") + (!c ? "empty" : "")}
      >
        <Sidebar
          fold={() => fold(!folded)}
          pop={pop}
          dark={dark}
          newChat={fresh}
        />
        <main
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              drag(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) drag(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            drag(false);
            void attachFiles(Array.from(e.dataTransfer.files));
          }}
        >
          {dragging && (
            <div className="dropArea">
              <Paperclip size={26} />
              {tr("松开以添加附件")}
            </div>
          )}
          <header id="top" data-tauri-drag-region>
            <div id="mini">
              {icon(tr("展开侧栏"), <PanelLeft size={19} />, () => fold(false))}
              {icon(tr("新建对话"), <SquarePen size={19} />, fresh)}
            </div>
            <button
              id="model"
              aria-expanded={menu?.kind === "model"}
              data-popup
              data-tip={model || tr("添加服务商")}
              onClick={(e) =>
                p ? pop("model", e.currentTarget) : modal("services")
              }
            >
              {p ? <Logo name={model} size={23} /> : <Layers size={19} />}
              <span className="truncate">
                {model
                  ? meta(p, model).name || nickname(model)
                  : tr("添加服务商")}
              </span>
              <ChevronDown size={16} />
            </button>
            <span className="grow" data-tauri-drag-region />
            {c && (
              <div id="actions">
                {icon(tr("在对话中查找"), <Search size={19} />, () =>
                  finding(!find),
                )}
                {icon(
                  tr("对话目录"),
                  <ListTree size={19} />,
                  () => outlineOpen(!outline),
                  outline ? "on" : "",
                )}
                <button
                  className="ib"
                  data-popup
                  aria-label={tr("更多操作")}
                  data-tip={tr("更多操作")}
                  onClick={(e) => pop("options", e.currentTarget, c)}
                >
                  <Ellipsis size={19} />
                </button>
              </div>
            )}
          </header>
          {find && (
            <div id="find">
              <input
                autoFocus
                placeholder={tr("在对话中查找")}
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") go(match + 1);
                }}
              />
              <output>
                {hits.length ? match + 1 : 0} / {hits.length}
              </output>
              {icon(tr("上一个"), <ChevronLeft size={16} />, () =>
                go(match - 1),
              )}
              {icon(tr("下一个"), <ChevronRight size={16} />, () =>
                go(match + 1),
              )}
              {icon(tr("关闭查找"), <X size={16} />, () => {
                finding(false);
                search("");
              })}
            </div>
          )}
          <section
            id="reading"
            ref={reading}
            onScroll={(e) => {
              const box = e.currentTarget;
              stick.current =
                box.scrollHeight - box.scrollTop - box.clientHeight < 36;
              pinned(stick.current);
            }}
          >
            <div id="thread" className="measure" ref={thread}>
              {c?.turns.map((t, i) => (
                <Message
                  key={c.id + i}
                  id={c.id}
                  i={i}
                  t={t}
                  live={live && i === c.turns.length - 1}
                  edit={edit}
                  repeat={i>0 && (()=>{const p=c.turns[i-1],a=p.answers[p.index],b=t.answers[t.index];return a.model===b.model && a.provider===b.provider})()}
                  retry={retry}
                />
              ))}
            </div>
          </section>
          {!c && (
            <div id="welcome">
              <div className="welcomeBrand">
                <img src="/assets/loopline.svg" alt="" width="60" />
                <h1>Loopline</h1>
              </div>
              {!p && (
                <div className="firstSteps">
                  <h2>{tr("连接你的第一个模型")}</h2>
                  <p>{tr("选择服务商，填入 API Key，再获取并选择模型。")}</p>
                  <p>{tr("密钥在本机加密保存，模型费用由服务商收取。")}</p>
                  <button className="primary" onClick={() => modal("services")}>
                    {tr("选择服务商")}
                    <ChevronRight size={16} />
                  </button>
                  <div>
                    <button onClick={() => modal("backup")}>
                      <Archive size={15} />
                      {tr("从备份恢复")}
                    </button>
                    <button onClick={() => modal("sync")}>
                      {tr("从 WebDAV 同步")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <footer className={!c && !p ? "firstRun" : ""}>
            <div className="measure">
              {c && !bottom && (
                <button
                  id="latest"
                  data-tip={tr("回到最新消息")}
                  onClick={latest}
                >
                  <ArrowDown size={19} />
                </button>
              )}
              {c && !!c.contextFrom && c.contextFrom >= c.turns.length && (
                <button className="contextLine" onClick={() => setContext(0)}>
                  {tr("已清除上下文 · 恢复")}
                </button>
              )}
              {c && contextRatio(c, draft, files) >= 0.8 && (
                <div className="meterWarn">
                  {tr("上下文约")}
                  {Math.round(100 * contextRatio(c, draft, files))}%{" "}
                  {s.compression !== "off" &&
                  contextRatio(c, draft, files) >= 0.85
                    ? tr(" · 自动压缩")
                    : ""}
                </div>
              )}
              <div id="composer">
                <Files
                  files={files}
                  edit={(file) => editImage({ file, chat: s.active })}
                  remove={(id) => updateFiles(files.filter((f) => f.id !== id))}
                />
                {loadingFiles && <small>{tr("正在准备附件…")}</small>}
                {editing !== null && (
                  <div className="editline">
                    <Pencil size={16} />
                    <details className="editImpact"><summary>{tr("编辑后将创建新分支")} · {tr("保留原回答和后续对话")} ({Math.max(0,(c?.turns.length||0)-editing-1)})</summary>
                    {c?.turns.slice(editing).map((turn,n)=><p key={n}>{n===0?turn.answers[turn.index].text.slice(0,100):turn.prompt.slice(0,100)||tr("附件")}</p>)}
                    </details>
                    <span className="grow" />
                    {icon(tr("取消编辑"), <X size={16} />, () => {
                      editAt(null);
                      write(drafts.get(s.active) || "");
                      setFiles(draftsFiles.get(s.active) || []);
                    })}
                  </div>
                )}
                {(draft.length > 100 || draft.includes("\n")) && (
                  <button
                    className="ib expandDraft"
                    aria-label={tr("展开编辑")}
                    data-tip={tr("展开编辑")}
                    onClick={() => expand(true)}
                  >
                    <Maximize2 size={16} />
                  </button>
                )}
                <textarea
                  ref={input}
                  rows={1}
                  aria-label={tr("消息")}
                  placeholder={tr("有什么想聊的？")}
                  id="prompt"
                  onPaste={(e) => {
                    const imgs = Array.from(e.clipboardData.files).filter((f) =>
                      f.type.startsWith("image/"),
                    );
                    if (imgs.length) {
                      e.preventDefault();
                      void attachFiles(imgs);
                    }
                  }}
                  spellCheck={false}
                  value={draft}
                  onChange={(e) => change(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    const v = shortcut(e.nativeEvent);
                    if (v === keys.send) {
                      e.preventDefault();
                      submit();
                    } else if (v === keys.newline) {
                      e.preventDefault();
                      document.execCommand("insertText", false, "\n");
                    } else if (e.key === "Enter" && keys.send !== "Enter") {
                      return;
                    }
                  }}
                />
                <div className="bar">
                  <button
                    id="plus"
                    data-popup
                    data-tip={tr("附件与工具 · ") + keys.attach}
                    aria-label={tr("附件与工具")}
                    aria-expanded={menu?.kind === "tools"}
                    onClick={(e) => pop("tools", e.currentTarget)}
                  >
                    <Plus size={20} />
                  </button>
                  {steps.length > 1 && (
                    <EffortControl
                      key={modelKey(s.selected) + ":" + steps.join(",")}
                      model={modelKey(s.selected)}
                      steps={steps}
                    />
                  )}
                  <span className="grow" />
                  <button
                    id="send"
                    className={live ? "stop" : ""}
                    disabled={
                      !live &&
                      ((!draft.trim() && !files.length) || loadingFiles)
                    }
                    aria-label={live ? tr("停止生成") : tr("发送")}
                    onClick={() => (live ? stop() : submit())}
                  >
                    {live ? (
                      <Square size={14} fill="currentColor" />
                    ) : (
                      <ArrowUp size={20} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </footer>
        </main>
        {c && outline && (
          <aside id="outline">
            <header>
              <b>{tr("对话目录")}</b>
              <span className="grow" />
              {icon(tr("关闭目录"), <X size={16} />, () => outlineOpen(false))}
            </header>
            <h3>{c.title}</h3>
            {c.turns.map((t, i) => (
              <button key={i} className="line" onClick={() => jump(c.id, i)}>
                <small>{i + 1}</small>
                {t.prompt.slice(0, 76) || t.files?.[0]?.name}
              </button>
            ))}
          </aside>
        )}
      </div>
      <input
        ref={file}
        type="file"
        hidden
        multiple
        accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.csv,.json,.ts,.js,.py,.html,.xml,.css,.rs,.yaml,.log"
        onChange={(e) => {
          const list = Array.from(e.target.files || []);
          e.target.value = "";
          void attachFiles(list);
        }}
      />
      <Caption />
      {menu && !s.modal && (
        <MenuView
          key={menu.kind}
          menu={menu}
          close={close}
          attach={() => file.current?.click()}
        />
      )}
      <Modals />
      {expanded && (
        <Expanded
          text={draft}
          change={change}
          close={() => {
            expand(false);
            input.current?.focus();
          }}
        />
      )}
      {preview && preview.chat === s.active && (
        <ImageEditor
          file={preview.file}
          close={() => editImage(null)}
          apply={(item) => {
            if (preview.chat !== get().active) return;
            updateFiles(
              files.map((f) => (f.id === preview.file.id ? item : f)),
            );
            editImage(null);
          }}
        />
      )}
      {permission && (
        <div id="shade">
          <div id="modal" className="confirm">
            <h2>{tr("携带其他服务商的对话记录？")}</h2>
            <p>
              {tr("本次请求会把之前的问题、附件和回答一并发送给")}
              {p?.name}。
            </p>
            <div className="confirmbar">
              <button autoFocus onClick={() => ask(null)}>
                {tr("取消")}
              </button>
              {permission.canIsolate && (
                <button
                  onClick={() => {
                    ask(null);
                    permission.send(true);
                  }}
                >
                  {tr("本次隔离")}
                </button>
              )}
              <button
                className="primary"
                onClick={() => {
                  ask(null);
                  permission.send(false);
                }}
              >
                {tr("继续发送")}
              </button>
            </div>
          </div>
        </div>
      )}
      {s.toast && (
        <div id="toast" role="status">
          {s.toast}
        </div>
      )}
    </>
  );
}
const Licenses = lazy(() => import("./Licenses"));
function Panel() {
  usePanelWindow();
  if (win.label === "provider") return <ProviderWindow />;
  const history = win.label === "changes";
  return (
    <PanelFrame title={history ? tr("更新日志") : tr("开源许可")}>
      <div className="aboutBody">
        {history ? (
          <Changes />
        ) : (
          <Suspense fallback={null}>
            <Licenses />
          </Suspense>
        )}
      </div>
    </PanelFrame>
  );
}
function applyMenuMaterial() {
  document.documentElement.dataset.material = localStorage.menuMaterial || "glass";
}
applyMenuMaterial();
window.addEventListener("storage", (event) => {
  if (!event.key || event.key === "menuMaterial") applyMenuMaterial();
});
const root = createRoot(document.getElementById("root")!);
if (win.label === "main") {
  window.addEventListener("blur", () => void flushDrafts());
  void win.onCloseRequested(async (e) => {
    e.preventDefault();
    await flushDrafts();
    await invoke("finish_close");
  });
  startDesktop();
  void applyWallpaper();
  scheduleSync(flushDrafts);
  setTimeout(startupUpdates,12000);
  setInterval(startupUpdates,3600000);
  root.render(<App />);
  void Promise.all([welcomeDraft().catch(()=>{}),init()]).then(afterSync);
} else if (win.label === "quick") root.render(<Quick />);
else root.render(<Panel />);
import "./polish.css";
import "./finish.css";
