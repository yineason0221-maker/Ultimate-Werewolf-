import type { RoleId, Team } from '../types.ts'
import { CODEX } from './codex.ts'
import { specFor } from './roleSpecs.ts'

export type RoleMechanic =
  | 'none'
  | 'investigate'
  | 'protect'
  | 'attack'
  | 'voteBonus'
  | 'silence'
  | 'copy'
  | 'convert'
  | 'link'
  | 'revive'

export interface RoleDef {
  id: RoleId
  name: string
  team: Team
  night: boolean
  tagline: string
  skill: string
  note: string
  win: string
  detailed: string
  mechanic?: RoleMechanic
}

const CORE_ROLES: Record<Exclude<RoleId, `codex${number}`>, RoleDef> = {
  villager: {
    id: 'villager',
    name: '平民',
    team: 'good',
    night: false,
    tagline: '沒有技能，只有一張嘴和一雙眼睛',
    skill: '無夜間技能。白天依靠推理、發言與投票找出狼人。',
    note: '不要急著表明身分；被投票放逐同樣會死亡。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '平民是好人陣營的基礎。你沒有任何夜間行動，白天必須透過其他人的發言、投票與死亡資訊推理。由於沒有技能可以自證，發言邏輯與投票紀錄就是你的武器。',
  },
  seer: {
    id: 'seer',
    name: '預言家',
    team: 'good',
    night: true,
    tagline: '每夜查驗一名玩家的陣營',
    skill: '每晚查驗一名玩家是「好人」或「狼人」。查驗隱狼時結果顯示為好人。',
    note: '查驗妖狐會使妖狐死亡。查驗結果只有你自己看得到，白天要靠發言說服大家。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '預言家是好人陣營的核心資訊角色。每晚選擇一名存活玩家查驗，結果會記錄在你的私人筆記中。查驗結果無法直接看到完整身分，只會顯示陣營。若查驗到妖狐，妖狐會立刻死亡。',
  },
  witch: {
    id: 'witch',
    name: '女巫',
    team: 'good',
    night: true,
    tagline: '一瓶解藥，一瓶毒藥，各一次',
    skill: '夜間可得知狼人襲擊目標，並決定是否使用解藥救人；也可使用毒藥毒殺一名玩家。',
    note: '解藥與毒藥各只能使用一次，同一晚不可同時使用兩種藥。預設不能自救（可由房主開啟）。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '女巫在夜間會看到狼人今晚襲擊的對象。你可以使用解藥救回該玩家，或使用毒藥毒殺任意一名存活玩家。兩種藥各只有一次，且同一晚只能使用其中一種。被毒死的獵人與狼王無法發動死亡技能。',
  },
  hunter: {
    id: 'hunter',
    name: '獵人',
    team: 'good',
    night: false,
    tagline: '倒下時也要帶走一個人',
    skill: '死亡時可開槍帶走一名存活玩家（被女巫毒死時不能開槍）。',
    note: '開槍是強制性的選擇機會，時間內未選擇則放棄。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '獵人平時沒有夜間技能。當你被狼人殺害、被投票放逐、被騎士決鬥或被開槍帶走時，可以開槍帶走一名存活玩家；但若你死於女巫的毒藥，則無法開槍。',
  },
  guard: {
    id: 'guard',
    name: '守衛',
    team: 'good',
    night: true,
    tagline: '每夜守護一個人',
    skill: '每晚守護一名玩家（可守自己），被守護者不會被狼人殺害。',
    note: '不能連續兩晚守護同一名玩家。守護無法阻擋女巫的毒藥。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '守衛每晚選擇一名玩家守護。若狼人當晚襲擊該玩家，襲擊無效。守衛可以守護自己，但不能連續兩晚守護同一人。守護只對狼人襲擊有效，無法阻止毒藥、決鬥或投票。',
  },
  idiot: {
    id: 'idiot',
    name: '白痴',
    team: 'good',
    night: false,
    tagline: '被放逐時翻牌，保住一命',
    skill: '被投票放逐時翻開身分牌免死，但之後失去投票權。',
    note: '只對「投票放逐」有效；被狼人殺害或毒死仍會死亡。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '白痴在白天被投票放逐時會翻牌，證明自己的身分並免於死亡，但從此失去投票權，仍可發言。其他死亡方式（狼刀、毒藥、開槍、決鬥）無法觸發。',
  },
  knight: {
    id: 'knight',
    name: '騎士',
    team: 'good',
    night: false,
    tagline: '白天決鬥，一擊定生死',
    skill: '白天討論階段可向一名玩家發起決鬥（整場一次）。對方是狼人則對方立刻死亡，否則騎士死亡。',
    note: '決鬥完畢後當天仍可繼續討論與投票。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '騎士可在白天的討論階段發動一次決鬥。若目標是狼人，目標立即死亡且當天視為「狼人自爆」，但本系統採簡化規則：決鬥後仍繼續討論與投票。若目標不是狼人，騎士自己死亡。',
  },
  elder: {
    id: 'elder',
    name: '長老',
    team: 'good',
    night: false,
    tagline: '能多承受一次狼人襲擊',
    skill: '第一次被狼人襲擊時不會死亡，之後恢復正常。',
    note: '女巫的毒藥會直接殺死長老，不會消耗額外生命。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '長老的皮很厚：第一次被狼人襲擊時只會受傷而不死亡，法官不會公告。但毒藥、投票、決鬥、開槍都能直接殺死長老。',
  },
  raven: {
    id: 'raven',
    name: '烏鴉',
    team: 'good',
    night: true,
    tagline: '在某人頭上留下記號',
    skill: '每晚標記一名玩家，隔天該玩家會額外多承受一票。',
    note: '標記效果在隔天投票時生效，可與警長票疊加。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '烏鴉每晚標記一名玩家。隔天投票結算時，被標記者會額外增加一票，容易成為放逐目標。標記不影響夜间行動，也不會被公告。',
  },
  bearTamer: {
    id: 'bearTamer',
    name: '馴熊師',
    team: 'good',
    night: false,
    tagline: '熊會感應身邊的狼',
    skill: '每天早晨若左右相鄰的存活玩家中有狼人，熊會咆哮，全場都會聽到。',
    note: '只判定座位相鄰的玩家；死亡的玩家會被跳過。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '馴熊師身邊養著一隻熊。每天天亮時，若與馴熊師座位相鄰（左右兩側）的存活玩家中有狼人，熊就會咆哮，法官會公告「熊咆哮了」。這個資訊全場共享，是好人重要的定位線索。',
  },
  gravekeeper: {
    id: 'gravekeeper',
    name: '守墓人',
    team: 'good',
    night: true,
    tagline: '查驗昨天被放逐的人',
    skill: '每晚查驗昨天被投票放逐的玩家所屬陣營。',
    note: '只能查驗「被投票放逐」的玩家，查驗結果只有自己看得到。',
    win: '好人陣營消滅所有狼人。',
    detailed:
      '守墓人每晚可以得知前一個白天被投票放逐的玩家是好人還是狼人。若昨天沒有人被放逐，今晚就沒有資訊。這個能力可以驗證白天投票的判斷是否正確。',
  },
  wolf: {
    id: 'wolf',
    name: '狼人',
    team: 'wolf',
    night: true,
    tagline: '夜裡共同狩獵',
    skill: '每晚與狼隊友共同選擇一名玩家殺害。',
    note: '狼人之間互相知道身分。多數狼人選擇同一目標才會成功；票數相同視為空刀。',
    win: '狼人存活時，淘汰所有存活的好人與第三方角色；單純人數相等不會獲勝。',
    detailed:
      '普通狼人。夜晚所有存活的狼人共同選擇要殺害的目標，多數決；若最高票並列則今晚空刀。白天要隱藏身分、誤導好人。夜晚有專屬狼人頻道可以討論。',
  },
  wolfKing: {
    id: 'wolfKing',
    name: '狼王',
    team: 'wolf',
    night: true,
    tagline: '死也要帶走一個好人',
    skill: '死亡時可開槍帶走一名存活玩家。',
    note: '被女巫毒死時無法開槍。與普通狼人一起參與夜間襲擊。',
    win: '狼人存活時，淘汰所有存活的好人與第三方角色；單純人數相等不會獲勝。',
    detailed:
      '狼王屬於狼人陣營，夜晚與狼隊友共同狩獵。當狼王被投票放逐、被狼人以外的技能殺死或被決鬥擊敗時，可以開槍帶走一名存活玩家；被毒死時無法開槍。',
  },
  whiteWolfKing: {
    id: 'whiteWolfKing',
    name: '白狼王',
    team: 'wolf',
    night: true,
    tagline: '白天自爆，帶走一人',
    skill: '白天發言或投票階段可自爆，公開身分並帶走一名玩家，當天直接進入夜晚。',
    note: '自爆後跳過當天的投票（含警長選舉），整場只有一次。',
    win: '狼人存活時，淘汰所有存活的好人與第三方角色；單純人數相等不會獲勝。',
    detailed:
      '白狼王在白天發言或投票階段都可以自爆：公開自己是狼人，帶走一名玩家，然後當天立即天黑，跳過投票。這個能力可以用來阻止好人放逐狼隊友，但自爆後你也會死亡。',
  },
  hiddenWolf: {
    id: 'hiddenWolf',
    name: '隱狼',
    team: 'wolf',
    night: true,
    tagline: '在預言家眼中是好人',
    skill: '被預言家查驗時顯示為好人，其餘規則與普通狼人相同。',
    note: '預言家的查驗結果對你有利，白天可以盡量引導預言家查你。',
    win: '狼人存活時，淘汰所有存活的好人與第三方角色；單純人數相等不會獲勝。',
    detailed:
      '隱狼是狼人陣營的一員，與狼隊友共同狩獵。特殊之處在於：預言家查驗你時會得到「好人」的結果，是狼隊用來反制預言家的關鍵角色。',
  },
  wolfBeauty: {
    id: 'wolfBeauty',
    name: '狼美人',
    team: 'wolf',
    night: true,
    tagline: '魅惑一人，同生共死',
    skill: '每晚魅惑一名玩家。當狼美人死亡時，被魅惑的玩家會一起死亡。',
    note: '同一時間只會有一名被魅惑者，重新魅惑會取代前一次。',
    win: '狼人存活時，淘汰所有存活的好人與第三方角色；單純人數相等不會獲勝。',
    detailed:
      '狼美人每晚可以魅惑一名存活玩家（不能是狼人）。當狼美人死亡時，當前被魅惑的玩家會立刻殉情。狼美人也可以參與狼隊的夜間襲擊。',
  },
  cupid: {
    id: 'cupid',
    name: '邱比特',
    team: 'third',
    night: true,
    tagline: '第一夜把兩個人綁在一起',
    skill: '第一夜選擇兩名玩家成為情侶。情侶一方死亡，另一方會殉情。',
    note: '若情侶是最後兩名存活玩家，情侶陣營獲勝。邱比特本身不屬於好人或狼人。',
    win: '情侶存活到最後，或自己所屬陣營獲勝。',
    detailed:
      '邱比特只在第一夜行動，選擇兩名玩家成為情侶（可以選擇自己）。情侶會得知彼此的身分，一方死亡另一方立刻殉情。若最後只剩這對情侶存活，情侶陣營獨立獲勝。',
  },
  joker: {
    id: 'joker',
    name: '小丑',
    team: 'third',
    night: false,
    tagline: '被投票放逐就是勝利',
    skill: '被投票放逐時立即獲勝。',
    note: '被狼人殺害、毒死或開槍帶走都不算勝利。',
    win: '被投票放逐。',
    detailed:
      '小丑不屬於好人或狼人。你的唯一目標是讓自己在白天被投票放逐；一旦被放逐，遊戲立刻結束，小丑獲勝。你必須巧妙地讓自己看起來像狼人，又不能被狼人殺掉。',
  },
  fox: {
    id: 'fox',
    name: '妖狐',
    team: 'third',
    night: false,
    tagline: '不怕狼刀，只怕預言家',
    skill: '免疫狼人襲擊。被預言家查驗時會立刻死亡。',
    note: '毒藥、投票、決鬥、開槍仍可殺死妖狐。',
    win: '存活到最後，或自己所屬陣營獲勝。',
    detailed:
      '妖狐是第三方角色，狼人無法殺死牠。但妖狐最怕預言家：一旦被預言家查驗，就會立刻死亡。妖狐必須想辦法讓自己不被查驗，同時避免被投票放逐。',
  },
}

