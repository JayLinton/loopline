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
import { get, set, valid, defaultChoice, type Provider, type Chat, useApp, toast, waitForWrites, copy, stopJob } from "./store";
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
  review?: boolean;
  deleted?: number;
  items?: {label:string;localDeleted:boolean;remoteDeleted:boolean}[];
};
function syncPrefs(){
  return Object.fromEntries(["theme","language","fontSize","width","compression","tokens","start"].flatMap(k=>localStorage.getItem(k)==null?[]:[[k,localStorage.getItem(k)]]))
}
function logSync(r:Result){
  localStorage.loopPending="0";
  localStorage.loopHistory=JSON.stringify([{at:Date.now(),up:r.pushed,down:r.pulled},...JSON.parse(localStorage.loopHistory||"[]")].slice(0,8));
}
let running=false;
export function scheduleSync(flush:()=>Promise<void>){
 let inputRevision=0;
 let timer=0;
 const queue=()=>{clearTimeout(timer);timer=window.setTimeout(attempt,15000)};
 const safe=()=>get().ready&&!document.hidden&&!get().modal&&!get().batch&&!Object.keys(get().jobs).length&&!document.querySelector(".editline, [role=dialog], #composer textarea:not(:placeholder-shown)");
 async function attempt(){
  if(running||localStorage.loopAuto!=="1"||localStorage.loopPending==="1"||!safe())return;
  running=true;
  try{
   const config=await invoke<Config|null>("dav_info",{disconnect:false});
   if(!config||Date.now()-config.last<60000)return;
   await flush();
   if(!safe())return;
   const before=get(), revision=inputRevision;
   const r=await invoke<Result>("dav_sync",{config,prefs:syncPrefs(),resolution:"auto::"});
   if(r.review||r.conflicts){localStorage.loopPending="1";return}
   if(r.pushed||r.pulled)logSync(r);
   if(!r.pulled)return;
   const [providers,all]=await invoke<[Provider[],Chat[]]>("initialize");
   if(!safe()||revision!==inputRevision||before.chats!==get().chats||before.providers!==get().providers||before.active!==get().active){localStorage.loopPending="1";return}
   const chats=all.filter(c=>!c.deletedAt), trash=all.filter(c=>c.deletedAt).sort((a,b)=>b.deletedAt!-a.deletedAt!);
   const active=chats.find(c=>c.id===get().active);
   for(const [k,value] of Object.entries(r.settings))if(value==null)localStorage.removeItem(k);else localStorage.setItem(k,value);
   set({chats,trash,providers,active:active?.id||"",selected:active?valid(providers,active):defaultChoice(providers),width:localStorage.width||"standard",theme:localStorage.theme||"auto",fontSize:Number(localStorage.fontSize)||16,tokens:localStorage.tokens!=="false",compression:localStorage.compression||"extract"});
  }catch(e){localStorage.loopLastError=davError(e)}
  finally{running=false}
 }
 window.addEventListener("focus",queue);
 const interrupt=()=>{
    inputRevision++;
    if(running)void invoke("yield_idle_sync").catch(()=>{});
    queue()
 };
 for(const event of ["input","pointerdown","keydown"])window.addEventListener(event,interrupt,true);
 useApp.subscribe((s,p)=>{if(p.chats!==s.chats||p.jobs!==s.jobs||p.modal!==s.modal)queue()});
 setInterval(queue,300000);
 queue();
}
export function SyncPage() {
  const [d, edit] = useState(defaults),
    [busy, working] = useState(false),
    [testing, setTesting] = useState(false),
    [tested, setTested] = useState(false),
    [result, report] = useState<Result | null>(null),
    [error, fail] = useState<string>(localStorage.loopLastError||"");
  const [picks, choose] = useState<string[]>([]);
  const [recover,confirmRecovery]=useState(false);
  const [automatic,automaticChange]=useState(localStorage.loopAuto==="1");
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
      if(running)throw tr("正在同步");
      await waitForWrites();
      if (Object.keys(get().jobs).length) return;
      const prefs=syncPrefs();
      const r = await invoke<Result>("dav_sync", {
        config: d,
        prefs,
        resolution: choice==="recover"?choice:"ui:"+(result?.token||"")+":"+choice,
      });
      report(r);
      choose([]);
      if (r.review||r.conflicts) return;
      if(choice==="recover")localStorage.loopAuto="0";
      logSync(r);localStorage.removeItem("loopLastError");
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
      localStorage.loopAuto="0"; automaticChange(false);
      await invoke("dav_info", { disconnect: true });
      localStorage.removeItem("loopPending");localStorage.removeItem("loopHistory");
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
                : same && localStorage.loopPending==="1"?tr("有变更待确认，请手动同步"): same && connected.last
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
          {connected && <div className="davLine"><RefreshCw size={16}/><span>{tr("空闲时自动同步")}</span><span className="grow"/><Toggle label={tr("空闲时自动同步")} value={automatic} onChange={v=>{automaticChange(v);localStorage.loopAuto=v?"1":"0"}}/></div>}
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
                "已停用密钥同步，云端已有密钥仍会保留。",
              )}
        </p>
        {d.providers && <p className="davNote">{tr("同名服务商按独立账号保留。")}</p>}
        {d.favorites && !d.chats && (
          <p className="davNote">
            {tr("单独同步收藏时，仅传输收藏的回答和模型名。")}
          </p>
        )}
        {connected && <details className="syncHistory"><summary>{tr("同步记录与本地恢复")}</summary>
          {JSON.parse(localStorage.loopHistory||"[]").map((h:{at:number,up:number,down:number})=><p key={h.at}>{new Date(h.at).toLocaleString()} · ↑ {h.up} ↓ {h.down}</p>)}
          {recover && <p>{tr("恢复将覆盖本机对话、收藏和服务商，并暂停自动同步。")}</p>}
          <button onClick={()=>recover?start("recover"):confirmRecovery(true)}>{tr(recover?"确认恢复":"恢复上次拉取前的数据")}</button>
          {recover&&<button onClick={()=>confirmRecovery(false)}>{tr("取消")}</button>}</details>}
      </fieldset>
      <fieldset className="davFoot" disabled={loading || busy || testing}>
        {result?.review ? (
          <div className="reviewPlan" role="status">
            <strong>{tr("同步预览")} · ↑ {result.pushed} ↓ {result.pulled} · {tr("删除")} {result.deleted}</strong>
            {result.items?.map((x,i)=><div key={i}><span>{x.label}</span>
              {["l","r"].map((k,n)=><button key={k} aria-pressed={picks[i]===k} onClick={()=>choose(old=>{const a=old.slice();a[i]=k;return a})}>{tr(n?"保留远端":"保留本机")}{(n?x.remoteDeleted:x.localDeleted)?" · "+tr("删除"):""}</button>)}</div>)}
            <button onClick={()=>report(null)}>{tr("取消")}</button>
            <button className="primary" disabled={!result.items?.every((_,i)=>!!picks[i])} onClick={()=>start(picks.join(""))}>{tr("确认同步")}</button>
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
