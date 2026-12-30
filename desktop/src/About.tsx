import { tr } from "./i18n";
import { useState, useRef, useLayoutEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowUpRight,
  ChevronRight,
  CircleArrowUp,
  FileText,
  History,
  KeyRound,
  LoaderCircle,
  ChevronLeft,
} from "lucide-react";
import { version } from "../package.json";
import { copy, toast } from "./store";

const repo = "https://github.com/JayLinton/loopline";
function openLink(href: string) {
  void invoke("open_link", { href }).catch((e) => toast(String(e)));
}
type Release = { version: string; tag: string; newer: boolean };
type Result = Release | null | undefined;
let cached: { time: number; release: Result } | undefined;
let pending: Promise<Result> | undefined;
function CheckUpdate() {
  const [result, show] = useState<Result>(cached?.release);
  const [checking, wait] = useState(false);
  const [failed, fail] = useState(false);
  async function check() {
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
      show(release);
    } catch {
      fail(true);
    } finally {
      pending = undefined;
      wait(false);
    }
  }
  return (
    <button className="checkUpdate" onClick={check} disabled={checking}>
      <CircleArrowUp size={19} />
      {tr("检查更新")}
      <span className="grow" />
      <span
        role="status"
        className={result?.newer || failed ? "highlight" : ""}
      >
        {checking ? (
          <LoaderCircle className="spin" size={16} aria-label={tr("检查中")} />
        ) : failed ? (
          tr("检查失败，点击重试")
        ) : result?.newer ? (
          tr("发现新版本 ") + result.version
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
  );
}

export function Changes() {
  return (
    <>
      <div className="releaseHeading">
        <strong>Loopline {version}</strong>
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
function Privacy() {
  return (
    <>
      <h4>{tr("本机存储")}</h4>
      <p>
        {tr(
          "对话、附件和服务商记录保存在本机 SQLite 数据库中，使用 AES-256-GCM 加密。主密钥由 Windows 凭据管理器保管。窗口和偏好设置单独保存。",
        )}
      </p>
      <h4>{tr("发送给模型的内容")}</h4>
      <p>
        {tr(
          "提问时，所选服务商会收到本次问题、附件和上下文。默认携带其他服务商的历史消息，你可以在「对话偏好」中改为每次询问或自动隔离。",
        )}
      </p>
      <h4>{tr("目录与更新")}</h4>
      <p>
        {tr(
          "刷新模型目录会访问 ModelInfo，手动检查更新会访问 GitHub。这些请求不包含对话内容或 API Key。",
        )}
      </p>
      <h4>{tr("迁移与备份")}</h4>
      <p>
        {tr(
          "更换电脑前请先导出加密备份。备份默认不包含 API Key，恢复后需重新填写。请自行保管备份密码。",
        )}
      </p>
    </>
  );
}
export type AboutPage = string;
function openInfo(kind: "licenses" | "changes") {
  void invoke("open_panel", { kind }).catch((e) => toast(String(e)));
}
export function About({
  page,
  setPage,
}: {
  page: AboutPage | null;
  setPage: (page: AboutPage | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (page) back.current?.focus({ preventScroll: true });
    else trigger.current?.focus({ preventScroll: true });
  }, [page]);
  function row(label: AboutPage, Icon: typeof History) {
    return (
      <button
        onClick={(e) => {
          if (label === tr("开源许可")) return openInfo("licenses");
          if (label === tr("更新日志")) return openInfo("changes");
          trigger.current = e.currentTarget;
          setPage(label);
        }}
      >
        <Icon size={19} />
        {label}
        <span className="grow" />
        {label === tr("数据与隐私") ? (
          <ChevronRight size={16} />
        ) : (
          <ArrowUpRight size={16} />
        )}
      </button>
    );
  }
  return (
    <>
      <div className="about" hidden={!!page}>
        <div className="aboutBrand">
          <img width="76" height="76" alt="" src="/assets/loopline.svg" />
          <strong>Loopline</strong>
          <button title={tr("复制版本号")} onClick={() => copy(version)}>
            Windows x64 · {version}
          </button>
        </div>
        <div className="aboutRows">
          <CheckUpdate />
          {row(tr("更新日志"), History)}
          <button onClick={() => openLink(repo)}>
            <img alt="" width="19" height="19" src="/assets/github.svg" />
            GitHub
            <span className="grow" />
            <ArrowUpRight size={16} />
          </button>
        </div>
        <div className="aboutRows">
          {row(tr("数据与隐私"), KeyRound)}
          {row(tr("开源许可"), FileText)}
        </div>
      </div>
      {page && (
        <div className="aboutDetail">
          <h2>
            <button
              className="ib"
              ref={back}
              aria-label={tr("返回关于页")}
              onClick={() => setPage(null)}
            >
              <ChevronLeft size={20} />
            </button>
            {page}
          </h2>
          <div className="aboutBody">
            <Privacy />
          </div>
        </div>
      )}
    </>
  );
}