const CODEX_CORE_IDS: Partial<Record<number, Exclude<RoleId, `codex${number}`>>> = {
  1: 'villager',
  2: 'seer',
  3: 'witch',
  4: 'hunter',
  5: 'guard',
  6: 'idiot',
  7: 'knight',
  8: 'elder',
  9: 'gravekeeper',
  10: 'bearTamer',
  11: 'raven',
  51: 'wolf',
  52: 'wolfKing',
  53: 'whiteWolfKing',
  55: 'hiddenWolf',
  56: 'wolfBeauty',
  81: 'fox',
  85: 'joker',
  101: 'cupid',
}

const CODEX_MECHANICS: Partial<Record<number, RoleMechanic>> = {
  12: 'protect',
  13: 'investigate',
  14: 'voteBonus',
  15: 'investigate',
  16: 'copy',
  17: 'protect',
  18: 'attack',
  19: 'attack',
  20: 'investigate',
  21: 'investigate',
  22: 'investigate',
  23: 'investigate',
  24: 'voteBonus',
  25: 'voteBonus',
  26: 'attack',
  27: 'revive',
  28: 'revive',
  29: 'investigate',
  30: 'investigate',
  31: 'protect',
  32: 'investigate',
  33: 'protect',
  34: 'attack',
  35: 'investigate',
  36: 'protect',
  37: 'protect',
  38: 'copy',
  39: 'copy',
  40: 'copy',
  41: 'protect',
  42: 'protect',
  43: 'investigate',
  44: 'protect',
  45: 'protect',
  46: 'silence',
  47: 'silence',
  48: 'investigate',
  49: 'silence',
  50: 'protect',
  54: 'attack',
  57: 'attack',
  58: 'investigate',
  59: 'protect',
  60: 'copy',
  61: 'silence',
  62: 'investigate',
  63: 'attack',
  64: 'attack',
  65: 'investigate',
  66: 'copy',
  67: 'investigate',
  68: 'attack',
  69: 'investigate',
  70: 'convert',
  71: 'protect',
  72: 'silence',
  73: 'investigate',
  74: 'protect',
  75: 'investigate',
  76: 'silence',
  77: 'voteBonus',
  78: 'silence',
  79: 'silence',
  80: 'attack',
  82: 'silence',
  83: 'attack',
  84: 'silence',
  86: 'attack',
  87: 'attack',
  88: 'attack',
  89: 'attack',
  90: 'attack',
  91: 'protect',
  92: 'voteBonus',
  93: 'protect',
  94: 'revive',
  95: 'attack',
  96: 'voteBonus',
  97: 'investigate',
  98: 'investigate',
  99: 'copy',
  100: 'attack',
  102: 'link',
  103: 'copy',
  104: 'convert',
  105: 'convert',
  106: 'convert',
  107: 'convert',
  108: 'convert',
  109: 'convert',
  110: 'copy',
  111: 'convert',
  112: 'copy',
  113: 'investigate',
  114: 'link',
  115: 'copy',
  116: 'link',
  117: 'attack',
  118: 'protect',
  119: 'silence',
  120: 'silence',
  121: 'copy',
  122: 'copy',
  123: 'investigate',
  124: 'voteBonus',
  125: 'voteBonus',
  126: 'voteBonus',
  127: 'voteBonus',
  128: 'voteBonus',
  129: 'protect',
  130: 'investigate',
  131: 'voteBonus',
  132: 'attack',
  133: 'protect',
}

