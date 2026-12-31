import { tr } from "./i18n";
import { currentEffort, meta, loadCatalog, type Details } from "./catalog";
import type { FileRef } from "./Files";
import { create } from "zustand";
import { invoke, Channel } from "@tauri-apps/api/core";
export type Provider = {
  id: string;
  name: string;
  base: string;
  protocol: "openai" | "gemini" | "anthropic";
  responses: boolean;
  models: string[];
  details?: Details;
  key: string;
};
export type Answer = {
  origin?: string;
  requestId?: string;
  completedAt?: number;
  inFlight?: boolean;
  inputTokens?: number;
  estimateIn?: number;
  text: string;
  thought: string;
  model: string;
  provider: string;
  saved?: boolean;
  error?: string;
  tokens?: number;
};
export type Turn = {
  origin?: string;
  files?: FileRef[];
  prompt: string;
  answers: Answer[];
  index: number;
};
export type Picked = { provider: string; model: string };
export type Chat = Picked & {
  id: string;
  title: string;
  pin?: boolean;
  unread?: boolean;
  rank?: number;
  draft?: string;
  draftFiles?: FileRef[];
  deletedAt?: number;
  contextFrom?: number;
  updated: number;
  turns: Turn[];
};
type Modal =
  | "sync"
  | "backup"
  | "services"
  | "shortcuts"
  | "appearance"
  | "preferences"
  | "general"
  | "trash"
  | "usage"
  | "storage"
  | "about"
  | "search"
  | "saved"
  | "rename"
  | "delete"
  | null;
type Job = { id: string; chat: string };
type State = {
  language?: string;
  providers: Provider[];
  chats: Chat[];
  trash: Chat[];
  isolated: boolean;
  fontSize: number;
  active: string;
  selected: Picked;
  jobs: Record<string, Job>;
  batch: string[] | null;
  width: string;
  compression: string;
  modal: Modal;
  target?: Chat;
  toast: string;
  ready: boolean;
  failure?: string;
  theme: string;
  tokens: boolean;
  efforts: Record<string, string>;
  web: boolean;
  strict: boolean;
};
export const uid = () => crypto.randomUUID();
export const useApp = create<State>(() => ({
  jobs: {},
  batch: null,
  width: localStorage.width || "standard",
  compression: localStorage.compression || "extract",
  providers: [],
  chats: [],
  trash: [],
  isolated: localStorage.isolated === "true",
  fontSize: Number(localStorage.fontSize) || 16,
  active: "",
  selected: { provider: "", model: "" },
  modal: null,
  toast: "",
  ready: false,
  theme: localStorage.theme || "auto",
  tokens: localStorage.tokens !== "false",
  efforts: JSON.parse(localStorage.efforts || "{}"),
  web: true,
  strict: localStorage.strict === "true",
}));
export const set = useApp.setState,
  get = useApp.getState;
export const current = (s: State) => s.chats.find((c) => c.id === s.active);
export const picked = (s: State) =>
  s.providers.find((p) => p.id === s.selected.provider);
export const modelKey = (p: Picked) => p.provider + "/" + p.model;
export function nickname(id: string) {
  return id
    .split("/")
    .at(-1)!
    .replace(/^gpt-/i, "GPT-")
    .replace(
      /^(claude|gemini|deepseek|qwen)-/i,
      (_, name: string) =>
        ({
          claude: "Claude ",
          gemini: "Gemini ",
          deepseek: "DeepSeek ",
          qwen: "Qwen ",
        })[name.toLowerCase()] || "",
    )
    .replace(
      /[- ](flash|sol|mini|pro|sonnet|opus|haiku|max|nano|chat|reasoner)(?=-|$)/gi,
      (_, s: string) => " " + s[0].toUpperCase() + s.slice(1),
    );
}
let timer = 0;
export function toast(message: string) {
  set({ toast: tr(message) });
  clearTimeout(timer);
  timer = window.setTimeout(() => set({ toast: "" }), 2800);
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(tr("已复制"));
  } catch {
    toast(tr("无法访问剪贴板"));
  }
}
export const modal = (modal: Modal, target?: Chat) => set({ modal, target });
export function valid(providers: Provider[], choice?: Picked): Picked {
  if (
    choice &&
    providers.some(
      (p) => p.id === choice.provider && p.models.includes(choice.model),
    )
  )
    return { provider: choice.provider, model: choice.model };
  const p = providers[0];
  return { provider: p?.id || "", model: p?.models[0] || "" };
}
export const defaultChoice = (ps: Provider[]) =>
  valid(ps, JSON.parse(localStorage.preferred || "null"));
