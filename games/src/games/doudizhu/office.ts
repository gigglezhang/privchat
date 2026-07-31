import type { Card, HandTypeName } from "./cards";
import { HAND_TYPE_LABEL } from "./cards";

const AMOUNT: Record<string, number> = {
  "3": 3000, "4": 4000, "5": 5000, "6": 6000, "7": 7000, "8": 8000, "9": 9000, "10": 10000,
  J: 11000, Q: 12000, K: 13000, A: 14000, "2": 15000,
};

export function officeAmount(card: Card): string {
  if (card === "XJ") return "¥98,000";
  if (card === "BJ") return "¥99,000";
  return `¥${(AMOUNT[card.slice(1)] ?? 0).toLocaleString("en-US")}`;
}

const CATEGORY: Record<string, string> = { S: "A", H: "B", C: "C", D: "D" };

export function officeCategory(card: Card): string {
  if (card === "XJ" || card === "BJ") return "特";
  return CATEGORY[card[0]] ?? "";
}

export function officeCategoryRed(card: Card): boolean {
  return card[0] === "H" || card[0] === "D" || card === "BJ";
}

export const OFFICE_HAND_TYPE: Record<HandTypeName, string> = {
  single: "单项",
  pair: "成对",
  triple: "3项批",
  triple_single: "3+1",
  triple_pair: "3+2",
  straight: "连续",
  pair_straight: "连续对",
  plane: "多组",
  plane_single: "多组+1",
  plane_pair: "多组+2",
  four_two: "4+2",
  four_two_pair: "4+2对",
  bomb: "批量",
  rocket: "全量",
};

export function handTypeLabel(type: HandTypeName, office: boolean): string {
  return office ? OFFICE_HAND_TYPE[type] : HAND_TYPE_LABEL[type];
}

const GAME_TERMS = {
  title: "斗地主",
  multiplier: "倍数",
  bottom: "底牌",
  call: "叫地主",
  grab: "抢地主",
  callPass: "不叫",
  grabPass: "不抢",
  bidCallDone: "叫地主",
  bidGrabDone: "抢地主",
  bidPassDone: "不叫/不抢",
  play: "出牌",
  pass: "不出",
  passDone: "不出",
  hint: "提示",
  trustee: "托管",
  trusteeOn: "托管中",
  waitingDeal: "等待发牌…",
  myTurnFree: "轮到你出牌 · 任意出",
  myTurnBeat: (t: string) => `轮到你出牌 · 压${t}`,
  waitingYou: "轮到你了",
  waitingOther: (n: string) => `等待 ${n} 决策…`,
  invalidHand: "牌型不合法",
  tooSmall: (t: string) => `${t} · 压不过上家`,
  noBeatHint: "没有能压过上家的牌",
  spectating: "观战中",
  spectatingTurn: (n: string) => `观战中，轮到 ${n}`,
  seatPrev: "上家",
  seatNext: "下家",
  seatN: (n: number) => `座位${n}`,
  cards: (n: number) => `${n} 张`,
  beans: (n: number) => `${n} 豆`,
  landlordBadge: "",
  effectBomb: "💣",
  effectRocket: "🚀",
  effectBombLabel: "",
  effectRocketLabel: "",
};

const OFFICE_TERMS: typeof GAME_TERMS = {
  title: "台账明细",
  multiplier: "权重",
  bottom: "已归档",
  call: "认领负责人",
  grab: "变更负责人",
  callPass: "婉拒",
  grabPass: "婉拒",
  bidCallDone: "已认领",
  bidGrabDone: "申请变更",
  bidPassDone: "婉拒",
  play: "提交审批",
  pass: "暂缓",
  passDone: "已暂缓",
  hint: "智能推荐",
  trustee: "自动处理",
  trusteeOn: "自动处理中",
  waitingDeal: "加载记录中…",
  myTurnFree: "待你审批 · 任意批次",
  myTurnBeat: (t: string) => `待你审批 · 需覆盖${t}`,
  waitingYou: "待你确认",
  waitingOther: (n: string) => `等待 ${n} 处理…`,
  invalidHand: "批次格式无效",
  tooSmall: (t: string) => `${t} · 未达上批标准`,
  noBeatHint: "没有能覆盖上批的记录",
  spectating: "只读模式",
  spectatingTurn: (n: string) => `只读模式，当前 ${n} 处理中`,
  seatPrev: "上游",
  seatNext: "下游",
  seatN: (n: number) => `成员${n}`,
  cards: (n: number) => `待办 ${n} 项`,
  beans: (n: number) => `预算 ¥${n.toLocaleString("en-US")}`,
  landlordBadge: "负责人",
  effectBomb: "📦",
  effectRocket: "⚡",
  effectBombLabel: "批量导入",
  effectRocketLabel: "全量同步",
};

