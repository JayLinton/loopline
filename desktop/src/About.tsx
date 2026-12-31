import { Brand } from "./Brand";
import { tr } from "./i18n";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowUpRight,
  ChevronRight,
  CircleArrowUp,
  FileText,
  History,
  Download,
  LoaderCircle,
} from "lucide-react";
import { version } from "../package.json";
import { copy, toast } from "./store";

const repo = "https://github.com/JayLinton/loopline";
function openLink(href: string) {
  void invoke("open_link", { href }).catch((e) => toast(String(e)));
}
type Release = { version: string; tag: string; newer: boolean; verified:boolean };
type Result = Release | null | undefined;
let cached: { time: number; release: Result } | undefined;
let pending: Promise<Result> | undefined;
let packageStatus=""
function stageCached(release: Result){
  if(!release?.newer||!release.verified||packageStatus==="busy")return;
  if(localStorage.downloadedVersion===release.version)packageStatus="ready"
}
function announce(){window.dispatchEvent(new Event("updateStatus"))}
async function packageAction(release:Release){
 if(packageStatus==="busy")return;
 const install=packageStatus==="ready";
 packageStatus="busy";announce();
 try{await invoke("desktop_package",{version:release.version,install});localStorage.downloadedVersion=release.version;packageStatus="ready"}
 catch{localStorage.removeItem("downloadedVersion");packageStatus="failed"}
 announce()
}
export async function startupUpdates(){
 if(localStorage.updateAuto==="off"||Date.now()-Number(localStorage.updateTime||0)<86400000)return;
 try{
  pending??=invoke<Result>("check_desktop_update");
  const release=await pending; stageCached(release);cached={time:Date.now(),release}; localStorage.updateTime=String(Date.now());announce();
  if(release?.newer&&release.verified&&localStorage.updateAuto==="download"&&packageStatus!=="ready")await packageAction(release);
 }catch{}finally{pending=undefined}
}
function CheckUpdate() {
  const [mode,change]=useState(localStorage.updateAuto||"check");
  const [stage,stageChange]=useState(packageStatus);
  useEffect(()=>{const sync=()=>{show(cached?.release);stageChange(packageStatus)};window.addEventListener("updateStatus",sync);return()=>window.removeEventListener("updateStatus",sync)},[]);
  const [result, show] = useState<Result>(cached?.release);
  const [checking, wait] = useState(false);
  const [failed, fail] = useState(false);
  async function check() {
    if (result?.newer&&result.verified)return packageAction(result);
    if (result?.newer)
      return openLink(repo + "/releases/tag/" + encodeURIComponent(result.tag));
    if (checking) return;
    if (cached && Date.now() - cached.time < 60000) {
      show(cached.release);
      return;
    }
    wait(true);
    fail(false);
    try {
      pending ??= invoke<Result>("check_desktop_update");
      const release = await pending;
      cached = { time: Date.now(), release };
      stageCached(release);stageChange(packageStatus);
      show(release);
    } catch {
      fail(true);
    } finally {
      pending = undefined;
      wait(false);
    }
  }
  return (
    <>
    <button className="checkUpdate" onClick={check} disabled={checking||stage==="busy"}>
      <CircleArrowUp size={19} />
      {tr("检查更新")}
      <span className="grow" />
      <span
        role="status"
        className={result?.newer || failed ? "highlight" : ""}
      >
        {checking||stage==="busy" ? (
          <LoaderCircle className="spin" size={16} aria-label={tr("检查中")} />
        ) : failed ? (
          tr("检查失败，点击重试")
        ) : result?.newer ? (
          (stage==="ready"?tr("确认安装"):stage==="failed"?tr("下载失败，点击重试"):result.verified?tr("下载更新"):tr("发现新版本 "))+" "+result.version
        ) : result ? (
          tr("已是最新版本")
        ) : result === null ? (
          tr("近期暂无 Windows 版发布")
        ) : (
          ""
        )}
      </span>
      {!checking &&
        (result?.newer ? (
          <ArrowUpRight size={16} />
        ) : (
          <ChevronRight size={16} />
        ))}
    </button>
    {stage==="failed"&&result?.newer&&<button onClick={()=>openLink(repo+"/releases/tag/"+encodeURIComponent(result.tag))}>GitHub Releases <ArrowUpRight size={15}/></button>}
    <div className="autoUpdates"><Download size={18}/>{tr("自动更新")}<span className="grow"/>{["off","check","download"].map((m,i)=><button key={m} aria-pressed={mode===m} onClick={()=>{change(m);localStorage.updateAuto=m;localStorage.removeItem("updateTime")}}>{tr(["关闭","检查","下载"][i])}</button>)}</div></>
  );
}