export async function init() {
  window.requestIdleCallback(()=>void loadCatalog().catch(() => toast(tr("目录加载失败，可手动填写模型信息"))),{timeout:1200});
  try {
    const [providers, all] = await invoke<[Provider[], Chat[]]>("initialize");
    for(const chat of all){
      const last=chat.turns.at(-1);
      const answer=last?.answers[last.index];
      if(answer?.inFlight&&!get().jobs[chat.id]){delete answer.inFlight;answer.error=tr("上次生成中断")}
    }
    const chats = all.filter((c) => !c.deletedAt);
    const trash = all
      .filter((c) => !!c.deletedAt)
      .sort((a, b) => b.deletedAt! - a.deletedAt!);
    const chat =
      localStorage.start !== "new"
        ? chats.find((c) => c.id === localStorage.last)
        : undefined;
    set({
      providers,
      chats,
      trash,
      active: chat?.id || "",
      selected: chat ? valid(providers, chat) : defaultChoice(providers),
      ready: true,
    });
    set({ web: localStorage["web:" + modelKey(get().selected)] !== "false" });
    void purgeExpired();
  } catch (e) {
    set({ failure: String(e) });
  }
}
export function openChat(chat?: Chat) {
  const s = get();
  if (chat?.unread) save({ ...chat, unread: false });
  localStorage.last = chat?.id || "";
  set({
    active: localStorage.last,
    batch: null,
    modal: null,
    selected: chat ? valid(s.providers, chat) : defaultChoice(s.providers),
    web:
      localStorage[
        "web:" +
          modelKey(chat ? valid(s.providers, chat) : defaultChoice(s.providers))
      ] !== "false",
  });
}
const queue = new Map<string, Promise<void>>();
export async function waitForWrites() {
  await Promise.all([...queue.values()]);
}
function persist(id: string, chat: Chat) {
  const job = get().jobs[id];
  if (job && chat.turns.length) {
    const turns = chat.turns.slice(),
      last = turns[turns.length - 1];
    const answers = last.answers.slice(),
      answer = answers[last.index];
    if (!answer.requestId && !answer.error) {
      answers[last.index] = { ...answer, error: tr("上次生成已中断") };
      turns[turns.length - 1] = { ...last, answers };
      chat = { ...chat, turns };
    }
  }
  const next = (queue.get(id) || Promise.resolve())
    .then(() => invoke<void>("save_chat", { chat }))
    .catch((e) => toast(tr("保存失败 · ") + String(e)));
  queue.set(id, next);
  void next.then(() => {
    if (queue.get(id) === next) queue.delete(id);
  });
  return next;
}
export function save(chat: Chat, write = true) {
  const chats = get().chats;
  const found = chats.some((c) => c.id === chat.id);
  set({
    chats: found
      ? chats.map((c) => (c.id === chat.id ? chat : c))
      : [chat, ...chats],
  });
  if (write) return persist(chat.id, chat);
}
export async function remove(chat: Chat) {
  if (get().jobs[chat.id]) return toast(tr("请先停止生成"));
  if (trashBusy) return;
  trashBusy = true;
  await queue.get(chat.id);
  try {
    const item = {
      ...get().chats.find((c) => c.id === chat.id)!,
      deletedAt: Date.now(),
    };
    if (!item.id) return;
    await invoke("save_chat", { chat: item });
    if (chat.id === get().active) openChat();
    set({
      chats: get().chats.filter((c) => c.id !== chat.id),
      trash: [item, ...get().trash],
      modal: null,
    });
    toast(tr("已移入回收站"));
  } catch (e) {
    toast(String(e));
  } finally {
    trashBusy = false;
  }
}
export const retention = () =>
  Math.max(1, Math.min(365, Math.trunc(+localStorage.retention || 30)));
export const expired = (days: number) =>
  get().trash.filter((c) => c.deletedAt! <= Date.now() - days * 86400000);
