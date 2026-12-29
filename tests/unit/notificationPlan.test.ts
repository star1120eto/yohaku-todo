import { describe, it, expect } from "vitest";
import { planNotifications, MAX_SCHEDULED } from "@/lib/notificationPlan";
import type { Task } from "@/lib/types";

const NOW = new Date(2026, 5, 17, 10, 0);
const at = (d: number, h: number) => new Date(2026, 5, d, h, 0).toISOString();
const task = (over: Partial<Task>) =>
  ({ id: "t", title: "会議", completed: false, dueAt: null, deadlineAt: null, reminders: [0], ...over }) as Task;

describe("planNotifications", () => {
  it("期日と事前リマインダーのうち、未来のものを時刻順に予約する", () => {
    const plan = planNotifications([task({ dueAt: at(17, 12), reminders: [0, 60, 1440] })], NOW);
    expect(plan.map((n) => [n.at.getHours(), n.body])).toEqual([
      [11, "60分前: 会議"],
      [12, "「会議」の時間です"],
    ]);
  });

  it("締切は当日の9時に予約する", () => {
    const [n] = planNotifications([task({ deadlineAt: at(20, 23) })], NOW);
    expect([n.at.getDate(), n.at.getHours(), n.body]).toEqual([20, 9, "今日が締切: 会議"]);
  });

  it("完了済み・日時なし・過去のものは予約しない", () => {
    expect(
      planNotifications(
        [task({ dueAt: at(18, 9), completed: true }), task({}), task({ dueAt: at(16, 9) })],
        NOW
      )
    ).toEqual([]);
  });

  it("通知IDは正の32bit整数で、タスクとタイミングごとに異なる", () => {
    const plan = planNotifications(
      [task({ id: "a", dueAt: at(18, 9), reminders: [0, 10] }), task({ id: "b", dueAt: at(18, 9) })],
      NOW
    );
    const ids = plan.map((n) => n.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => Number.isInteger(id) && id > 0 && id < 2 ** 31)).toBe(true);
  });

  it("端末の上限を超えないよう、近いものから残す", () => {
    const many = Array.from({ length: 100 }, (_, i) =>
      task({ id: `t${i}`, dueAt: new Date(NOW.getTime() + (100 - i) * 60000).toISOString() })
    );
    const plan = planNotifications(many, NOW);
    expect(plan).toHaveLength(MAX_SCHEDULED);
    expect(plan[0].at.getTime()).toBe(NOW.getTime() + 60000);
  });
});
