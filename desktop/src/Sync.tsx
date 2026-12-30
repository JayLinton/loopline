import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Cloud, RefreshCw } from "lucide-react";
import { get, useApp, toast, waitForWrites, copy } from "./store";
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
  settings: false,
  last: 0,
};
type Config = typeof defaults;
const categories = [
  ["chats", "对话与附件"],
  ["favorites", "收藏"],
  ["providers", "服务商配置"],
  ["settings", "通用与阅读偏好"],
] as const;
const fields = [
  ["url", "WebDAV 目录", "https://example.com/dav/"],
  ["user", "用户名", ""],
  ["password", "应用密码", "WebDAV 登录密码"],
  ["secret", "同步密码", "独立密码，至少 10 位"],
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
    [result, report] = useState<Result | null>(null),
    [error, fail] = useState("");
  const active = useApp((s) => Object.keys(s.jobs).length > 0);
  const [connected, remember] = useState<Config | null>(null);
  const same =
    connected && connected.url === d.url && connected.user === d.user;
  useEffect(() => {
    let open = true;
    invoke<Config | null>("dav_info", { disconnect: false })
      .then((c) => {
        if (open && c) {
          edit(c);
          remember(c);
        }
      })
      .catch((e) => fail(tr(String(e))));
    return () => {
      open = false;
    };
  }, []);
  function patch(v: Partial<Config>) {
    edit({ ...d, ...v });
    report(null);
    fail("");
  }
  async function start(choice = "") {
    if (busy || Object.keys(get().jobs).length) return;
    working(true);
    fail("");
    try {
      await new Promise((r) => setTimeout(r, 300));
      await waitForWrites();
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
      fail(tr(String(e)));
    } finally {
      working(false);
    }
  }
  async function disconnect() {
    try {
      await invoke("dav_info", { disconnect: true });
      remember(null);
      edit(defaults);
      report(null);
      fail("");
    } catch (e) {
      fail(tr(String(e)));
    }
  }
  return (
    <div className="dav">
      <h2>{tr("跨设备同步")}</h2>
      <p className="sub">
        {tr(
          "在其他 Windows 设备上填写同一 WebDAV 目录与同步密码。首次同步会合并记录，以后仅传输变化。",
        )}
      </p>
      <fieldset disabled={busy}>
        {fields.map(([key, label, placeholder]) => (
          <label key={key} className="formline">
            {tr(label)}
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
        <p className="captionText">
          {tr(
            "请使用已存在的专用目录。数据上传前在本机加密，忘记同步密码无法从服务器解密。",
          )}
        </p>
        <h3>{tr("同步内容")}</h3>
        {categories.map(([key, label]) => (
          <div key={key} className="item">
            <span>{tr(label)}</span>
            <span className="grow" />
            <Toggle
              label={tr(label)}
              value={d[key]}
              onChange={(v) => patch({ [key]: v })}
            />
          </div>
        ))}
        <p className="captionText">
          {tr(
            "不传输 API Key。单独同步收藏时只传输收藏的回答与模型名。删除也会同步，关闭选项不会删除云端数据。",
          )}
        </p>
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
        ) : null}
        <div className="davControls">
          {connected && <button onClick={disconnect}>{tr("断开连接")}</button>}
          <button
            className="primary"
            disabled={active || !!result?.conflicts || !d.url.trim()}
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
        <div role="status" className={error ? "error" : "sub"}>
          {error ||
            (active
              ? tr("请等待生成完成")
              : result?.last
                ? stats(result)
                : same && connected.last
                  ? tr("上次同步") +
                    " · " +
                    new Date(connected.last).toLocaleString()
                  : "")}
        </div>
      </fieldset>
    </div>
  );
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