let trashBusy = false;
export async function purge(items: Chat[]) {
  if (!items.length) return;
  if (trashBusy) throw Error(tr("回收站正在更新"));
  trashBusy = true;
  try {
    const ids = items.map((c) => c.id);
    await invoke("purge_trash", { ids });
    set({ trash: get().trash.filter((c) => !ids.includes(c.id)) });
  } finally {
    trashBusy = false;
  }
}
export async function purgeExpired() {
  try {
    await purge(expired(retention()));
  } catch (e) {
    toast(String(e));
  }
}
export async function restoreChat(item: Chat) {
  if (trashBusy || !get().trash.includes(item)) return;
  trashBusy = true;
  try {
    const chat = { ...item, deletedAt: undefined };
    await invoke("save_chat", { chat });
    set({
      chats: [chat, ...get().chats],
      trash: get().trash.filter((c) => c.id !== item.id),
    });
    toast(tr("对话已恢复"));
  } catch (e) {
    toast(String(e));
  } finally {
    trashBusy = false;
  }
}
export function historyFor(
  chat: Chat | undefined,
  end?: number,
  isolate = get().isolated,
) {
  if (!chat) return [];
  return chat.turns.slice(chat.contextFrom || 0, end).filter((t) => {
    const a = t.answers[t.index];
    return !!a.text && !a.error && (!isolate || sameSource(t));
  });
}
export function setContext(from: number) {
  const chat = current(get());
  if (!chat || get().jobs[chat.id]) return;
  save({ ...chat, contextFrom: from });
  toast(
    !from
      ? tr("已恢复完整上下文")
      : from === chat.turns.length
        ? tr("下条消息将从零开始")
        : tr("已更新上下文起点"),
  );
}
export function select(choice: Picked) {
  set({
    selected: choice,
    web: localStorage["web:" + modelKey(choice)] !== "false",
  });
  const chat = current(get());
  if (chat) save({ ...chat, ...choice });
}
export function updateTurn(chat: Chat, i: number, turn: Turn) {
  const turns = chat.turns.slice();
  turns[i] = turn;
  save({ ...chat, turns });
}
export function branch(chat: Chat, i: number) {
  const c = {
    ...chat,
    id: uid(),
    title: chat.title + tr(" · 分支"),
    updated: Date.now(),
    turns: chat.turns.slice(0, i + 1),
    contextFrom: Math.min(chat.contextFrom || 0, i + 1),
    pin: false,
  };
  save(c);
  openChat(c);
}
const stopping = new Set<string>();
export function stopJob(chatId: string) {
  const id = get().jobs[chatId]?.id;
  if (id) {
    stopping.add(id);
    void invoke("cancel", { id }).catch((e) => toast(String(e)));
  }
}
export function stop() {
  stopJob(get().active);
}
export function estimate(text: string) {
  const nonLatin = text.match(/[^\x00-\x7F]/gu)?.length || 0;
  return Math.ceil(nonLatin + (text.length - nonLatin) / 4);
}
type Delta = {
  input: number | null;
  text: string;
  thought: string;
  tokens: number | null;
};
export async function run(
  prompt: string,
  retry = false,
  origin?: Chat,
  files: FileRef[] = [],
  isolate = get().isolated,
  quick = false,
  resume = false,
) {
  const s = get();
  const choice = s.selected;
  if (
    s.jobs[origin?.id || s.active] ||
    (!prompt.trim() && !files.length) ||
    !choice.provider
  )
    return;
  const effort = currentEffort(
    meta(picked(s), choice.model).steps,
    s.efforts[modelKey(choice)],
  );
  const old = origin || current(s);
  const turns = old?.turns.slice() || [];
  const prev = retry ? turns.pop() : undefined;
  const messages = outgoing(old, turns.length, prompt, files, isolate).flatMap(
    (t) => {
      const a = t.answers[t.index];
      return a.text
        ? [
            { role: "user", content: t.prompt, files: t.files },
            { role: "assistant", content: a.text },
          ]
        : [];
    },
  );
  messages.push({ role: "user", content: prompt, files });
  const originId = sourceOf(picked(s));
  let answer: Answer = { ...choice, inFlight:true, origin: originId, text: "", thought: "" };
  const answers = prev?.answers || [];
  const partial = resume && prev ? prev.answers[prev.index] : undefined;
  if (partial?.text) {
    if (isolate && partial.origin !== originId) return toast(tr("跨服务商隔离中，请重新输入问题"));
    messages.push({role:"assistant",content:partial.text},{role:"user",content:tr("从上次中断处继续回答，不要重复已有内容。")});
    answer.text = partial.text;
  }
  const id = uid(),
    chatId = old?.id || uid();
  const chat: Chat = {
    title: prompt.slice(0, 42) || files[0]?.name || tr("附件"),
    ...old,
    ...choice,
    draft: retry ? old?.draft : undefined,
    draftFiles: retry ? old?.draftFiles : undefined,
    id: chatId,
    contextFrom: Math.min(old?.contextFrom || 0, turns.length),
    updated: Date.now(),
    turns,
  };
  const makeTurn = () => ({
    origin: prev ? prev.origin || "unknown" : originId,
    prompt,
    files,
    answers: [...answers, answer],
    index: answers.length,
  });
  const initial = { ...chat, turns: [...turns, makeTurn()] };
  const events = new Channel<Delta>();
  let lastSave = Date.now(),
    tick = 0,
    finished = false;
  function flush(write = false) {
    tick = 0;
    const latest = get().chats.find((c) => c.id === chatId);
    if (latest)
      save(
        { ...latest, turns: [...latest.turns.slice(0, -1), makeTurn()] },
        write,
      );
  }
  events.onmessage = (delta) => {
    if (finished) return;
    answer = {
      ...answer,
      text: answer.text + delta.text,
      thought: answer.thought + delta.thought,
      tokens: delta.tokens ?? answer.tokens,
      inputTokens: delta.input ?? answer.inputTokens,
    };
    if (!tick)
      tick = window.setTimeout(() => {
        const checkpoint = Date.now() - lastSave > 3000;
        if (checkpoint) lastSave = Date.now();
        flush(checkpoint);
      }, get().active === chatId && !document.hidden ? Math.min(155,40+answer.text.length/180) : 360);
  };
  try {
    if (!quick) localStorage.last = chatId;
    set({
      active: chatId,
      jobs: { ...get().jobs, [chatId]: { id, chat: chatId } },
    });
    save(initial, false);
    await persist(chatId, initial);
    if (stopping.has(id)) throw tr("已停止生成");
    await invoke("generate", {
      request: {
        id,
        ...choice,
        messages,
        effort: effort ?? null,
        web: s.web && meta(picked(s), choice.model).search,
      },
      events,
    });
    if (!answer.text || (partial && answer.text === partial.text)) throw tr("没有收到文本回复");
    if (answer.text)
      answer = {
        ...answer,
        requestId: id,
        completedAt: Date.now(),
        estimateIn: messages.reduce((n, m) => n + estimate(m.content), 0),
      };
  } catch (e) {
    answer = { ...answer, error: tr(String(e)) };
  } finally {
    answer={...answer,inFlight:undefined};
    finished = true;
    stopping.delete(id);
    clearTimeout(tick);
    try {
      flush(true);
    } finally {
      const jobs = { ...get().jobs };
      if (jobs[chatId]?.id === id) delete jobs[chatId];
      set({ jobs });
    }
    const ended = get().chats.find((c) => c.id === chatId);
    if (
      ended &&
      (quick || get().active !== chatId) &&
      answer.text &&
      !answer.error
    )
      save({ ...ended, unread: true });
    await queue.get(chatId);
  }
}
export const sourceOf = (p?: Provider) =>
  p ? JSON.stringify([p.id, p.base.replace(/\/+$/, ""), p.protocol]) : "";