function codexTeam(num: number): Team {
  if (num >= 51 && num <= 80) return 'wolf'
  if ((num >= 81 && num <= 100) || num === 101 || num === 102) return 'third'
  if (num === 108) return 'wolf'
  return 'good'
}

const genericMechanicLabel: Record<RoleMechanic, string> = {
  none: '基礎陣營能力',
  investigate: '夜間查驗',
  protect: '夜間守護',
  attack: '夜間攻擊',
  voteBonus: '額外票數',
  silence: '禁言與禁票',
  copy: '複製身分',
  convert: '陣營轉化',
  link: '建立連結',
  revive: '復活玩家',
}

const genericMechanicDetails: Record<RoleMechanic, string> = {
  none: '沒有夜間行動；白天依照角色卡上的條件發揮能力。',
  investigate:
    '每晚輪到此角色時，選擇一名其他存活玩家；你會在私人筆記看到目標目前的完整角色名稱與陣營。查驗本身不會淘汰目標。',
  protect:
    '每晚輪到此角色時，選擇一名存活玩家（可以選自己）；保護持續到本夜結算，可擋狼人襲擊與本遊戲家規的角色攻擊，但不能擋毒藥、投票放逐或預言家查驗。',
  attack:
    '每晚輪到此角色時，選擇一名其他存活玩家；目標在本夜結算時死亡。狼人陣營角色不能指定狼人陣營玩家；本夜受到守衛或保護技能保護的目標不會被此攻擊淘汰。',
  voteBonus:
    '每晚輪到此角色時，選擇一名存活玩家；該玩家在當天的放逐投票結算額外增加一票（不包含警長選舉）。',
  silence:
    '每晚輪到此角色時，選擇一名其他存活玩家；目標在隔天白天不能發言或投票，效果於下一夜開始時解除。',
  copy:
    '每晚輪到此角色時，選擇一名其他存活玩家；本夜結算後，你的角色牌會改成目標當時的角色，並依新角色陣營計算勝負。這是角色牌替換，不會複製玩家私有筆記或已用道具。',
  convert:
    '每晚輪到此角色時，選擇一名其他存活玩家；本夜結算後，目標改為你的陣營：好人轉為平民、狼人轉為普通狼人、第三方轉為妖狐。目標原有角色能力會被替換。',
  link:
    '每晚輪到此角色時，指定兩名不同的存活玩家成為戀人；任一人死亡，另一人立即殉情。若遊戲只剩這兩名戀人存活，情侶陣營獲勝。',
  revive:
    '每晚輪到此角色時，選擇一名已死亡玩家；該玩家立即復活、恢復投票權，並可在後續尚未執行的夜間步驟行動。沒有死亡玩家時不能發動。',
}