export function Changes() {
  return (
    <>
      <div className="releaseHeading">
        <strong>Loopline {version}</strong>
        <span>{tr("构建于 2026 年 12 月 31 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>{tr("云同步支持变更预览、逐项解决冲突、本地恢复和空闲自动同步。")}</p>
      <p>{tr("支持断线续写、编辑影响预览、服务商诊断和自动下载更新。")}</p>
      <h4>{tr("优化")}</h4>
      <p>{tr("调整深色界面、浮动菜单和正文排版，减少长回复刷新开销。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.6.5</strong>
        <span>{tr("构建于 2026 年 12 月 31 日")}</span>
      </div>
      <h4>{tr("修复")}</h4>
      <p>{tr("修复坚果云首次连接时因 HTTP 409 未能自动创建 Loopline 文件夹的问题。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.6.4</strong>
        <span>{tr("构建于 2026 年 12 月 31 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>{tr("WebDAV 新增测试连接，可单独验证目录读写权限。")}</p>
      <h4>{tr("修复")}</h4>
      <p>{tr("修复坚果云目录和版本标记兼容问题，减少后台刷新引发的同步误报。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.6.3</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>{tr("可单独开启 API Key 加密同步，默认关闭。")}</p>
      <h4>{tr("优化")}</h4>
      <p>{tr("同步密码最短 8 位。粘贴图片后点击缩略图即可预览和编辑。")}</p>
      <h4>{tr("修复")}</h4>
      <p>{tr("优化坚果云目录兼容性，修正同步状态图标对齐。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.6.2</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("优化")}</h4>
      <p>{tr("重新整理 WebDAV 连接和同步内容，显示未完成的配置与生成中的对话。")}</p>
      <h4>{tr("修复")}</h4>
      <p>{tr("修复部分服务商在回答结束后保持连接导致同步持续等待的问题。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.6.1</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("优化")}</h4>
      <p>{tr("对话内查找恢复紧凑样式。外观设置新增菜单材质，可选玻璃、跟随系统或纯色。")}</p>
      <h4>{tr("修复")}</h4>
      <p>{tr("修复系统关闭透明效果时，玻璃菜单始终显示为纯色的问题。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.6.0</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>{tr("新增 Windows 设备间的 WebDAV 增量同步，可分别选择同步对话、收藏、服务商和设置，并使用独立密码端到端加密。")}</p>
      <h4>{tr("优化")}</h4>
      <p>
        {tr(
          "模型详情页、玻璃菜单、搜索框、首次使用引导和回复操作间距经过重新整理。全局快速提问在最小化和托盘状态下仍可唤起。",
        )}
      </p>
      <h4>{tr("修复")}</h4>
      <p>{tr("修复主窗口最小化或隐藏到托盘时无法唤起快速提问的问题。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.5.4</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>{tr("获取模型后支持全选，也可只选择搜索结果。")}</p>
      <h4>{tr("优化")}</h4>
      <p>{tr("窗口行为并入通用设置。调整侧栏字重、菜单、悬停提示和回复间距，开源许可改为单项展开。")}</p>
      <h4>{tr("移除")}</h4>
      <p>{tr("移除单文件下载，保留安装版和免安装 ZIP。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.5.3</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("修复")}</h4>
      <p>{tr("快速提问窗口的圆角和阴影与其他窗口保持一致。")}</p>
      <h4>{tr("移除")}</h4>
      <p>{tr("移除关于页的「数据与隐私」入口。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.5.2</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("修复")}</h4>
      <p>
        {tr(
          "修复添加和编辑服务商窗口的直角边框，确认弹窗的遮罩也与窗口圆角对齐。",
        )}
      </p>
      <div className="releaseHeading">
        <strong>Loopline 0.5.1</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("修复")}</h4>
      <p>
        {tr("修复更新日志和开源许可窗口的直角边框，使圆角与设置面板一致。")}
      </p>
      <div className="releaseHeading">
        <strong>Loopline 0.5.0</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>{tr("快速提问、并行生成、对话整理、图片标注、快捷键与窗口偏好。")}</p>
      <h4>{tr("优化")}</h4>
      <p>{tr("新增中英文切换，改进正文布局、服务商兼容性和草稿恢复。")}</p>
      <h4>{tr("安全")}</h4>
      <p>{tr("重新生成和编辑重发时一并检查原始消息和附件来源。")}</p>
      <div className="releaseHeading">
        <strong>Loopline 0.4.4</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("优化")}</h4>
      <p>
        {tr(
          "添加和编辑服务商、查看更新日志和开源许可时，分别打开独立窗口。键盘快捷键已移至设置侧栏。",
        )}
      </p>
      <div className="releaseHeading">
        <strong>Loopline 0.4.3</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("优化")}</h4>
      <p>
        {tr(
          "更新日志、数据与隐私、开源许可和键盘快捷键现在都在设置右侧打开。点击返回按钮或按 Esc 回到关于页，也可以直接切换左侧的设置项。",
        )}
      </p>
      <div className="releaseHeading">
        <strong>Loopline 0.4.2</strong>
        <span>{tr("构建于 2026 年 12 月 30 日")}</span>
      </div>
      <h4>{tr("新增")}</h4>
      <p>
        {tr(
          "在关于页检查 Windows 更新、查看更新日志、数据与隐私和开源许可，或前往 GitHub 仓库。",
        )}
      </p>
      <h4>{tr("优化")}</h4>
      <p>
        {tr(
          "官方服务商始终显示在模型服务商列表中。精简侧栏和输入框菜单，侧栏与聊天区改为直角衔接。",
        )}
      </p>
      <h4>{tr("修复")}</h4>
      <p>{tr("修复聊天工具与窗口控制按钮上下错位的问题。")}</p>
      <button
        className="allReleases"
        onClick={() => openLink(repo + "/releases")}
      >
        {tr("在 GitHub 查看全部更新日志")}
        <ArrowUpRight size={15} />
      </button>
    </>
  );
}
function openInfo(kind: "licenses" | "changes") {
  void invoke("open_panel", { kind }).catch((e) => toast(String(e)));
}
export function About() {
  function row(label: string, Icon: typeof History, onClick: () => void) {
    return (
      <button onClick={onClick}>
        <Icon size={19} />
        {label}
        <span className="grow" />
        <ArrowUpRight size={16} />
      </button>
    );
  }
  return (
    <div className="about">
      <div className="aboutBrand">
        <Brand interactive/>
        <strong>Loopline</strong>
        <button data-tip={tr("复制版本号")} onClick={() => copy(version)}>
          Windows x64 · {version}
        </button>
      </div>
      <div className="aboutRows">
        <CheckUpdate />
        {row(tr("更新日志"), History, () => openInfo("changes"))}
      </div>
      <div className="aboutRows">
        <button onClick={()=>openLink("https://loopline.thelinai.com")}><img alt="" width="20" height="20" src="/assets/loopline.svg"/>{tr("官网")}<span className="grow"/><ArrowUpRight size={16}/></button>
        <button onClick={() => openLink(repo)}>
          <img alt="" width="19" height="19" src="/assets/github.svg" />
          GitHub
          <span className="grow" />
          <ArrowUpRight size={16} />
        </button>

        {row(tr("开源许可"), FileText, () => openInfo("licenses"))}
      </div>
    </div>
  );
}
