import { describe, it, expect } from "vitest";
import { deleteAccount } from "@/lib/account";
import type { Database, Task, Workspace } from "@/lib/types";

const ws = (id: string, ownerId: string, memberIds: string[] = []) =>
  ({ id, name: id, ownerId, memberIds, memberRoles: { bob: "viewer" }, private: false }) as unknown as Workspace;
const task = (id: string, workspaceId: string, over: Partial<Task> = {}) =>
  ({ id, workspaceId, createdBy: "alice", assigneeId: null, ...over }) as unknown as Task;

function sample(): Database {
  const own = (userId: string) => ({ userId });
  return {
    users: [{ id: "alice" }, { id: "bob" }],
    sessions: [own("alice"), own("bob")],
    workspaces: [ws("solo", "alice"), ws("shared", "alice", ["bob"]), ws("bobs", "bob", ["alice"])],
    folders: [{ id: "f1", workspaceId: "solo" }, { id: "f2", workspaceId: "shared" }],
    sections: [{ id: "s1", workspaceId: "solo" }],
    tasks: [task("t1", "solo"), task("t2", "shared"), task("t3", "bobs", { assigneeId: "alice" })],
    settings: [own("alice"), own("bob")],
    savedFilters: [own("alice")],
    completions: [own("alice"), own("bob")],
    activities: [
      { actorId: "alice", workspaceId: "shared" },
      { actorId: "bob", workspaceId: "shared" },
      { actorId: "bob", workspaceId: "solo" },
    ],
    comments: [
      { id: "c1", authorId: "alice", workspaceId: "bobs", taskId: "t3" },
      { id: "c2", authorId: "bob", workspaceId: "shared", taskId: "t2" },
      { id: "c3", authorId: "bob", workspaceId: "solo", taskId: "t1" },
    ],
    templates: [{ ownerId: "alice" }, { ownerId: "bob" }],
    googleAccounts: [own("alice")],
    gcalEventLinks: [{ userId: "alice", taskId: "t2" }, { userId: "bob", taskId: "t1" }],
    apiTokens: [own("alice"), own("bob")],
    webhooks: [own("alice"), { userId: "bob", workspaceId: "shared" }],
  } as unknown as Database;
}

describe("deleteAccount", () => {
  const db = sample();
  deleteAccount(db, "alice");

  it("本人の情報(アカウント・セッション・設定・トークン等)をすべて消す", () => {
    expect(db.users.map((u) => u.id)).toEqual(["bob"]);
    for (const list of [db.sessions, db.settings, db.completions, db.apiTokens]) {
      expect(list).toEqual([{ userId: "bob" }]);
    }
    expect(db.savedFilters).toEqual([]);
    expect(db.googleAccounts).toEqual([]);
    expect(db.templates).toEqual([{ ownerId: "bob" }]);
    expect(db.webhooks).toEqual([{ userId: "bob", workspaceId: "shared" }]);
  });

  it("自分だけのワークスペースは中身ごと消す", () => {
    expect(db.folders.map((f) => f.id)).toEqual(["f2"]);
    expect(db.sections).toEqual([]);
    expect(db.tasks.map((t) => t.id)).toEqual(["t2", "t3"]);
    expect(db.gcalEventLinks).toEqual([]);
  });

  it("他の人がいるワークスペースは所有者を引き継いで残す", () => {
    const shared = db.workspaces.find((w) => w.id === "shared")!;
    expect(shared.ownerId).toBe("bob");
    expect(shared.memberIds).toEqual([]);
    expect(shared.memberRoles).toEqual({});
  });

  it("他の人のワークスペースからは退出し、担当とコメントを外す", () => {
    expect(db.workspaces.find((w) => w.id === "bobs")!.memberIds).toEqual([]);
    expect(db.tasks.find((t) => t.id === "t3")!.assigneeId).toBeNull();
    expect(db.comments.map((c) => c.id)).toEqual(["c2"]);
    expect(db.activities).toEqual([{ actorId: "bob", workspaceId: "shared" }]);
  });
});
