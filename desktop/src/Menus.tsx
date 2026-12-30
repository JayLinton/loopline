import { tr } from "./i18n";
import { keys } from "./Desktop";
import { get, batchRemove } from "./store";
import { ListChecks, LoaderCircle, Zap, X } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { meta } from "./catalog";
import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  type ReactNode,
} from "react";
import {
  Check,
  ChevronDown,
  Search,
  PanelLeft,
  SquarePen,
  Bookmark,
  Cog,
  Sun,
  Moon,
  Ellipsis,
  Pin,
  Pencil,
  Trash2,
  GitBranch,
  Globe,
  FileText,
  ScanLine,
  Undo2,
  Boxes,
} from "lucide-react";
import {
  useApp,
  set,
  modal,
  openChat,
  nickname,
  save,
  select,
  branch,
  current,
  setContext,
  historyFor,
  type Chat,
} from "./store";
import { Logo, Toggle } from "./Settings";
import { motion } from "motion/react";
export type Menu = {
  kind: "model" | "options" | "tools";
  anchor: DOMRect;
  chat?: Chat;
};
export type Pop = (
  kind: Menu["kind"],
  el: HTMLElement,
  chat?: Chat,
  point?: DOMRect,
) => void;
function useMenuChat(target?: Chat) {
  return useApp((s) => s.chats.find((c) => c.id === target?.id));
}
export function MenuView({
  menu,
  close,
  attach,
}: {
  menu: Menu;
  close: () => void;
  attach: () => void;
}) {
  const { providers, selected, web, jobs } = useApp();
  const provider = providers.find((p) => p.id === selected.provider);
  const { kind, anchor: a } = menu;
  const chat = useMenuChat(menu.chat);
  const active = useApp(current);
  const ref = useRef<HTMLDivElement>(null);
  const [q, search] = useState("");
  const [extra, expand] = useState("");
  const [folded, fold] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.left =
      Math.max(8, Math.min(a.left, innerWidth - el.offsetWidth - 12)) + "px";
    const below = innerHeight - a.bottom - 18,
      above = a.top - 18;
    const preferUp = kind === "tools";
    const up = preferUp
      ? above >= el.offsetHeight || above > below
      : below < el.offsetHeight && above > below;
    el.style.maxHeight = Math.max(90, up ? above : below) + "px";
    el.style.transformOrigin = up ? "bottom left" : "top left";
    el.style.top =
      Math.max(8, up ? a.top - el.offsetHeight - 8 : a.bottom + 7) + "px";
  });
  useEffect(() => {
    const click = (e: PointerEvent) => {
      if (
        !ref.current?.contains(e.target as Node) &&
        !(e.target as Element).closest("[data-popup]")
      )
        close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", click);
    window.addEventListener("keydown", esc);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", click);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("resize", close);
    };
  }, [close]);
  function item(
    icon: ReactNode,
    label: string,
    fn: () => void,
    danger = false,
  ) {
    return (
      <button
        className={"item " + (danger ? "danger" : "")}
        onClick={() => {
          close();
          fn();
        }}
      >
        {icon}
        {label}
      </button>
    );
  }
  const supportsWeb = meta(provider, selected.model).search;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, y: kind === "model" ? -5 : 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      id="pop"
      ref={ref}
      className={kind === "model" ? "modelmenu" : ""}
    >
      {kind === "model" ? (
        <>
          <label className="query">
            <Search size={16} />
            <input
              placeholder={tr("搜索模型")}
              autoFocus
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div id="modelList">
            {providers.map((p) => {
              const current = p.id === selected.provider,
                show = q !== "" || (current ? !folded : extra === p.id);
              const options = p.models.filter((m) =>
                (p.name + " " + m + " " + (meta(p, m).name || nickname(m)))
                  .toLowerCase()
                  .includes(q.toLowerCase()),
              );
              return (
                options.length > 0 && (
                  <div key={p.id}>
                    <button
                      className="provider"
                      aria-expanded={show}
                      onClick={() =>
                        current ? fold(!folded) : expand(show ? "" : p.id)
                      }
                    >
                      <span className="truncate">{p.name}</span>
                      <ChevronDown className="ic" size={15} />
                    </button>
                    {show &&
                      options.map((m) => (
                        <button
                          key={m}
                          data-tip={m}
                          className={
                            "item " +
                            (current && selected.model === m ? "selected" : "")
                          }
                          onClick={() => {
                            select({ provider: p.id, model: m });
                            close();
                          }}
                        >
                          <Logo name={m} />
                          <span className="truncate">
                            {meta(p, m).name || nickname(m)}
                          </span>
                          {current && selected.model === m && (
                            <Check className="ic" size={16} />
                          )}
                        </button>
                      ))}
                  </div>
                )
              );
            })}
          </div>
          {q &&
            !providers.some((p) =>
              p.models.some((m) =>
                (p.name + " " + m + " " + (meta(p, m).name || nickname(m)))
                  .toLowerCase()
                  .includes(q.toLowerCase()),
              ),
            ) && <div className="nothing">{tr("没有匹配的模型")}</div>}
          {item(<Boxes size={17} />, tr("管理服务商"), () => modal("services"))}
        </>
      ) : kind === "tools" ? (
        <>
          <button
            className="item"
            onClick={() => {
              close();
              attach();
            }}
          >
            <FileText size={17} />
            {tr("添加图片、PDF 或文本")}
            <span className="grow" />
            <kbd>{keys.attach}</kbd>
          </button>
          {provider && (
            <div className="item">
              <Globe size={17} />
              {tr("联网搜索")}
              <span className="grow" />
              {supportsWeb ? (
                <Toggle
                  label={tr("联网搜索")}
                  value={web}
                  onChange={(v) => {
                    localStorage[
                      "web:" + selected.provider + "/" + selected.model
                    ] = String(v);
                    set({ web: v });
                  }}
                />
              ) : (
                <button
                  className="switch"
                  role="switch"
                  disabled
                  aria-checked={false}
                  aria-label={tr("当前模型或接口未启用原生联网")}
                  data-tip={tr("当前模型或接口未启用原生联网")}
                >
                  <i />
                </button>
              )}
            </div>
          )}
          {active && !jobs[active.id] && (
            <>
              <div className="contextHint">
                {tr("当前上下文 ·")}
                {historyFor(active).length} {tr("轮")}
              </div>
              {active.contextFrom !== active.turns.length &&
                item(<ScanLine size={17} />, tr("清除上下文"), () =>
                  setContext(active.turns.length),
                )}
              {!!active.contextFrom &&
                item(<Undo2 size={17} />, tr("恢复全部上下文"), () =>
                  setContext(0),
                )}
            </>
          )}
        </>
      ) : (
        chat && (
          <>
            {item(
              <Pin size={16} />,
              chat.pin ? tr("取消置顶") : tr("置顶"),
              () => save({ ...chat, pin: !chat.pin }),
            )}
            {item(<Pencil size={16} />, tr("重命名"), () =>
              modal("rename", chat),
            )}
            {!jobs[chat.id] &&
              item(<GitBranch size={16} />, tr("创建分支"), () =>
                branch(chat, chat.turns.length - 1),
              )}
            {item(<ListChecks size={16} />, tr("批量选择"), () =>
              set({ batch: [chat.id] }),
            )}
            {!jobs[chat.id] &&
              item(
                <Trash2 size={16} />,
                tr("删除对话"),
                () => modal("delete", chat),
                true,
              )}
          </>
        )
      )}
    </motion.div>
  );
}
function group(c: Chat) {
  if (c.pin) return "置顶";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (c.updated >= +today) return "今天";
  today.setDate(today.getDate() - 1);
  if (c.updated >= +today) return "昨天";
  today.setDate(today.getDate() - 6);
  return c.updated >= +today ? "过去 7 天" : "更早";
}
export function Sidebar({
  fold,
  pop,
  dark,
  newChat,
}: {
  fold: () => void;
  pop: Pop;
  dark: boolean;
  newChat: () => void;
}) {
  const { chats, active, jobs, batch } = useApp();
  useLayoutEffect(() => {
    const w = Number(localStorage.rail);
    if (w >= 205 && w <= 370)
      document.getElementById("layout")?.style.setProperty("--rail", w + "px");
  }, []);
  const [confirm, confirming] = useState(false);
  const [over, overRow] = useState("");
  const toggle = (id: string) => {
    confirming(false);
    set({
      batch: batch?.includes(id)
        ? batch.filter((v) => v !== id)
        : [...(batch || []), id],
    });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        set({ batch: null });
        confirming(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const [collapsed, collapse] = useState<string[]>([]);
  return (
    <aside id="sidebar">
      <header data-tauri-drag-region>
        <img src="/assets/loopline.svg" alt="" width="37" />
        <strong>Loopline</strong>
        <span className="grow" data-tauri-drag-region />
        <button
          className="ib"
          aria-label={tr("收起侧栏")}
          data-tip={tr("收起侧栏")}
          onClick={fold}
        >
          <PanelLeft size={19} />
        </button>
      </header>
      <nav className="tools">
        <button onClick={newChat}>
          <SquarePen size={19} />
          {tr("新建对话")}
          <kbd>{keys.fresh}</kbd>
        </button>
        <button onClick={() => modal("search")}>
          <Search size={19} />
          {tr("搜索对话")}
          <kbd>{keys.search}</kbd>
        </button>
        <button onClick={() => modal("saved")}>
          <Bookmark size={19} />
          {tr("收藏")}
        </button>
      </nav>
      {batch && (
        <div className="batchbar">
          <button
            aria-label={tr("全选")}
            data-tip={tr("全选")}
            onClick={() => {
              confirming(false);
              set({
                batch:
                  batch.length === chats.length ? [] : chats.map((c) => c.id),
              });
            }}
          >
            <ListChecks size={16} /> {batch.length}
          </button>
          <button
            aria-label={tr("置顶")}
            data-tip={tr("置顶")}
            disabled={!batch.length}
            onClick={() => {
              chats
                .filter((c) => batch.includes(c.id))
                .forEach((c) => save({ ...c, pin: true }));
              set({ batch: null });
            }}
          >
            <Pin size={15} />
          </button>
          <button
            className="danger"
            disabled={!batch.length}
            aria-label={tr("移入回收站")}
            data-tip={tr("移入回收站")}
            onClick={() => {
              if (confirm) {
                confirming(false);
                void batchRemove(batch);
              } else confirming(true);
            }}
          >
            {confirm ? tr("确认删除") : <Trash2 size={15} />}
          </button>
          <button
            aria-label={tr("取消")}
            data-tip={tr("取消")}
            onClick={() => {
              set({ batch: null });
              confirming(false);
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <section id="history">
        {["置顶", "今天", "昨天", "过去 7 天", "更早"].map((label) => {
          const list = chats
            .filter((c) => group(c) === label)
            .sort((a, b) => (b.rank ?? b.updated) - (a.rank ?? a.updated));
          const closed = collapsed.includes(label);
          return (
            !!list.length && (
              <div key={label} className="group">
                <button
                  className="groupname"
                  aria-expanded={!closed}
                  onClick={() =>
                    collapse(
                      closed
                        ? collapsed.filter((x) => x !== label)
                        : [...collapsed, label],
                    )
                  }
                >
                  {tr(label)}
                  <ChevronDown size={13} className="ic" />
                </button>
                {!closed &&
                  list.map((c) => (
                    <div
                      key={c.id}
                      draggable={!batch && !jobs[c.id]}
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          "application/x-loopline-chat",
                          c.id,
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => {
                        if (
                          e.dataTransfer.types.includes(
                            "application/x-loopline-chat",
                          )
                        ) {
                          e.preventDefault();
                          overRow(c.id);
                        }
                      }}
                      onDragEnd={() => overRow("")}
                      onDrop={(e) => {
                        e.preventDefault();
                        overRow("");
                        const id = e.dataTransfer.getData(
                            "application/x-loopline-chat",
                          ),
                          src = get().chats.find((x) => x.id === id);
                        if (!src || src === c) return;
                        if (
                          group(src) !== label &&
                          label !== "置顶" &&
                          !src.pin
                        )
                          return;
                        const next = list.filter((x) => x.id !== id),
                          at = list.indexOf(c);
                        next.splice(at, 0, { ...src, pin: !!c.pin });
                        const now = Date.now();
                        next.forEach((x, i) => save({ ...x, rank: now - i }));
                      }}
                      className={
                        "row " +
                        (over === c.id ? "over " : "") +
                        ((batch ? batch.includes(c.id) : active === c.id)
                          ? "chosen"
                          : "")
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        pop(
                          "options",
                          e.currentTarget.lastElementChild as HTMLElement,
                          c,
                          new DOMRect(e.clientX, e.clientY, 0, 0),
                        );
                      }}
                    >
                      <button
                        className="chatTitle"
                        onClick={(e) =>
                          batch || e.ctrlKey ? toggle(c.id) : openChat(c)
                        }
                      >
                        {batch && (
                          <i className="checkChat">
                            {batch.includes(c.id) && <Check size={12} />}
                          </i>
                        )}
                        {jobs[c.id] ? (
                          <LoaderCircle size={14} className="spin" />
                        ) : c.unread ? (
                          <i className="unread" />
                        ) : null}
                        <span>{c.title}</span>
                      </button>
                      <button
                        className="ib"
                        aria-label={tr("对话选项")}
                        data-tip={tr("对话选项")}
                        data-popup
                        onClick={(e) => pop("options", e.currentTarget, c)}
                      >
                        <Ellipsis size={17} />
                      </button>
                    </div>
                  ))}
              </div>
            )
          );
        })}
      </section>
      <div id="bottom">
        <button
          data-tip={tr("设置 · ") + keys.settings}
          onClick={() => modal("general")}
        >
          <Cog size={19} />
          {tr("设置")}
        </button>
        <button
          aria-label={tr("快速提问 · ") + keys.quick}
          data-tip={tr("快速提问 · ") + keys.quick}
          className="ib quickBtn"
          onClick={() => void invoke("quick")}
        >
          <Zap size={17} />
        </button>
        <button
          id="theme"
          className="ib"
          aria-label={dark ? tr("切换至浅色模式") : tr("切换至深色模式")}
          data-tip={dark ? tr("切换至浅色模式") : tr("切换至深色模式")}
          onClick={() => {
            localStorage.theme = dark ? "light" : "dark";
            set({ theme: localStorage.theme });
          }}
        >
          {dark ? <Sun size={19} /> : <Moon size={19} />}
        </button>
      </div>
      <div
        id="split"
        role="separator"
        aria-label={tr("侧栏宽度")}
        onDoubleClick={() => {
          localStorage.removeItem("rail");
          document.getElementById("layout")?.style.removeProperty("--rail");
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            const width = Math.max(
              205,
              Math.min(370, e.clientX, innerWidth * 0.32),
            );
            localStorage.rail = String(width);
            document
              .getElementById("layout")!
              .style.setProperty("--rail", width + "px");
          }
        }}
      />
    </aside>
  );
}
