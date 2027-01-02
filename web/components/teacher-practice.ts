export type Course = {
  id: string
  zh: string
  my: string
  items: { id: string; cn: string; py: string; tr: string }[]
}
export type Practice = {
  level?: number
  role?: number
  scene?: number
  sentence?: string
}

export const levels = [
  ["入门", "အခြေခံ", "每次用一句常用短句，必要时给两个选项。"],
  ["日常", "နေ့စဉ်", "用生活口语追问一个细节，鼓励学生用完整句回答。"],
  [
    "进阶",
    "အဆင့်မြင့်",
    "增加一个真实的小变化，让学生解释理由或协商解决办法。",
  ],
] as const
export const roles = [
  ["耐心老师", "စိတ်ရှည်တဲ့ဆရာ", "先回应学生的意思，只纠正一处最重要的问题。"],
  [
    "语伴",
    "စကားပြောဖော်",
    "像朋友聊天，用自然复述示范更地道的说法，避免长篇讲解。",
  ],
  [
    "纠错教练",
    "အမှားပြင်ပေးသူ",
    "先给更自然的说法，简述原因，再邀请学生试一次。正确时不强行改写。",
  ],
] as const
export const scenes = [
  ["自由对话", "လွတ်လပ်စွာပြောမယ်", "跟随学生的话题。", ""],
  [
    "餐厅点餐",
    "စားစရာမှာမယ်",
    "你是服务员，学生是顾客，依次练习点餐、口味、结账。",
    "你好，还有位子吗？",
  ],
  [
    "买东西",
    "ဈေးဝယ်မယ်",
    "你是店员，学生来买衣服，依次练习尺码、试穿、价格。",
    "这件衣服多少钱？",
  ],
  [
    "打车",
    "တက္ကစီစီးမယ်",
    "你是司机，学生是乘客，练习目的地、路线和停车。",
    "师傅，我想去火车站。",
  ],
  [
    "问路",
    "လမ်းမေးမယ်",
    "你是路人，学生在找地铁站，练习方向、距离和确认路线。",
    "请问，地铁站怎么走？",
  ],
  [
    "面试",
    "အလုပ်အင်တာဗျူး",
    "你是面试官，学生应聘店员，依次询问经验、时间和顾客服务。",
    "您好，我是来面试的。",
  ],
  [
    "请假",
    "ခွင့်တောင်းမယ်",
    "你是主管，学生要请假，练习说明原因、时间和工作交接。",
    "明天我想请一天假。",
  ],
] as const
export function coaching(p: Practice) {
  return (
    levels[p.level ?? 0][2] +
    roles[p.role ?? 0][2] +
    scenes[p.scene ?? 0][2] +
    "场景中只说自己的台词，不替学生回答。收到的只有文字，不能评判发音、声调或流利度。"
  )
}

// Compare transcript characters only. Keep the differing spans visible even
// when an insertion shifts every later character.
export function compareWords(target: string, heard: string) {
  const clean = (s: string) =>
    Array.from(
      s
        .normalize("NFKC")
        .replace(/[\p{P}\s]/gu, "")
        .toLowerCase()
    )
  const a = clean(target),
    b = clean(heard)
  let start = 0,
    end = 0
  while (start < a.length && a[start] === b[start]) start++
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - end - 1] === b[b.length - end - 1]
  )
    end++
  return {
    same: !!a.length && start === a.length && start === b.length,
    expected: a.slice(start, a.length - end).join(""),
    actual: b.slice(start, b.length - end).join(""),
  }
}
