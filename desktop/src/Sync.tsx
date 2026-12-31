import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Cloud,
  RefreshCw,
  LockKeyhole,
  MessageSquare,
  Bookmark,
  SlidersHorizontal,
  Layers,
  KeyRound,
  CloudOff,
  CircleStop,
  CircleCheck,
  Unplug,
  Info,
} from "lucide-react";
import { get, useApp, toast, waitForWrites, copy, stopJob } from "./store";
import { Toggle } from "./Settings";
import { english, tr } from "./i18n";

const defaults = {
  url: "",
  user: "",
  password: "",
  secret: "",
  chats: true,
  favorites: true,
  providers: false,
  apiKeys: false,
  settings: false,
  last: 0,
};
type Config = typeof defaults;
function davError(e: unknown) {
  return String(e).split(" · ").map(tr).join(" · ");
}
const categories = [
  ["chats", "对话与附件", MessageSquare],
  ["favorites", "收藏", Bookmark],
  ["providers", "服务商配置", Layers],
  ["apiKeys", "同步 API Key", KeyRound],
  ["settings", "通用与阅读偏好", SlidersHorizontal],
] as const;
const fields = [
  ["url", "WebDAV 目录", "https://example.com/dav/"],
  ["user", "用户名", "WebDAV 账户"],
  ["password", "应用密码", "WebDAV 登录密码"],
  ["secret", "同步密码", "独立密码，至少 8 位"],
] as const;
type Result = {
  last: number;
  settings: Record<string, string | null>;
  pushed: number;
  pulled: number;
  conflicts?: number;
  token?: string;
};
export function SyncPage() {
  const [d, edit] = useState(defaults),
    [busy, working] = useState(false),
    [testing, setTesting] = useState(false),
    [tested, setTested] = useState(false),
    [result, report] = useState<Result | null>(null),
    [error, fail] = useState("");
  const jobs = useApp((s) => s.jobs);
  const chats = useApp((s) => s.chats);
  const active = Object.values(jobs);
  const [loading, setLoading] = useState(true);
  const [connected, remember] = useState<Config | null>(null);
  const same =
    connected &&
    connected.url.trim().replace(/\/?$/, "/") ===
      d.url.trim().replace(/\/?$/, "/") &&
    connected.user === d.user;
  const issue = !validFolder(d.url)
    ? "请填写 HTTPS WebDAV 目录地址"
    : ((!same || d.secret) && Array.from(d.secret).length < 8) ||
        (d.secret && d.secret === d.password)
      ? "请使用独立的同步密码，至少 8 位"
      : !categories.some(([key]) => d[key])
        ? "请至少选择一项同步内容"
        : "";
  useEffect(() => {
    let open = true;
    invoke<Config | null>("dav_info", { disconnect: false })
      .then((c) => {
        if (open && c) {
          edit(c);
          remember(c);
        }
      })
      .catch((e) => fail(tr(String(e))))
      .finally(() => {
        if (open) setLoading(false);
      });
    return () => {
      open = false;
    };
  }, []);
  function patch(v: Partial<Config>) {
    if ("url" in v || "user" in v || "password" in v) setTested(false);
    if ("url" in v || "user" in v || v.providers === false) v.apiKeys = false;
    if (v.apiKeys) v.providers = true;
    edit({ ...d, ...v });
    report(null);
    fail("");
  }
  async function testConnection() {
    if (busy || testing || loading || !validFolder(d.url)) return;
    setTesting(true);
    setTested(false);
    fail("");
    try {
      await invoke("dav_test", { config: { ...d, secret: "" } });
      setTested(true);
    } catch (e) {
      fail(davError(e));
    } finally {
      setTesting(false);
    }
  }
  async function start(choice = "") {
    if (loading || busy || testing || issue || Object.keys(get().jobs).length)
      return;
    working(true);
    setTested(false);
    fail("");
    try {
      await new Promise((r) => setTimeout(r, 300));
      await waitForWrites();
      if (Object.keys(get().jobs).length) return;
      const prefs = Object.fromEntries(
        [
          "theme",
          "language",
          "fontSize",
          "width",
          "compression",
          "tokens",
          "start",
        ].flatMap((key) =>
          localStorage.getItem(key) == null
            ? []
            : [[key, localStorage.getItem(key)]],
        ),
      );
      const r = await invoke<Result>("dav_sync", {
        config: d,
        prefs,
        resolution: choice ? choice + ":" + result?.token : "",
      });
      report(r);
      if (r.conflicts) return;
      const clean = { ...d, last: r.last, password: "", secret: "" };
      edit(clean);
      remember(clean);
      for (const [key, value] of Object.entries(r.settings)) {
        if (value == null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      if (r.pulled) {
        sessionStorage.setItem("syncResult", JSON.stringify(r));
        location.reload();
      }
    } catch (e) {
      report(null);
      fail(davError(e));
    } finally {
      working(false);
    }
  }
  async function disconnect() {
    working(true);
    try {
      await invoke("dav_info", { disconnect: true });
      remember(null);
      setTested(false);
      edit(defaults);
      report(null);
      fail("");
    } catch (e) {
      fail(tr(String(e)));
    } finally {
      working(false);
    }
  }
  const status =
    error ||
    (testing
      ? tr("正在测试连接")
      : loading
        ? ""
        : busy
          ? tr("正在同步")
          : issue
            ? tr(issue)
            : active.length
              ? tr("生成结束后可同步")
              : result?.last
                ? stats(result)
                : same && connected.last
                  ? tr("上次同步") +
                    " · " +
                    new Date(connected.last).toLocaleString()
                  : tr("准备就绪"));
  return (
    <div className="dav">
      <h2>{tr("跨设备同步")}</h2>
      <fieldset className="davBody" disabled={busy || loading || testing}>
        <div className="davHeading">
          <h3>{tr("WebDAV 连接")}</h3>
          <button
            className="davTest"
            disabled={!validFolder(d.url) || !!result?.conflicts}
            onClick={testConnection}
            aria-live="polite"
          >
            {testing ? (
              <RefreshCw className="spin" size={14} />
            ) : tested ? (
              <CircleCheck size={15} />
            ) : (
              <Unplug size={14} />
            )}
            {tr(
              testing
                ? "正在测试连接"
                : tested
                  ? "连接成功，目录可读写"
                  : "测试连接",
            )}
          </button>
        </div>
        <div className="davRows">
          {fields.map(([key, label, placeholder]) => (
            <label key={key} className="davLine">
              <span>{tr(label)}</span>
              <input
                value={d[key]}
                autoComplete="off"
                spellCheck={false}
                type={
                  key === "password" || key === "secret" ? "password" : "text"
                }
                placeholder={
                  same && (key === "password" || key === "secret")
                    ? tr("已保存在本机")
                    : tr(placeholder)
                }
                onChange={(e) => patch({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p className="davNote">
          {tr(
            "各设备使用同一目录和同步密码。坚果云根地址会自动使用 Loopline 文件夹。",
          )}
        </p>
        <div className="davHeading">
          <h3>{tr("同步内容")}</h3>
          <span>
            <LockKeyhole size={13} />
            {tr("端到端加密")}
          </span>
        </div>
        <div className="davRows">
          {categories.map(([key, label, Icon]) => (
            <div key={key} className="davLine">
              <Icon size={16} strokeWidth={1.8} />
              <span>{tr(label)}</span>
              <span className="grow" />
              <Toggle
                label={tr(label)}
                value={d[key]}
                onChange={(v) => patch({ [key]: v })}
              />
            </div>
          ))}
        </div>
        <p className="davNote">
          {d.apiKeys
            ? tr("API Key 将加密同步。关闭后停止传输，远端已有密钥仍会保留。")
            : tr(
                "API Key 仅保存在本机。删除会同步，关闭选项不会清除云端数据。",
              )}
        </p>
        {d.favorites && !d.chats && (
          <p className="davNote">
            {tr("单独同步收藏时，仅传输收藏的回答和模型名。")}
          </p>
        )}
      </fieldset>
      <fieldset className="davFoot" disabled={loading || busy || testing}>
        {result?.conflicts ? (
          <div className="davConflict" role="alert">
            <p>
              {english
                ? result.conflicts +
                  " conflicting records. Choose which changes to keep."
                : result.conflicts +
                  " 条记录在两端都有改动，请选择保留哪一端的修改。"}
            </p>
            <button onClick={() => report(null)}>{tr("取消")}</button>
            <button onClick={() => start("remote")}>{tr("保留远端")}</button>
            <button onClick={() => start("local")}>{tr("保留本机")}</button>
          </div>
        ) : (
          <>
            {!!active.length && (
              <div className="davJobs">
                {active.map((job) => (
                  <div key={job.id}>
                    <span>
                      {tr("正在生成")} ·{" "}
                      {chats.find((c) => c.id === job.chat)?.title ||
                        tr("新建对话")}
                    </span>
                    <button onClick={() => stopJob(job.chat)}>
                      <CircleStop size={15} />
                      {tr("停止生成")}
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="davControls">
              <div role="status" className={error ? "davError" : ""}>
                {status &&
                  (result?.last && !error && !issue && !active.length ? (
                    <CircleCheck size={15} />
                  ) : (
                    <Info size={15} />
                  ))}
                <span>{status}</span>
              </div>
              {connected && (
                <button
                  className="ib"
                  onClick={disconnect}
                  data-tip={tr("断开连接")}
                  aria-label={tr("断开连接")}
                >
                  <CloudOff size={17} />
                </button>
              )}
              <button
                className="primary"
                disabled={busy || loading || !!active.length || !!issue}
                onClick={() => start()}
              >
                {busy ? (
                  <RefreshCw className="spin" size={15} />
                ) : (
                  <Cloud size={16} />
                )}
                {busy ? tr("正在同步") : tr("立即同步")}
              </button>
            </div>
          </>
        )}
      </fieldset>
    </div>
  );
}
function validFolder(address: string) {
  try {
    const u = new URL(address.trim());
    return (
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      (u.protocol === "https:" ||
        (u.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}
function stats(r: Result) {
  return english
    ? `Synced · ${r.pushed} uploaded, ${r.pulled} downloaded`
    : `同步完成 · 上传 ${r.pushed} 条，下载 ${r.pulled} 条`;
}
export function afterSync() {
  const r = sessionStorage.getItem("syncResult");
  if (!r) return;
  sessionStorage.removeItem("syncResult");
  toast(stats(JSON.parse(r)));
}
type Clip = { id: string; model: string; text: string };
export function RemoteBookmarks({ query }: { query: string }) {
  const [clips, change] = useState<Clip[]>([]);
  useEffect(() => {
    invoke<Clip[]>("remote_bookmarks")
      .then(change)
      .catch((e) => toast(String(e)));
  }, []);
  return (
    <>
      {clips
        .filter((c) =>
          c.text.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .map((c) => (
          <details className="savedClip" key={c.id}>
            <summary>
              {c.model} · {c.text.slice(0, 56)}
            </summary>
            <p>{c.text}</p>
            <button onClick={() => copy(c.text)}>{tr("复制")}</button>
            <button
              onClick={() =>
                invoke<Clip[]>("remote_bookmarks", { remove: c.id })
                  .then(change)
                  .catch((e) => toast(String(e)))
              }
            >
              {tr("取消收藏")}
            </button>
          </details>
        ))}
    </>
  );
}