const generatedRoles: Record<string, RoleDef> = Object.fromEntries(
  CODEX.filter((entry) => !CODEX_CORE_IDS[entry.num]).map((entry) => {
    const id = `codex${entry.num}` as RoleId
    const team = codexTeam(entry.num)
    const mechanic = CODEX_MECHANICS[entry.num] ?? (team === 'wolf' ? 'attack' : 'investigate')
    const mechanicDetails = genericMechanicDetails[mechanic]
    return [
      id,
      {
        id,
        name: entry.name,
        team,
        night: true,
        tagline: entry.skill,
        skill: specFor(id) ? `${specFor(id)!.desc}（家規版：${mechanicDetails}）` : `${entry.skill}本遊戲家規：${mechanicDetails}`,
        note: entry.note,
        win:
          team === 'wolf'
            ? '狼人存活時，淘汰所有存活的好人與第三方角色；單純人數相等不會獲勝。'
            : team === 'third'
              ? '狼人與好人都已淘汰，且至少一名第三方仍存活時獲勝。'
              : '好人陣營消滅所有狼人。',
        detailed: specFor(id)
          ? `原始圖鑑摘要：${entry.skill}。${entry.note}。主流版專屬技能：${specFor(id)!.desc}${specFor(id)!.src === 'C' ? '（查無一致版本，此為本遊戲家規設計）' : ''}家規版改用通用機制「${genericMechanicLabel[mechanic]}」：${mechanicDetails}`
          : `原始圖鑑摘要：${entry.skill}。${entry.note}。本遊戲家規採用「${genericMechanicLabel[mechanic]}」：${mechanicDetails}此自動化效果是本遊戲統一採用的家規，並非宣稱各地版本一致。`,
        mechanic,
      },
    ]
  }),
)

