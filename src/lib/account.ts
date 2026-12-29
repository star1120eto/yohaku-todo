import type { Database } from "./types";

/**
 * アカウントと本人のデータを削除する(アプリストアの要件)。
 * 他のメンバーがいるワークスペースは所有者を引き継いで残し、自分だけのものは中身ごと消す。
 */
export function deleteAccount(db: Database, userId: string): void {
  const removed = new Set<string>();
  for (const ws of db.workspaces) {
    ws.memberIds = ws.memberIds.filter((id) => id !== userId);
    if (ws.memberRoles) delete ws.memberRoles[userId];
    if (ws.ownerId !== userId) continue;
    const [heir, ...rest] = ws.memberIds;
    if (!heir) {
      removed.add(ws.id);
      continue;
    }
    ws.ownerId = heir;
    ws.memberIds = rest;
    if (ws.memberRoles) delete ws.memberRoles[heir];
  }

  const kept = <T extends { workspaceId: string }>(list: T[]) =>
    list.filter((x) => !removed.has(x.workspaceId));
  const removedTasks = new Set(db.tasks.filter((t) => removed.has(t.workspaceId)).map((t) => t.id));

  db.workspaces = db.workspaces.filter((w) => !removed.has(w.id));
  db.folders = kept(db.folders);
  db.sections = kept(db.sections);
  db.tasks = kept(db.tasks);
  for (const t of db.tasks) {
    if (t.assigneeId === userId) t.assigneeId = null;
  }
  db.comments = kept(db.comments).filter((c) => c.authorId !== userId);
  db.activities = kept(db.activities).filter((a) => a.actorId !== userId);
  db.webhooks = db.webhooks.filter((w) => w.userId !== userId && !removed.has(w.workspaceId));
  db.gcalEventLinks = db.gcalEventLinks.filter(
    (l) => l.userId !== userId && !removedTasks.has(l.taskId)
  );
  db.completions = db.completions.filter((c) => c.userId !== userId);
  db.templates = db.templates.filter((t) => t.ownerId !== userId);
  db.savedFilters = db.savedFilters.filter((f) => f.userId !== userId);
  db.settings = db.settings.filter((s) => s.userId !== userId);
  db.googleAccounts = db.googleAccounts.filter((a) => a.userId !== userId);
  db.apiTokens = db.apiTokens.filter((t) => t.userId !== userId);
  db.sessions = db.sessions.filter((s) => s.userId !== userId);
  db.users = db.users.filter((u) => u.id !== userId);
}