export function sameSource(t: Turn) {
  const dest = sourceOf(picked(get()));
  return !!dest && t.origin === dest && t.answers[t.index].origin === dest;
}
const cost = (text: string, files?: FileRef[]) =>
  6 +
  estimate(text) +
  (files || []).reduce(
    (n, f) => n + (f.mime === "application/pdf" ? Math.ceil(f.size / 3) : 1024),
    0,
  );
const turnCost = (t: Turn) =>
  cost(t.prompt, t.files) + cost(t.answers[t.index].text);
function limit() {
  return meta(picked(get()), get().selected.model).limit;
}
export function contextRatio(c: Chat, prompt = "", files?: FileRef[]) {
  return (
    (cost(prompt, files) + historyFor(c).reduce((n, t) => n + turnCost(t), 0)) /
    limit()
  );
}
export function outgoing(
  chat: Chat | undefined,
  end: number | undefined,
  prompt: string,
  files: FileRef[],
  isolate: boolean,
) {
  const list = historyFor(chat, end, isolate);
  const method = get().compression,
    max = limit(),
    used = cost(prompt, files);
  if (
    method === "off" ||
    !list.length ||
    used + list.reduce((n, t) => n + turnCost(t), 0) < max * 0.85
  )
    return list;
  let i = list.length,
    budget = max * 0.68 - used;
  while (i > 0 && budget >= turnCost(list[i - 1]))
    budget -= turnCost(list[--i]);
  const recent = list.slice(i);
  if (method === "extract") {
    const cut = (s: string) =>
      s.length <= 180 ? s : s.slice(0, 96) + " … " + s.slice(-80);
    budget += max * 0.14;
    const notes: string[] = [];
    for (const t of list.slice(0, i).reverse()) {
      const line =
        "Q: " + cut(t.prompt) + "\nA: " + cut(t.answers[t.index].text);
      budget -= cost(line);
      if (budget < 0) break;
      notes.unshift(line);
    }
    if (notes.length) {
      const last = list[i - 1];
      recent.unshift({
        ...last,
        origin: list.slice(0, i).every(sameSource) ? last.origin : "",
        files: [],
        prompt: "[Earlier excerpts]\n" + notes.join("\n"),
        answers: [{ ...last.answers[last.index], text: "[End of excerpts]" }],
        index: 0,
      });
    }
  }
  return recent;
}
export async function batchRemove(ids: string[]) {
  const valid = ids.filter((id) => !get().jobs[id]);
  for (const id of valid) {
    const chat = get().chats.find((c) => c.id === id);
    if (chat) await remove(chat);
  }
  set({ batch: null });
  if (valid.length !== ids.length) toast(tr("已跳过生成中的对话"));
}
