"use client";

import { useState } from "react";

const CHOICES = [
  ["今日", "今日"],
  ["明日", "明日"],
  ...["月", "火", "水", "木", "金", "土", "日"].map((w) => [w, `${w}曜`]),
];

const chip = "rounded-full bg-field border border-line px-3 py-1 text-xs text-ink-soft hover:text-ink";
const field = "rounded-lg bg-field border border-line px-2 py-1 text-xs text-ink";

/**
 * 日付・曜日・時刻を選ぶと、タイトル解析が読める語句を入力欄へ書き足す。
 * 選び直したときは、前に書き足した同じ種類の語句を置き換える。
 */
export default function DueQuickPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const [added, setAdded] = useState<{ date?: string; time?: string }>({});

  const pick = (kind: "date" | "time", word: string) => {
    const tokens = value.split(/\s+/).filter(Boolean);
    const prev = added[kind];
    const at = prev ? tokens.lastIndexOf(prev) : -1;
    if (at >= 0) tokens.splice(at, 1);
    if (word) tokens.push(word);
    onChange(tokens.join(" "));
    setAdded({ ...added, [kind]: word || undefined });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 px-2 pt-2.5" data-testid="due-picker">
      {CHOICES.map(([label, word]) => (
        <button key={label} type="button" className={chip} onClick={() => pick("date", word)}>
          {label}
        </button>
      ))}
      <input
        type="date"
        aria-label="日付"
        className={field}
        onChange={(e) => pick("date", e.target.value.replace(/-0?/g, "/"))}
      />
      <input
        type="time"
        aria-label="時刻"
        className={field}
        onChange={(e) => pick("time", e.target.value)}
      />
    </div>
  );
}