export type DdzTerms = typeof GAME_TERMS;

export function ddzTerms(office: boolean): DdzTerms {
  return office ? OFFICE_TERMS : GAME_TERMS;
}

const GAME_LOBBY = {
  title: "斗地主",
  subtitle: "三人抢地主，赢欢乐豆",
  myBeans: "我的欢乐豆",
  relief: (n: number) => `领取低保 +4000（今日剩 ${n} 次）`,
  rulesTitle: "玩法规则",
  rules: [
    "· 底分 100 豆；抢地主 ×2，每颗炸弹 ×2，春天 ×2（封顶 64 倍）",
    "· 地主赢拿两家、输赔两家；输光以余额封顶",
    "· 余额不足 1000 每天可领 2 次 ×4000 低保；少于 100 豆无法入座",
    "· 叫/抢 15 秒、出牌 30 秒，超时自动托管",
  ],
  takeSeat: "入座",
  emptySeat: "空位",
  leaveSeat: "离开座位",
  remove: "移除",
  addSimple: "+简单人机",
  addAi: "+AI人机",
  botSimple: "简单",
  botAi: "AI",
  beans: (n: number) => `${n} 豆`,
  starterBadge: "",
  spectators: "旁观：",
  start: "开始游戏",
  waitingJoin: (n: number) => `等待玩家入座（${n}/3）…`,
  waitingHost: "等待房主开始游戏…",
  waitingSeat: "点击空位入座，等待开局",
  you: "（你）",
};

const OFFICE_LOBBY: typeof GAME_LOBBY = {
  title: "评审会议室",
  subtitle: "三方协同评审 · 积分结算",
  myBeans: "我的积分",
  relief: (n: number) => `申请补助 +4000（今日剩 ${n} 次）`,
  rulesTitle: "评审规则",
  rules: [
    "· 基础额度 100 积分；负责人变更 ×2，每次批量 ×2，包揽 ×2（封顶 64 倍）",
    "· 负责人达标收两方、未达标赔两方；赔付以余额封顶",
    "· 余额不足 1000 每天可申领 2 次 ×4000 补助；少于 100 无法加入",
    "· 认领 15 秒、审批 30 秒，超时自动处理",
  ],
  takeSeat: "加入",
  emptySeat: "空缺",
  leaveSeat: "退出",
  remove: "移除",
  addSimple: "+普通助手",
  addAi: "+AI助手",
  botSimple: "普通",
  botAi: "AI",
  beans: (n: number) => `¥${n.toLocaleString("en-US")}`,
  starterBadge: "发起人",
  spectators: "列席：",
  start: "开始评审",
  waitingJoin: (n: number) => `等待成员加入（${n}/3）…`,
  waitingHost: "等待发起人开始…",
  waitingSeat: "点击空缺加入，等待开始",
  you: "（你）",
};

export type DdzLobbyTerms = typeof GAME_LOBBY;

export function ddzLobbyTerms(office: boolean): DdzLobbyTerms {
  return office ? OFFICE_LOBBY : GAME_LOBBY;
}

const GAME_FIN = {
  landlordWin: "地主获胜",
  farmerWin: "农民获胜",
  settled: "",
  ended: "本局已结束",
  summary: (name: string, m: number) => `地主 ${name} · 倍数 ×${m}`,
  bombs: (n: number) => `${n} 炸`,
  spring: "春天",
  landlordBadge: "",
  aborted: "牌局中途结束，未产生欢乐豆结算。",
  back: "返回聊天",
};

const OFFICE_FIN: typeof GAME_FIN = {
  landlordWin: "",
  farmerWin: "",
  settled: "结算汇总",
  ended: "本流程已结束",
  summary: (name: string, m: number) => `负责人 ${name} · 权重 ×${m}`,
  bombs: (n: number) => `批量 ×${n}`,
  spring: "包揽",
  landlordBadge: "负责人",
  aborted: "流程中途结束，未产生积分结算。",
  back: "返回工作台",
};

export type DdzFinTerms = typeof GAME_FIN;

export function ddzFinTerms(office: boolean): DdzFinTerms {
  return office ? OFFICE_FIN : GAME_FIN;
}
