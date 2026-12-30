import { tr } from "./i18n";
import {
  CodeBlock,
  Streamdown,
  type Components,
  useIsCodeFenceIncomplete,
  extractTableDataFromElement,
  tableDataToMarkdown,
} from "streamdown";
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import "katex/dist/katex.min.css";
import { copy, toast } from "./store";
import { useState, useRef, type ReactNode } from "react";
import {
  Copy,
  Expand,
  WrapText,
  X,
  Download,
  ArrowUpRight,
  Globe,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { invoke } from "@tauri-apps/api/core";
const plugins = { code, math };
function Reader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger
        className="ib"
        data-tip={tr("放大") + title}
        aria-label={tr("放大") + title}
      >
        <Expand size={15} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="readerShade" />
        <Dialog.Content className="reader answer" aria-describedby={undefined}>
          <Dialog.Title hidden>{title}</Dialog.Title>
          {children}
          <Dialog.Close className="ib" aria-label={tr("关闭阅读视图")}>
            <X size={18} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function Snippet({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  const [wrap, setWrap] = useState(true);
  const pending = useIsCodeFenceIncomplete();
  const language = className?.match(/language-([^\s]+)/)?.[1] || "text";
  const content = String(children ?? "").replace(/\n$/, "");
  function render(zoom: boolean): ReactNode {
    return (
      <div className={wrap ? "snippet softWrap" : "snippet"}>
        <CodeBlock
          code={content}
          language={language}
          isIncomplete={pending}
          lineNumbers={false}
        >
          <button
            className="ib"
            data-tip={tr("自动换行")}
            aria-label={tr("自动换行")}
            aria-pressed={wrap}
            onClick={() => setWrap(!wrap)}
          >
            <WrapText size={16} />
          </button>
          <button
            className="ib"
            data-tip={tr("复制代码")}
            aria-label={tr("复制代码")}
            onClick={() => copy(content)}
          >
            <Copy size={15} />
          </button>
          {!zoom && <Reader title={tr("代码")}>{render(true)}</Reader>}
        </CodeBlock>
      </div>
    );
  }
  return render(false);
}
function DataGrid({
  children,
  zoom = false,
}: {
  children?: ReactNode;
  zoom?: boolean;
}) {
  const ref = useRef<HTMLTableElement>(null);
  async function download() {
    if (!ref.current) return;
    const rows = Array.from(ref.current.rows, (row) =>
      Array.from(row.cells, (c) => c.innerText),
    );
    try {
      if (await invoke<boolean>("save_csv", { rows })) toast(tr("表格已导出"));
    } catch (e) {
      toast(String(e));
    }
  }
  return (
    <div className="dataGrid">
      <div className="tableActions">
        <span>{tr("表格")}</span>
        <span className="grow" />
        <button
          className="ib"
          data-tip={tr("导出 CSV")}
          aria-label={tr("导出 CSV")}
          onClick={download}
        >
          <Download size={16} />
        </button>
        <button
          className="ib"
          data-tip={tr("复制表格")}
          aria-label={tr("复制表格")}
          onClick={() =>
            ref.current &&
            copy(tableDataToMarkdown(extractTableDataFromElement(ref.current)))
          }
        >
          <Copy size={15} />
        </button>
        {!zoom && (
          <Reader title={tr("表格")}>
            <DataGrid zoom>{children}</DataGrid>
          </Reader>
        )}
      </div>
      <div className="tableScroll">
        <table ref={ref}>{children}</table>
      </div>
    </div>
  );
}
function WebLink({ href, children }: { href: string; children: ReactNode }) {
  const [open, show] = useState(false);
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return <span>{children}</span>;
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return <span>{children}</span>;
  return (
    <Dialog.Root open={open} onOpenChange={show}>
      <Dialog.Trigger className="link" data-tip={url.href}>
        {children}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay id="shade">
          <Dialog.Content
            className="confirm webLink"
            id="modal"
            aria-describedby={undefined}
          >
            <Dialog.Title>
              <Globe size={19} />
              <span className="truncate">{url.host}</span>
            </Dialog.Title>
            <Dialog.Close className="ib close" aria-label={tr("关闭链接预览")}>
              <X size={18} />
            </Dialog.Close>
            <p dir="ltr">{url.href}</p>
            <div className="confirmbar">
              <button
                onClick={() => {
                  void copy(url.href);
                  show(false);
                }}
              >
                <Copy size={15} />
                {tr("复制链接")}
              </button>
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await invoke("open_link", { href: url.href });
                    show(false);
                  } catch (e) {
                    toast(String(e));
                  }
                }}
              >
                {tr("浏览器打开")}
                <ArrowUpRight size={16} />
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
const components: Components = {
  inlineCode: ({ children }) => <code>{children}</code>,
  code: ({ children, className }) => (
    <Snippet className={className}>{children}</Snippet>
  ),
  table: ({ children }) => <DataGrid>{children}</DataGrid>,
  a: ({ href, children }) =>
    href && /^https?:\/\//i.test(href) ? (
      <WebLink href={href}>{children}</WebLink>
    ) : (
      <span>{children}</span>
    ),
  img: ({ alt }) => <span>{alt}</span>,
};
export default function Markdown({
  text,
  live,
}: {
  text: string;
  live: boolean;
}) {
  return (
    <Streamdown
      mode={live ? "streaming" : "static"}
      isAnimating={live}
      skipHtml
      components={components}
      plugins={plugins}
      controls={false}
    >
      {text}
    </Streamdown>
  );
}
