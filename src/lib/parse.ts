import type { ParsePrefixes, Priority, Repeat } from "./types";
import { nthWeekdayOfMonth } from "./recurrence";

export interface ParsedTitle {
  title: string;
  tags: string[];
  priority: Priority;
  folderName: string | null;
  dueAt: Date | null;
  repeat: Repeat;
  weekday: number | null;
  weekOfMonth: number | null;
  durationMinutes: number | null;
  matched: string[]; // 解析で取り除かれたトークン(プレビュー表示用)
}

// 30分 / 2時間 / 2時間30分 → 所要時間(分)
const DURATION_RE = /^(?:(\d{1,3})時間)?(?:(\d{1,3})分)?$/;

const PRIORITY_WORDS: Record<string, Priority> = {
  "高": 3, "中": 2, "低": 1,
  high: 3, med: 2, medium: 2, low: 1,
  "1": 3, "2": 2, "3": 1, // Todoist 流: !1 が最優先
};

const REPEAT_WORDS: Record<string, Exclude<Repeat, null>> = {
  "毎日": "daily", daily: "daily",
  "毎週": "weekly", weekly: "weekly",
  "毎月": "monthly", monthly: "monthly",
};

const WEEKDAY_INDEX: Record<string, number> = {
  "日": 0, "月": 1, "火": 2, "水": 3, "木": 4, "金": 5, "土": 6,
};

const NTH_WORDS: Record<string, number> = {
  "第一": 1, "第二": 2, "第三": 3, "第四": 4, "第五": 5,
  "第1": 1, "第2": 2, "第3": 3, "第4": 4, "第5": 5,
  "最終": -1, "最後": -1,
};

const DEFAULT_HOUR = 9;

// 「毎週」「毎月第一金曜」「土曜日」などの繰り返し・曜日(時刻は先に切り離す)
const SCHEDULE_RE =
  /^(毎日|毎週|毎月)?(第[一二三四五1-5]|最終|最後)?([日月火水木金土]曜日?)?$/;

interface Schedule {
  repeat: Exclude<Repeat, null> | null;
  weekday: number | null;
  weekOfMonth: number | null;
}

function matchSchedule(token: string): Schedule | null {
  const m = token.match(SCHEDULE_RE);
  if (!m) return null;
  const [, rep, nth, wd] = m;
  if (!rep && !nth && !wd) return null;
  return {
    repeat: rep ? REPEAT_WORDS[rep] : null,
    weekday: wd ? WEEKDAY_INDEX[wd[0]] : null,
    weekOfMonth: nth ? NTH_WORDS[nth] : null,
  };
}

interface Time {
  h: number;
  min: number;
}

// 15:00 / 15時 / 15時30分 / 午後3時半
const TIME_PATTERN = "(?:午前|午後)?\\d{1,2}(?::\\d{2}|時(?:半|\\d{1,2}分)?)";
const TRAILING_TIME_RE = new RegExp(`^(.*?)(の?)(${TIME_PATTERN})$`);

function parseTime(word: string): Time | null {
  const m = word.match(/^(午前|午後)?(\d{1,2})(?::(\d{2})|時(半|(\d{1,2})分)?)$/);
  if (!m) return null;
  const [, half, hour, colonMin, suffix, kanjiMin] = m;
  let h = Number(hour);
  const min = suffix === "半" ? 30 : Number(colonMin ?? kanjiMin ?? 0);
  if (half) {
    if (h > 12) return null;
    h = (h % 12) + (half === "午後" ? 12 : 0);
  }
  return h <= 23 && min <= 59 ? { h, min } : null;
}

type Ymd = { y: number; m: number; d: number };

/** 実在する日付だけを返す(2月30日などは null)。 */
function ymd(y: number, m: number, d: number): Ymd | null {
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? { y, m, d } : null;
}

const toYmd = (d: Date): Ymd => ({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() });