export const ROLES = {
  ...CORE_ROLES,
  ...generatedRoles,
} as Record<RoleId, RoleDef>

export const ROLE_LIST: RoleDef[] = Object.values(ROLES)

export function codexRoleId(num: number): RoleId | undefined {
  if (CODEX_CORE_IDS[num]) return CODEX_CORE_IDS[num]
  return CODEX.some((entry) => entry.num === num) ? (`codex${num}` as RoleId) : undefined
}

/** 反查角色在角色圖鑑中的編號（用來對應 public/codex/{編號}.webp 立繪）。 */
export function roleCodexNum(role: RoleId | null | undefined): number | null {
  if (!role) return null
  if (role.startsWith('codex')) {
    const num = Number(role.slice('codex'.length))
    return Number.isFinite(num) && num > 0 ? num : null
  }
  const found = Object.entries(CODEX_CORE_IDS).find(([, id]) => id === role)
  return found ? Number(found[0]) : null
}

export function roleMechanic(role: RoleId | null | undefined): RoleMechanic {
  if (!role) return 'none'
  if (ROLES[role]?.mechanic) return ROLES[role].mechanic!
  const core: Partial<Record<RoleId, RoleMechanic>> = {
    seer: 'investigate',
    guard: 'protect',
    raven: 'voteBonus',
    gravekeeper: 'investigate',
    cupid: 'link',
    wolfBeauty: 'silence',
  }
  return core[role] ?? 'none'
}

