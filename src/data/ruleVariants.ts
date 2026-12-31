import type { GameConfig, RoleId } from '../types.ts'
import { ROLE_SPECS } from './roleSpecs.ts'

export interface RoleVariant {
  id: string
  name: string
  desc: string
}

/** 每個有版本差異的角色：主流熱門版（預設）+ 本遊戲家規版（保留舊行為）。 */
export const ROLE_VARIANTS: Partial<Record<RoleId, RoleVariant[]>> = {
  seer: [
    { id: 'mainstream', name: '主流熱門版', desc: '查陣營；隱狼顯示好人；查妖狐妖狐死亡。' },
    { id: 'house', name: '本遊戲家規版', desc: '查妖狐不致死（舊家規選項）。' },
  ],
  witch: [
    { id: 'mainstream', name: '主流熱門版', desc: '全程不可自救；一晚一瓶；解藥用完不再告知刀口。' },
    { id: 'first-night', name: '首夜自救版', desc: '只有第一晚可自救（線下常見約定）。' },
    { id: 'house', name: '本遊戲家規版', desc: '全程可自救（舊行為）。' },
  ],
  hunter: [
    { id: 'mainstream', name: '主流熱門版', desc: '被毒/殉情/魅惑/決鬥/自爆帶走不能開槍。' },
    { id: 'house', name: '本遊戲家規版', desc: '除被毒外死亡皆可開槍（舊行為）。' },
  ],
  guard: [
    { id: 'mainstream', name: '主流熱門版', desc: '可守自己、不可連守；同守同救死亡。' },
    { id: 'house', name: '本遊戲家規版', desc: '可連守同一人；同守同救不死。' },
  ],
  idiot: [
    { id: 'mainstream', name: '主流熱門版', desc: '被放逐翻牌免死，之後失去投票權。' },
    { id: 'house', name: '本遊戲家規版', desc: '翻牌免死後仍可投票。' },
  ],
  knight: [
    { id: 'mainstream', name: '主流熱門版', desc: '戳中狼人狼死並直接天黑；戳好人騎士死、白天繼續。' },
    { id: 'house', name: '本遊戲家規版', desc: '決鬥後不中斷白天討論與投票（舊行為）。' },
  ],
  elder: [
    { id: 'mainstream', name: '主流熱門版', desc: '民坑；需被狼刀兩次才死；被非狼方式殺死時好人技能被封印。' },
    { id: 'house', name: '本遊戲家規版', desc: '多承受一次狼刀，無技能封印（舊行為）。' },
  ],
  raven: [
    { id: 'mainstream', name: '主流熱門版', desc: '每晚詛咒一人隔天多一票，不可連咒同一人。' },
    { id: 'house', name: '本遊戲家規版', desc: '可連續詛咒同一人。' },
  ],
  bearTamer: [
    { id: 'mainstream', name: '主流熱門版', desc: '以左右相鄰存活玩家判定熊咆哮。' },
    { id: 'house', name: '本遊戲家規版', desc: '以原始座位左右鄰判定（死者不跳過）。' },
  ],
  gravekeeper: [
    { id: 'mainstream', name: '主流熱門版', desc: '第二晚起得知被放逐者陣營。' },
    { id: 'house', name: '本遊戲家規版', desc: '得知被放逐者完整角色。' },
  ],
  wolf: [
    { id: 'mainstream', name: '主流熱門版', desc: '可自爆、自刀、空刀（受全域開關控制）。' },
    { id: 'house', name: '本遊戲家規版', desc: '不可自爆/自刀/明確空刀（舊行為）。' },
  ],
  wolfKing: [
    { id: 'mainstream', name: '主流熱門版', desc: '死亡開槍；被毒/自爆/殉情/決鬥封槍。' },
    { id: 'house', name: '本遊戲家規版', desc: '除被毒外死亡皆可開槍。' },
  ],
  whiteWolfKing: [
    { id: 'mainstream', name: '主流熱門版', desc: '白天發言階段自爆帶人並天黑。' },
    { id: 'house', name: '本遊戲家規版', desc: '發言/投票/警長選舉皆可自爆帶人（舊行為）。' },
  ],
  hiddenWolf: [
    { id: 'mainstream', name: '主流熱門版', desc: '不與狼隊互認、不帶刀；其他狼全滅後繼承刀；查驗顯示好人。' },
    { id: 'house', name: '本遊戲家規版', desc: '與狼隊互認帶刀，僅查驗顯示好人（舊行為）。' },
  ],
  wolfBeauty: [
    { id: 'mainstream', name: '主流熱門版', desc: '每晚魅惑不可連魅；不可自爆/自刀；出局魅惑者殉情且封技能。' },
    { id: 'house', name: '本遊戲家規版', desc: '魅惑殉情者仍可發動死亡技能。' },
  ],
  cupid: [
    { id: 'mainstream', name: '主流熱門版', desc: '情侶異陣營時情侶+邱比特為第三方；剩情侶或情侶+邱比特獲勝。' },
    { id: 'house', name: '本遊戲家規版', desc: '只剩情侶兩人獲勝（舊行為）。' },
  ],
  joker: [
    { id: 'mainstream', name: '主流熱門版', desc: '被投票放逐立即獲勝。' },
    { id: 'house', name: '本遊戲家規版', desc: '被放逐或被開槍/決鬥帶走皆獲勝。' },
  ],
  fox: [
    { id: 'mainstream', name: '主流熱門版', desc: '免疫狼刀、被查驗死亡；任一方達勝利條件時存活即獨勝。' },
    { id: 'house', name: '本遊戲家規版', desc: '第三方全滅好狼後才勝（舊行為）。' },
  ],
  codex12: [
    { id: 'mainstream', name: '主流熱門版（攝夢人）', desc: '每晚攝夢一人免疫夜傷；連攝兩晚夢死；攝夢人夜死夢遊者陪葬。' },
    { id: 'house', name: '本遊戲家規版', desc: '通用守護機制。' },
  ],
  codex16: [
    { id: 'mainstream', name: '主流熱門版（魔術師）', desc: '每晚交換兩人號碼，當晚技能目標互換；每人整局只能被換一次。' },
    { id: 'house', name: '本遊戲家規版', desc: '通用複製身分機制。' },
  ],
  codex18: [
    { id: 'mainstream', name: '主流熱門版（獵魔人）', desc: '第二晚起狩獵：狼死、好人則獵魔人死；免疫女巫毒。' },
    { id: 'house', name: '本遊戲家規版', desc: '通用每晚攻擊機制。' },
  ],
  codex54: [
    { id: 'mainstream', name: '主流熱門版（黑狼王）', desc: '同狼王：死亡開槍，被毒/自爆封槍，無額外夜刀。' },
    { id: 'house', name: '本遊戲家規版', desc: '通用每晚攻擊機制。' },
  ],
  codex58: [
    { id: 'mainstream', name: '主流熱門版（石像鬼）', desc: '不與狼隊互認帶刀；每晚查完整身分。' },
    { id: 'house', name: '本遊戲家規版', desc: '與狼隊互認帶刀+通用查驗。' },
  ],
  codex59: [
    { id: 'mainstream', name: '主流熱門版（惡靈騎士）', desc: '夜間免疫；被預言家查驗則預言家死、被女巫毒則女巫死（各反傷一次）。' },
    { id: 'house', name: '本遊戲家規版', desc: '通用查驗機制。' },
  ],
  codex60: [
    { id: 'mainstream', name: '主流熱門版（機械狼）', desc: '不與狼隊互認；整局學習一人技能一次；其他狼全滅後帶刀；不可自爆。' },
    { id: 'house', name: '本遊戲家規版', desc: '通用複製身分機制。' },
  ],
}