function addDays(now: Date, days: number): Ymd {
  return toYmd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

/** 月を足す。行き先の月に同じ日が無ければ月末に丸める。 */
function addMonths(now: Date, months: number): Ymd {
  const last = new Date(now.getFullYear(), now.getMonth() + months + 1, 0);
  return { ...toYmd(last), d: Math.min(now.getDate(), last.getDate()) };
}

/** 月曜始まりで、weeks 週後の weekday の日付。 */
function weekdayInWeek(now: Date, weeks: number, weekday: number): Ymd {
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  return toYmd(
    new Date(now.getFullYear(), now.getMonth(), monday + weeks * 7 + ((weekday + 6) % 7))
  );
}

const RELATIVE_DAYS: Record<string, number> = { "今日": 0, "明日": 1, "明後日": 2 };
const WEEK_OFFSETS: Record<string, number> = { "今週": 0, "来週": 1, "再来週": 2 };

/** 1語で日付が決まる表現を読み取る(NFKC 正規化済みの語を渡す)。 */
function parseDate(word: string, now: Date): Ymd | null {
  let m: RegExpMatchArray | null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (word in RELATIVE_DAYS) return addDays(now, RELATIVE_DAYS[word]);

  if ((m = word.match(/^(\d{1,3})(日|週間)後$/))) {
    return addDays(now, Number(m[1]) * (m[2] === "週間" ? 7 : 1));
  }
  if ((m = word.match(/^(\d{1,2})[ヶか箇カヵケ]月後$/))) return addMonths(now, Number(m[1]));

  if ((m = word.match(/^(今週|来週|再来週)の?([日月火水木金土])曜日?$/))) {
    return weekdayInWeek(now, WEEK_OFFSETS[m[1]], WEEKDAY_INDEX[m[2]]);
  }

  // 2026-06-15 / 2026/6/15 / 2026年6月15日
  if (
    (m = word.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)) ||
    (m = word.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日(?:\([日月火水木金土]\))?$/))
  ) {
    return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  // 6/15 / 6月15日(金) — 過ぎた日付は来年
  if (
    (m = word.match(/^(\d{1,2})\/(\d{1,2})$/)) ||
    (m = word.match(/^(\d{1,2})月(\d{1,2})日(?:\([日月火水木金土]\))?$/))
  ) {
    const [month, day] = [Number(m[1]), Number(m[2])];
    const thisYear = ymd(now.getFullYear(), month, day);
    if (thisYear && new Date(thisYear.y, month - 1, day) >= today) return thisYear;
    return ymd(now.getFullYear() + 1, month, day);
  }
  // 25日 — 今月の分が過ぎていれば、その日がある次の月
  if ((m = word.match(/^(\d{1,2})日$/))) {
    const day = Number(m[1]);
    for (let i = day >= now.getDate() ? 0 : 1; i <= 2; i++) {
      const first = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const found = ymd(first.getFullYear(), first.getMonth() + 1, day);
      if (found) return found;
    }
  }
  return null;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * タイトル文字列から接頭語付きトークンと日時表現を抜き出す。
 * 例: 「企画書を出す 明日 15:00 #仕事 !高 @案件A 毎週土曜」
 */
export function parseTitle(
  input: string,
  prefixes: ParsePrefixes,
  now: Date = new Date()
): ParsedTitle {
  const tags: string[] = [];
  let priority: Priority = 0;
  let folderName: string | null = null;
  let repeat: Repeat = null;
  const matched: string[] = [];

  let date: Ymd | null = null;
  let time: Time | null = null;
  let weekOffset: number | null = null; // 「来週」「再来週」単独指定
  let weekday: number | null = null;
  let weekOfMonth: number | null = null;
  let durationMinutes: number | null = null;

  const tokens = input.split(/\s+/).filter(Boolean);
  const rest: string[] = [];

  const tagRe = new RegExp(`^${escapeRe(prefixes.tag)}(.+)$`);
  const priRe = new RegExp(`^${escapeRe(prefixes.priority)}(.+)$`);
  const folderRe = new RegExp(`^${escapeRe(prefixes.folder)}(.+)$`);

  for (const token of tokens) {
    let m: RegExpMatchArray | null;

    if ((m = token.match(tagRe))) {
      tags.push(m[1]);
      matched.push(token);
      continue;
    }
    if ((m = token.match(priRe)) && PRIORITY_WORDS[m[1].toLowerCase()] !== undefined) {
      priority = PRIORITY_WORDS[m[1].toLowerCase()];
      matched.push(token);
      continue;
    }
    if ((m = token.match(folderRe))) {
      folderName = m[1];
      matched.push(token);
      continue;
    }

    if (prefixes.parseDates) {
      // 日本語入力の全角数字・記号にも対応する(タイトルは元の表記のまま残す)
      const word = token.normalize("NFKC");

      if (REPEAT_WORDS[word.toLowerCase()] && /^[a-z]+$/i.test(word)) {
        // 英語の daily/weekly/monthly(日本語の 毎週 等は matchSchedule で処理)
        repeat = REPEAT_WORDS[word.toLowerCase()];
        matched.push(token);
        continue;
      }
      if (word === "来週" || word === "再来週") {
        weekOffset = WEEK_OFFSETS[word];
        matched.push(token);
        continue;
      }

      // 30分 / 2時間 / 2時間30分 → 所要時間
      if ((m = word.match(DURATION_RE)) && (m[1] || m[2])) {
        durationMinutes = (m[1] ? +m[1] * 60 : 0) + (m[2] ? +m[2] : 0);
        matched.push(token);
        continue;
      }

      // 「明日15時」「金曜の午後3時」のように末尾に時刻が付く場合は切り離して読む
      const split = word.match(TRAILING_TIME_RE);
      const tokenTime = split ? parseTime(split[3]) : null;
      const head = tokenTime ? split![1] : word;

      const tokenDate = head ? parseDate(head, now) : null;
      const sched = head && !tokenDate ? matchSchedule(head) : null;
      if (tokenDate || sched || (tokenTime && !head && !split![2])) {
        if (tokenDate) date = tokenDate;
        if (sched?.repeat) repeat = sched.repeat;
        if (sched && sched.weekday !== null) weekday = sched.weekday;
        if (sched && sched.weekOfMonth !== null) weekOfMonth = sched.weekOfMonth;
        if (tokenTime) time = tokenTime;
        matched.push(token);
        continue;
      }
    }

    rest.push(token);
  }

  // 第N週 + 曜日 が揃えば毎月◯曜の繰り返しとして扱う
  if (weekOfMonth !== null && weekday !== null) {
    repeat = "monthly-weekday";
  }

  if (weekOffset !== null && !date) {
    if (weekday !== null && !repeat) date = weekdayInWeek(now, weekOffset, weekday);
    else date = addDays(now, weekOffset * 7);
  }

  let dueAt: Date | null = null;
  if (date || weekday !== null || time) {
    let d = new Date(now);
    d.setSeconds(0, 0);
    if (date) {
      d.setFullYear(date.y, date.m - 1, date.d);
    } else if (weekday !== null && repeat === "monthly-weekday") {
      // 第N◯曜: 今月分が過ぎていれば翌月へ
      const hour = time ? time.h : DEFAULT_HOUR;
      const minute = time ? time.min : 0;
      let nd = nthWeekdayOfMonth(now.getFullYear(), now.getMonth(), weekday, weekOfMonth!);
      nd.setHours(hour, minute, 0, 0);
      if (nd <= now) {
        nd = nthWeekdayOfMonth(now.getFullYear(), now.getMonth() + 1, weekday, weekOfMonth!);
        nd.setHours(hour, minute, 0, 0);
      }
      d = nd;
    } else if (weekday !== null) {
      const diff = (weekday - d.getDay() + 7) % 7 || 7;
      d.setDate(d.getDate() + diff);
      // 毎月＋曜日(第N週指定なし)は、その日の週番号で毎月◯曜とみなす
      if (repeat === "monthly") {
        weekOfMonth = Math.ceil(d.getDate() / 7);
        repeat = "monthly-weekday";
      }
    }

    if (repeat !== "monthly-weekday") {
      if (time) {
        d.setHours(time.h, time.min, 0, 0);
        if (!date && weekday === null && d <= now) {
          d.setDate(d.getDate() + 1);
        }
      } else {
        d.setHours(DEFAULT_HOUR, 0, 0, 0);
      }
    }
    dueAt = d;
  }

  // 繰り返しのみ指定された場合は今日(または明日)を起点にする
  if (repeat && !dueAt) {
    const d = new Date(now);
    d.setHours(DEFAULT_HOUR, 0, 0, 0);
    if (d <= now) d.setDate(d.getDate() + 1);
    dueAt = d;
  }

  return {
    title: rest.join(" "),
    tags,
    priority,
    folderName,
    dueAt,
    repeat,
    weekday: repeat === "monthly-weekday" ? weekday : null,
    weekOfMonth: repeat === "monthly-weekday" ? weekOfMonth : null,
    durationMinutes,
    matched,
  };
}