export const TEAM_LABEL: Record<Team, string> = {
  good: '好人陣營',
  wolf: '狼人陣營',
  third: '第三方',
}

export function isWolfRole(role: RoleId | null | undefined): boolean {
  return !!role && ROLES[role]?.team === 'wolf'
}

export function teamOf(role: RoleId | null | undefined): Team | null {
  if (!role) return null
  return ROLES[role]?.team ?? null
}

export interface Preset {
  id: string
  name: string
  desc: string
  counts: Partial<Record<RoleId, number>>
}

export const PRESETS: Preset[] = [
  {
    id: 'classic6',
    name: '6 人新手局',
    desc: '兩狼對四好人，節奏快，適合第一次玩。',
    counts: { wolf: 2, seer: 1, witch: 1, hunter: 1, villager: 1 },
  },
  {
    id: 'classic9',
    name: '9 人經典局',
    desc: '三狼三神三民，標準入門板子。',
    counts: { wolf: 3, seer: 1, witch: 1, hunter: 1, villager: 3 },
  },
  {
    id: 'classic12',
    name: '12 人標準局',
    desc: '四狼、預言家、女巫、獵人、守衛，四民。',
    counts: { wolf: 4, seer: 1, witch: 1, hunter: 1, guard: 1, villager: 4 },
  },
  {
    id: 'fancy12',
    name: '12 人進階局',
    desc: '加入白痴、狼王與隱狼，資訊戰更複雜。',
    counts: {
      wolf: 2,
      wolfKing: 1,
      hiddenWolf: 1,
      seer: 1,
      witch: 1,
      hunter: 1,
      guard: 1,
      idiot: 1,
      villager: 3,
    },
  },
  {
    id: 'third12',
    name: '12 人第三方局',
    desc: '邱比特、妖狐、小丑攪局，勝負更難預測。',
    counts: {
      wolf: 2,
      wolfKing: 1,
      seer: 1,
      witch: 1,
      hunter: 1,
      guard: 1,
      idiot: 1,
      cupid: 1,
      joker: 1,
      fox: 1,
      villager: 1,
    },
  },
]
