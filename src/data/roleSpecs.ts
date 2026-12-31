// 專屬技能規格表（2026-12-31 研究後實作）
// src: A=熱門且大致一致 B=近似/跨遊戲來源 C=查無一致版本，家規設計（遊戲內標示）
// 主流版依此表結算；家規版保留原通用機制。研究來源見 ~/workspace/werewolf/research/*.md
import type { RoleId } from '../types.ts'

export interface RoleSpec {
  k: string
  desc: string
  src: 'A' | 'B' | 'C'
  uses?: number
  start?: number
  noRepeat?: boolean
  target?: 'other' | 'any' | 'dead' | 'two' | 'none'
  passive?: boolean
  p?: Record<string, number | string | boolean>
}

const S = (k: string, desc: string, src: RoleSpec['src'], extra: Partial<RoleSpec> = {}): RoleSpec => ({ k, desc, src, ...extra })

export const ROLE_SPECS: Partial<Record<RoleId, RoleSpec>> = {
  // A 好人特殊
  codex13: S('pureWhite', '每晚查驗具體身分；第二晚起驗到狼人令其出局（隱狼亦然）。', 'A'),
  codex14: S('scapegoat', '放逐投票平票時代替平票者被處決（跳過 PK）。', 'A', { passive: true, target: 'none' }),
  codex15: S('inspectFull', '每晚查驗一名玩家具體身分，不可重複驗同一人。', 'A', { noRepeat: true }),
  codex17: S('apothecary', '迷魂藥整局一次：指定一人永久禁言禁票；回復藥整局一次：補女巫一瓶解藥（選女巫或略過自動補）。同晚只能用一瓶，以目標是否為女巫區分。', 'A'),
  codex19: S('bombVote', '被投票放逐時炸死所有投票給你的人（被炸者不能發動死亡技能）；其他死法不觸發。', 'A', { passive: true, target: 'none' }),
  codex20: S('inspectExecuted', '每晚得知當天被放逐者的具體身分（無放逐則無資訊）。', 'B', { target: 'none' }),
  codex21: S('diviner', '整局一次、夜晚最先：標記一人，今晚狼人只能刀他或其左右鄰居。', 'A', { uses: 1 }),
  codex22: S('inspectAction', '每晚得知目標今晚是否發動夜間技能。', 'C'),
  codex23: S('inspectVote', '每晚得知目標昨日投票是否投中狼人。', 'C'),
  codex24: S('tribunal', '整局一次：邀一名參會者共同裁決另一人，兩人選擇一致時被裁決者當晚死亡（選參會者與目標兩人，系統以你與參會者同選目標為一致）。', 'A', { uses: 1, target: 'two' }),
  codex25: S('judge', '整局一次：白天放逐結算後可立刻再進行一輪投票（夜晚預先宣告，隔天生效）。', 'A', { uses: 1, target: 'none' }),
  codex26: S('revenge', '死亡時可開槍帶走一人；若目標與你同陣營則改為你無法發動（槍口失效）。', 'A', { passive: true, target: 'none' }),
  codex27: S('reviveStrip', '第二晚起整局一次：復活一名死者，保留身分陣營但失去技能。', 'A', { uses: 1, start: 2, target: 'dead' }),
  codex28: S('necro', '整局一次：借用一名死者的技能，下一晚起可使用其夜間技能。', 'B', { uses: 1, target: 'dead' }),
  codex29: S('inspectVisit', '每晚得知目標今晚造訪（指定）了誰。', 'A'),
  codex30: S('inspectActionTypes', '每晚得知目標今晚被施加的行動種類（不知施放者）。', 'B'),
  codex31: S('inspectVisitors', '每晚守望一人，得知今晚造訪他的人數，不可連守同一人。', 'C', { noRepeat: true }),
  codex32: S('protectAdjacent', '每晚巡邏一名鄰居使其免狼刀，不可連續巡同一人。', 'C', { noRepeat: true }),
  codex33: S('protect', '每晚保護一人免夜間襲擊，不可連續兩晚同一人。', 'A', { noRepeat: true }),
  codex34: S('wizard', '解藥與毒藥各一次、同晚至多一瓶：選人毒殺，或略過目標改救今晚狼刀目標（需在狼人之後行動才知刀口，系統自動救刀口）。', 'B', { target: 'any' }),
  codex35: S('inspectNeighbors', '每晚占卜一人，得知其左右鄰居的身分。', 'B'),
  codex36: S('timeRewind', '整局一次：夜晚預先宣告，隔天放逐投票後逆轉重投一次。', 'C', { uses: 1, target: 'none' }),
  codex37: S('amplifyBlock', '第二晚起：增幅（目標技能次數+1）或封鎖（目標今晚技能失效）各一次；選目標封鎖、選自己增幅下一位行動者簡化為封鎖/增幅以目標是否為自己區分。', 'C', { start: 2, target: 'any' }),
  codex38: S('copySkill', '整局一次：複製一人技能，下一晚起可使用（不換陣營）。', 'B', { uses: 1 }),
  codex39: S('inheritModel', '首夜選榜樣，榜樣死亡後繼承其身分與技能。', 'B', { uses: 1 }),
  codex40: S('swapNumbers', '每晚最先交換兩人號碼，當晚技能目標互換；每人整局只能被換一次。', 'A', { target: 'two' }),
  codex41: S('delayedSeer', '第三晚起覺醒，每晚查驗一人陣營。', 'B', { start: 3 }),
  codex42: S('inspectFull', '每晚鏡照一人得知具體身分，不可重複照同一人。', 'B', { noRepeat: true }),
  codex43: S('inspectAura', '每晚得知目標是否有特殊能力（非平民/非普通狼）。', 'C'),
  codex44: S('protectAll', '每晚守護一人免於任何夜間死亡，不可連續兩晚同一人。', 'A', { noRepeat: true, target: 'any' }),
  codex45: S('protectSubstitute', '每晚守護一人；他若夜間死亡，改由你代替死亡。', 'A', { target: 'any' }),
  codex46: S('silence', '每晚指定一人次日不能發言（仍可投票），不可連續兩晚同一人。', 'A', { noRepeat: true }),
  codex47: S('voteBan', '每晚指定一人次日不能投票（仍可發言），不可連續兩晚同一人。', 'A', { noRepeat: true }),
  codex48: S('apprenticeSeer', '預言家死亡後繼承查驗能力，每晚查驗一人陣營。', 'A', { passive: true }),
  codex49: S('dreamProtect', '每晚使一人入夢，當晚免疫夜間傷害，不可連續兩晚同一人。', 'C', { noRepeat: true }),
  codex50: S('reflectKill', '整局一次：首次夜間致命傷害反彈給施放者（狼刀反彈給一名帶刀狼）。', 'C', { passive: true, target: 'none' }),
  // B 狼人特殊
  codex57: S('bloodMoon', '可自爆封印當晚全體好人技能；若為最後一狼被放逐，延後一晚多刀一人再判勝負。', 'A', { passive: true, target: 'none' }),
  codex61: S('fear', '每晚最先恐懼一人使其當晚技能失效；恐懼到狼人則狼隊當晚無法刀人。不可連續兩晚同一人。', 'A', { noRepeat: true, target: 'any' }),
  codex62: S('wolfWitch', '每晚查驗一人具體身分；查到純白之女令其死亡。', 'A'),
  codex63: S('wolfClaw', '狼隊刀人後可整局一次追加一刀（夜晚指定額外目標）。', 'A', { uses: 1 }),
  codex64: S('poisonWolf', '整局一次：毒封一人，使其技能永久失效（不立即死亡）。', 'B', { uses: 1 }),
  codex65: S('whiteEyeWolf', '每晚查驗一人是否為神職；查驗顯示好人。', 'B'),
  codex66: S('thiefWolf', '首夜選擇一名玩家，複製其身分成為狼隊一員（保留狼陣營）。', 'B', { uses: 1 }),
  codex67: S('shadowWolf', '查驗顯示好人；其他狼全滅後每晚可額外刀一人。', 'B', { passive: true }),
  codex68: S('doubleKnife', '整局一次：今晚狼隊可多刀一人（指定額外目標）。', 'B', { uses: 1 }),
  codex69: S('inspectTeam', '每晚查驗一人陣營。', 'A'),
  codex70: S('wolfPrince', '其他狼人死亡時繼承其技能（取最近死亡狼的身分技能，保留狼陣營）。', 'C', { passive: true, target: 'none' }),
  codex71: S('wolfPriest', '每晚守護一名狼隊友免夜間傷害，不可連續兩晚同一人。', 'C', { noRepeat: true, target: 'any' }),
  codex72: S('wolfPuppet', '整局一次：操控一人次日投票，改投你指定的人（選被操控者與目標兩人）。', 'C', { uses: 1, target: 'two' }),
  codex73: S('wolfIllusion', '每晚製造幻象：指定一人，其今晚查驗結果反轉（好人↔狼人）。', 'C'),
  codex74: S('wolfStandin', '每晚替一名狼隊友承受夜間致命傷害（他夜死改你死）。', 'C', { target: 'any' }),
  codex75: S('wolfTracker', '每晚鎖定一人，得知他今晚造訪了誰。', 'C'),
  codex76: S('silence', '每晚指定一人次日不能發言，不可連續兩晚同一人（寂夜導師）。', 'A', { noRepeat: true }),
  codex77: S('votePlusSelf', '你的放逐投票額外計一票（夜之貴族）。', 'A', { passive: true, target: 'none' }),
  codex78: S('blockSkill', '每晚封鎖一人當晚技能，不可連續兩晚同一人（蝕時狼妃）。', 'A', { noRepeat: true, target: 'any' }),
  codex79: S('voteBan', '每晚指定一人次日不能投票，不可連續兩晚同一人（蝕日侍女）。', 'A', { noRepeat: true }),
  codex80: S('doomHowl', '整局一次：末日嚎叫，今晚狼刀無視守護與解藥。', 'C', { uses: 1, target: 'none' }),
  // C 第三方
  codex82: S('tails', '九尾：每死一名平民-1尾、神職-2尾，歸零出局；每晚得知剩餘尾巴。存活到勝負決定時獨勝（第三方改版）。', 'A', { passive: true, target: 'none' }),
  codex83: S('vampire', '首夜選傀儡，之後每晚吸噬標記一人；全存活者被吸噬則獨勝；你死傀儡陪葬。查驗顯示好人。', 'A'),
  codex84: S('piper', '每晚迷惑兩人（首夜一人），被迷惑者互認；所有其他存活者都被迷惑則獨勝。', 'A', { target: 'two' }),
  codex86: S('soloKill', '每晚獨立刀一人，免疫狼刀；最後存活獨勝。', 'A'),
  codex87: S('bombVote', '被投票放逐時炸死所有投票給你的人；炸死所有其他存活者獨勝。', 'A', { passive: true, target: 'none' }),
  codex88: S('arsonist', '每晚淋油標記一人，或選自己點火燒死所有被標記者；免疫狼刀；最後存活獨勝。', 'A', { target: 'any' }),
  codex89: S('reaper', '每晚標記一人，隔晚結算時其死亡；收割三人獨勝。', 'C'),
  codex90: S('demon', '每晚查驗一人是神職或平民；免疫狼刀；存活到勝負決定獨勝（第三方改版）。', 'A'),
  codex91: S('angel', '首夜被狼殺或首日被放逐則獨勝，否則成為平民。', 'A', { passive: true, target: 'none' }),
  codex92: S('gambler', '首夜押注一名玩家所屬陣營獲勝，猜中且該陣營勝時你獨勝（第三方改版）。', 'A', { uses: 1 }),
  codex93: S('loner', '免疫狼刀一次；遊戲結束時仍存活則獨勝。', 'C', { passive: true, target: 'none' }),
  codex94: S('phantom', '每晚選替身，指向你的查驗與夜間傷害轉移到替身；轉移致死且你存活到結束獨勝。', 'C'),
  codex95: S('revengeGhost', '死亡後下一晚可刀一人；完成復仇且存活到結束獨勝（第三方改版）。', 'A', { passive: true }),
  codex96: S('beggar', '每晚向一人乞討，隨機獲得查驗/守護/禁言一次性效果並立即施加於該人；成功三次獨勝。', 'C'),
  codex97: S('wanderer', '每晚拜訪一人避開狼刀；拜訪對象夜死你連坐；拜訪過所有存活者獨勝。', 'C'),
  codex98: S('traveler', '首夜免疫狼刀；每晚得知離你最近的狼人方向（左/右）。存活到結束獨勝（第三方改版）。', 'A', { target: 'none' }),
  codex99: S('merchant', '整局一次贈送一人一次性技能（守護盾）；贈給狼人你死亡。受贈者用盾存活到結束你獨勝（第三方改版）。', 'A', { uses: 1 }),
  codex100: S('ghoul', '每晚吞噬一名死者獲得其技能，下一晚可使用；吞噬三具獨勝（第三方改版）。', 'A', { target: 'dead' }),
  // D 特殊/轉化/職位
  codex102: S('loversCard', '首夜指定兩人成為情侶（同生共死）；只剩情侶存活獲勝。', 'A', { uses: 1, target: 'two' }),
  codex103: S('thief', '首夜從底牌選身分：指定一名玩家，成為與他相同的身分（簡化底牌）。', 'A', { uses: 1 }),
  codex104: S('modelFollow', '首夜選榜樣，勝利條件跟隨榜樣當前陣營。', 'A', { uses: 1 }),
  codex105: S('modelWolf', '首夜選榜樣，榜樣死亡後下一晚覺醒為狼人。', 'A', { uses: 1 }),
  codex106: S('chameleon', '每晚偽裝陣營，查驗顯示與你真實陣營相反（切換開關）。', 'C', { target: 'none' }),
  codex107: S('shapeshifter', '整局一次：與一名死者交換身分。', 'B', { uses: 1, target: 'dead' }),
  codex108: S('traitor', '知道狼隊身分，勝利跟隨狼人；其他狼全滅後繼承刀。', 'B', { passive: true, target: 'none' }),
  codex109: S('wolfCub', '任一狼人死亡後下一晚晉升，狼隊當晚可多刀一人（整局一次）。', 'B', { passive: true }),
  codex110: S('inheritModel', '首夜選榜樣，榜樣死亡後繼承其身分與技能。', 'B', { uses: 1 }),
  codex111: S('awakener', '第三晚覺醒，之後每晚查驗一人具體身分。', 'C', { start: 3 }),
  codex112: S('transform', '整局一次：變成指定玩家的身分（陣營隨之改變）。', 'C', { uses: 1 }),
  codex113: S('twoFace', '查驗顯示好人；每晚可切換今晚是否參與狼刀（選自己切換）。', 'C', { target: 'none' }),
  codex114: S('twins', '首夜指定雙生者，兩人互認；一人死亡另一人殉情；只剩兩人獲勝。', 'B', { uses: 1 }),
  codex115: S('mirrorPerson', '整局一次：反射指向你的夜間技能給施放者（被動觸發）。', 'C', { passive: true, target: 'none' }),
  codex116: S('soulMessenger', '每晚查看一名死者的具體身分。', 'C', { target: 'dead' }),
  codex117: S('curse', '每晚詛咒一人次日多承受一票，不可連續兩晚同一人。', 'B', { noRepeat: true }),
  codex118: S('blessShield', '整局一次給一人免死護盾（抵擋一次夜間死亡）。', 'B', { uses: 1, target: 'any' }),
  codex119: S('hypnotize', '整局一次催眠一人：今晚技能失效且免疫夜間死亡。', 'B', { uses: 1 }),
  codex120: S('control', '每晚改向一人技能：其今晚目標改為你指定的第二人。', 'C', { target: 'two' }),
  codex121: S('trade', '整局一次贈送一人一次性查驗技能（隔晚自動得知其左鄰陣營，簡化）。', 'B', { uses: 1 }),
  codex122: S('stealSkill', '整局一次偷取一人技能，下一晚可使用（對方當晚技能失效）。', 'C', { uses: 1 }),
  codex123: S('research', '每晚採集一人樣本，集滿兩份後可查驗具體身分。', 'C'),
  codex124: S('titleSheriff', '職位牌：放逐投票額外計一票（與警長選舉疊加時合計）。', 'A', { passive: true, target: 'none' }),
  codex125: S('titleDeputy', '職位牌：警長死亡時你繼承警徽（無警長時無效）。', 'C', { passive: true, target: 'none' }),
  codex126: S('titleSpeaker', '職位牌：放逐投票平票時你的票權加倍打破平票。', 'C', { passive: true, target: 'none' }),
  codex127: S('titleMayor', '職位牌：放逐投票額外計一票，但被查驗顯示狼人。', 'C', { passive: true, target: 'none' }),
  codex128: S('titleClan', '職位牌：每晚指定一名族人次日免於禁言禁票。', 'C'),
  codex129: S('titlePriest', '職位牌：整局一次夜間儀式，保護一人免夜間死亡。', 'C', { uses: 1, target: 'any' }),
  codex130: S('titleInspector', '職位牌：每晚得知一人昨日投票投給誰。', 'C'),
  codex131: S('titleArbiter', '職位牌：放逐平票 PK 時你的投票權重加倍。', 'C', { passive: true, target: 'none' }),
  codex132: S('titleJudge', '職位牌：整局一次夜間審判，指定一人當晚死亡（若為好人你陪葬）。', 'C', { uses: 1 }),
  codex133: S('titleGuardCaptain', '職位牌：每晚守護一人免狼刀，不可連續兩晚同一人。', 'C', { noRepeat: true, target: 'any' }),
}

export const SPEC_ROLE_IDS = Object.keys(ROLE_SPECS) as RoleId[]
export function specFor(role: RoleId | null | undefined): RoleSpec | null {
  return role ? ROLE_SPECS[role] ?? null : null
}
