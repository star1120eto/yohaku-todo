import type { Task } from "./types";

/** iOS は予約できるローカル通知が 64 件まで。 */
export const MAX_SCHEDULED = 60;

export interface PlannedNotification {
  id: number;
  body: string;
  at: Date;
}

// Android の通知 ID は 32bit 整数なので、文字列のキーから作る
function notificationId(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
  return (h & 0x7fffffff) || 1;
}

/** タスク一覧から、端末に予約するこれからの通知を近い順に作る。 */
export function planNotifications(tasks: Task[], now: Date = new Date()): PlannedNotification[] {
  const plan: PlannedNotification[] = [];
  const add = (key: string, at: Date, body: string) => {
    if (at > now) plan.push({ id: notificationId(key), at, body });
  };
  for (const t of tasks) {
    if (t.completed) continue;
    if (t.dueAt) {
      for (const min of t.reminders ?? [0]) {
        add(
          `${t.id}:${min}`,
          new Date(new Date(t.dueAt).getTime() - min * 60000),
          min === 0 ? `「${t.title}」の時間です` : `${min}分前: ${t.title}`
        );
      }
    }
    if (t.deadlineAt) {
      const d = new Date(t.deadlineAt);
      d.setHours(9, 0, 0, 0);
      add(`${t.id}:deadline`, d, `今日が締切: ${t.title}`);
    }
  }
  return plan.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_SCHEDULED);
}
