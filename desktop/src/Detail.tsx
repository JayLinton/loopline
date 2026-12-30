import { tr } from "./i18n";
import { ChevronLeft, RotateCcw, Check } from "lucide-react";
import { effortNames, formatNames, meta, type Meta } from "./catalog";
import type { Provider } from "./store";
export function Detail({
  provider: p,
  id,
  back,
  update,
}: {
  provider: Provider;
  id: string;
  back: () => void;
  update: (custom: Meta) => void;
}) {
  const m = meta(p, id);
  const user = p.details?.[id]?.custom;
  function choices(key: "input" | "output" | "steps", title: string) {
    const names = key === "steps" ? effortNames : formatNames;
    const list = m[key] ?? [];
    return (
      <div className="capability">
        <h4>{title}</h4>
        <div>
          {Object.entries(names).map(([k, label]) => {
            const yes = list.includes(k);
            return (
              <button
                key={k}
                aria-pressed={yes}
                onClick={() =>
                  update({
                    ...user,
                    [key]: Object.keys(names).filter((x) =>
                      x === k ? !yes : list.includes(x),
                    ),
                  })
                }
              >
                {yes && <Check size={13} />}
                {label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="details">
      <h2>
        <button className="ib" aria-label={tr("返回服务商")} data-tip={tr("返回服务商")} onClick={back}>
          <ChevronLeft size={19} />
        </button>
        {tr("模型详情")}
        <span className="grow" />
        <button className="choice" onClick={() => update({})}>
          <RotateCcw size={14} />
          {tr("重置")}
        </button>
      </h2>
      <p className="model-id">{id}</p>
      <label className="formline">
        {tr("显示名称")}
        <input
          placeholder={m.name || id}
          value={user?.name ?? ""}
          maxLength={128}
          onChange={(e) => update({ ...user, name: e.target.value })}
        />
      </label>
      {choices("input", tr("输入能力"))}
      {choices("output", tr("输出能力"))}
      {choices("steps", tr("思考强度"))}
      <div className="capability">
        <h4>{tr("联网能力")}</h4>
        <div>
          {[undefined, true, false].map((v, i) => (
            <button
              key={i}
              aria-pressed={(user?.search ?? undefined) === v}
              onClick={() => update({ ...user, search: v })}
            >
              {[tr("跟随模型"), tr("开启"), tr("关闭")][i]}
            </button>
          ))}
        </div>
      </div>
      <p className="captionText">
        {tr("修改仅影响当前服务商。返回并保存服务商后生效。")}
      </p>
      <div className="confirmbar">
        <button className="primary" onClick={back}>
          {tr("完成")}
        </button>
      </div>
    </div>
  );
}
