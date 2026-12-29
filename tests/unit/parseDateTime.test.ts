import { describe, it, expect } from "vitest";
import { parseTitle } from "@/lib/parse";
import { DEFAULT_PREFIXES } from "@/lib/types";

// 2026-06-17(水) 10:00
const NOW = new Date(2026, 5, 17, 10, 0, 0);
const due = (input: string) => {
  const d = parseTitle(input, DEFAULT_PREFIXES, NOW).dueAt;
  if (!d) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

describe("日本語の日付指定", () => {
  it.each([
    ["会議 12月25日", "2026-12-25 09:00"],
    ["会議 12月25日(金)", "2026-12-25 09:00"],
    ["会議 3月1日", "2027-03-01 09:00"],
    ["会議 2027年1月5日", "2027-01-05 09:00"],
    ["会議 25日", "2026-06-25 09:00"],
    ["会議 5日", "2026-07-05 09:00"],
    ["会議 3日後", "2026-06-20 09:00"],
    ["会議 2週間後", "2026-07-01 09:00"],
    ["会議 1ヶ月後", "2026-07-17 09:00"],
  ])("%s", (input, expected) => {
    expect(due(input)).toBe(expected);
    expect(parseTitle(input, DEFAULT_PREFIXES, NOW).title).toBe("会議");
  });
});

describe("曜日指定", () => {
  it.each([
    ["会議 今週金曜", "2026-06-19 09:00"],
    ["会議 来週金曜", "2026-06-26 09:00"],
    ["会議 来週の月曜日", "2026-06-22 09:00"],
    ["会議 再来週火曜", "2026-06-30 09:00"],
    ["会議 来週 金曜", "2026-06-26 09:00"],
  ])("%s", (input, expected) => expect(due(input)).toBe(expected));
});

describe("時刻指定", () => {
  it.each([
    ["会議 午後3時", "2026-06-17 15:00"],
    ["会議 午後3時半", "2026-06-17 15:30"],
    ["会議 午前11時15分", "2026-06-17 11:15"],
    ["会議 午後12時", "2026-06-17 12:00"],
    ["会議 明日15時", "2026-06-18 15:00"],
    ["会議 明日の午後3時", "2026-06-18 15:00"],
    ["会議 金曜の15:30", "2026-06-19 15:30"],
    ["会議 12月25日18時", "2026-12-25 18:00"],
    ["会議 6/20の9時", "2026-06-20 09:00"],
    ["会議 １５：００", "2026-06-17 15:00"],
    ["会議 １２月２５日", "2026-12-25 09:00"],
  ])("%s", (input, expected) => expect(due(input)).toBe(expected));
});

describe("日時でない語句は本文に残す", () => {
  it.each(["の15時", "2月30日", "25時", "13月1日", "午後の紅茶を買う", "母の日", "3日後に提出する資料", "朝の会"])(
    "%s",
    (word) => {
      const r = parseTitle(`メモ ${word}`, DEFAULT_PREFIXES, NOW);
      expect(r.title).toBe(`メモ ${word}`);
      expect(r.dueAt).toBeNull();
    }
  );

  it("全角の文字を含むタイトルは書き換えない", () => {
    expect(parseTitle("ＡＢＣの確認 明日", DEFAULT_PREFIXES, NOW).title).toBe("ＡＢＣの確認");
  });
});
