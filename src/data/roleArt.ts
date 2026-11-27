import type { PlayerView, RoleId } from '../types'
import { ROLES, roleCodexNum } from './roles'

/** 立繪放在 public/codex/{編號}.webp，跟角色圖鑑的編號一致（1–133）。 */
const BASE = import.meta.env.BASE_URL

export function codexArt(num: number): string {
  return `${BASE}codex/${num}.webp`
}

export function roleArt(role: RoleId | null | undefined): string | null {
  const num = roleCodexNum(role)
  return num ? codexArt(num) : null
}

/** 警長、白痴翻牌等「職位」在圖鑑裡的編號。 */
export const TITLE_NUM = {
  sheriff: 124,
  deputySheriff: 125,
  idiot: 6,
} as const

export interface PublicIdentity {
  num: number
  name: string
  art: string
}

/**
 * 只回傳「所有人都已經知道」的身分：
 * - 遊戲結束全公開、或房規開啟死亡後公開身分時，view 會帶 role
 * - 警長（投票選出）、白痴（翻牌）本身就是公開資訊
 * 尚未公開的玩家回傳 null，聊天室就只顯示名字。
 */
export function publicIdentityOf(p: PlayerView | undefined): PublicIdentity | null {
  if (!p) return null
  if (p.role) {
    const num = roleCodexNum(p.role)
    if (num) return { num, name: ROLES[p.role].name, art: codexArt(num) }
  }
  if (p.sheriff) {
    return { num: TITLE_NUM.sheriff, name: '警長', art: codexArt(TITLE_NUM.sheriff) }
  }
  if (p.revealedIdiot) {
    return { num: TITLE_NUM.idiot, name: '白痴', art: codexArt(TITLE_NUM.idiot) }
  }
  return null
}