// 專屬角色版本：主流版依 roleSpecs 結算，家規版保留原通用機制
for (const [role, spec] of Object.entries(ROLE_SPECS)) {
  if (!ROLE_VARIANTS[role as RoleId]) {
    ROLE_VARIANTS[role as RoleId] = [
      { id: 'mainstream', name: spec!.src === 'C' ? '專屬版（家規設計）' : '主流熱門版', desc: spec!.desc },
      { id: 'house', name: '本遊戲家規版', desc: '原通用機制套皮（舊行為）。' },
    ]
  }
}

export function variantFor(role: RoleId, config: Pick<GameConfig, 'roleVariants'>): RoleVariant {
  const list = ROLE_VARIANTS[role]
  if (!list?.length) return { id: 'mainstream', name: '主流熱門版', desc: '依主流規則。' }
  return list.find((v) => v.id === config.roleVariants?.[role]) ?? list[0]
}

export function isHouse(role: RoleId, config: Pick<GameConfig, 'roleVariants'>): boolean {
  return variantFor(role, config).id === 'house'
}

export function sanitizeRoleVariants(raw: unknown): Partial<Record<RoleId, string>> {
  const out: Partial<Record<RoleId, string>> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [role, id] of Object.entries(raw as Record<string, unknown>)) {
    const list = ROLE_VARIANTS[role as RoleId]
    if (list && typeof id === 'string' && list.some((v) => v.id === id) && id !== list[0].id) {
      out[role as RoleId] = id
    }
  }
  return out
}

export const GLOBAL_RULE_OPTIONS = {
  winCondition: [
    { id: 'edge', name: '屠邊（主流）', desc: '狼殺光所有神職或所有平民即勝。' },
    { id: 'city', name: '屠城（家規）', desc: '狼須淘汰所有好人與第三方。' },
  ],
  sheriffMode: [
    { id: 'full', name: '完整警長制（主流）', desc: '上警/退水/警下投票/PK/警徽移交撕毀/雙爆吞警徽。' },
    { id: 'simple', name: '簡化警長（家規）', desc: '全員投票選警長 1.5 票，死後警徽失效。' },
    { id: 'off', name: '不選警長', desc: '本局沒有警長。' },
  ],
  tieVote: [
    { id: 'pk', name: '平票 PK（主流）', desc: '平票者再投一次，再平無人出局。' },
    { id: 'none', name: '平票無人出局（家規）', desc: '第一次平票即無人放逐。' },
  ],
  thirdPartyWin: [
    { id: 'mainstream', name: '第三方主流', desc: '妖狐存活獨勝、邱比特跟隨情侶。' },
    { id: 'house', name: '第三方家規', desc: '第三方須等好狼全退場。' },
  ],
  genericMechanicMode: [
    { id: 'limited', name: '通用角色限次版（主流強度）', desc: '查驗只看陣營、強力技能整局一次、禁言不禁票。' },
    { id: 'house', name: '通用角色家規版', desc: '每晚無限次、查完整身分（舊行為）。' },
  ],
} as const
