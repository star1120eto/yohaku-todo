"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SavedFilter, Section, Task, Template } from "@/lib/types";
import { DEFAULT_PREFIXES, favoriteKey } from "@/lib/types";
import { parseTitle } from "@/lib/parse";
import { matchesQuery } from "@/lib/format";
import { stripTags } from "@/lib/richTextConfig";
import { buildTaskTree, type TaskNode } from "@/lib/tree";
import { parseQuery, matchTask } from "@/lib/filterQuery";
import {
  api,
  useFolders,
  useMe,
  useSavedFilters,
  useSections,
  useSettings,
  useTasks,
  useTemplates,
  useWorkspaces,
  type ResolvedFavorite,
} from "@/hooks/useData";
import Login from "./Login";
import Sidebar, { type Filter } from "./Sidebar";
import Composer from "./Composer";
import TaskItem from "./TaskItem";
import TaskDetail from "./TaskDetail";
import ShareDialog from "./ShareDialog";
import SettingsDialog from "./SettingsDialog";
import FilterDialog from "./FilterDialog";
import Board from "./Board";
import MonthView from "./MonthView";
import StatsDialog from "./StatsDialog";
import Notifier from "./Notifier";
import { applyTheme } from "@/lib/theme";
import { cancelDeviceNotifications, isNativeApp, shareFile } from "@/lib/native";
import { Field, Modal, PrimaryButton, inputClass } from "./ui";
import { AddIcon, CalendarMonthIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, ExpandMoreIcon, ICON_SIZE, IconText, MenuIcon, SearchIcon, ViewKanbanIcon, ViewListIcon } from "./icons";

const WS_KEY = "yohaku:workspace";
const SIDEBAR_KEY = "yohaku:sidebar";

// ヘッダーの表示切替ボタン(リスト⇄ボード、リスト⇄カレンダー)のラベル。
// アイコン+テキストの組を1箇所にまとめ、サイズ・マークアップの重複を避ける。
function ToggleLabel({
  icon: IconComp,
  label,
}: {
  icon: (props: { size?: number; className?: string }) => React.ReactElement;
  label: string;
}) {
  const Icon = IconComp;
  return (
    <>
      <Icon size={ICON_SIZE.md} /> {label}
    </>
  );
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function endOfToday() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

export default function App() {
  const { user, isLoading, mutate: mutateMe } = useMe();
  const { workspaces, mutate: mutateWs } = useWorkspaces(!!user);
  const [wsId, setWsId] = useState<string | null>(null);
  const { folders, mutate: mutateFolders } = useFolders(wsId);
  const { tasks, loaded: tasksLoaded, commentCounts, mutate: mutateTasks } = useTasks(wsId);
  const {
    settings,
    resolvedFavorites,
    mutate: mutateSettings,
  } = useSettings(!!user);
  const { filters: savedFilters, mutate: mutateFilters } = useSavedFilters(!!user);
  const { templates, mutate: mutateTemplates } = useTemplates(!!user);

  const [filter, setFilter] = useState<Filter>({ type: "all" });
  const currentFolderId = filter.type === "folder" ? filter.folderId : null;
  const { sections, mutate: mutateSections } = useSections(currentFolderId);
  const [addingSection, setAddingSection] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");
  const [boardMode, setBoardMode] = useState(false);
  const [calendarMode, setCalendarMode] = useState(false);
  const [openTask, setOpenTask] = useState<Task | null>(null);
  const [showShare, setShowShare] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [filterDialog, setFilterDialog] = useState<
    { mode: "create" } | { mode: "edit"; filter: SavedFilter } | null
  >(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [wsDialog, setWsDialog] = useState<"create" | "join" | null>(null);

  // タスク検索
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [crossWorkspace, setCrossWorkspace] = useState(false);
  const [crossResults, setCrossResults] = useState<
    (Task & { workspaceName: string })[]
  >([]);
  const [crossLoading, setCrossLoading] = useState(false);
  const [pendingOpenTaskId, setPendingOpenTaskId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterBeforeSearch = useRef<Filter>({ type: "all" });

  const openSearch = () => {
    if (!searchOpen) filterBeforeSearch.current = filter;
    setSearchOpen(true);
    setTimeout(() => searchInputRef.current?.focus(), 0);
  };
  const closeSearch = () => {
    setSearchOpen(false);
    setSearchInput("");
    setCrossResults([]);
    setCrossWorkspace(false);
    setFilter(filterBeforeSearch.current);
  };

  // "/" キーで検索を開く(入力欄フォーカス中は無効)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (target?.isContentEditable) return; // リッチテキストエディタ(メモ・コメント)入力中は無効
      if (e.key === "/") {
        e.preventDefault();
        openSearch();
      } else if (e.key === "Escape" && searchOpen) {
        closeSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (searchOpen) setFilter({ type: "search", q: searchInput });
  }, [searchInput, searchOpen]);

  // 全ワークスペース横断検索(デバウンス)
  useEffect(() => {
    if (!searchOpen || !crossWorkspace || !searchInput.trim()) {
      setCrossResults([]);
      return;
    }
    setCrossLoading(true);
    const timer = setTimeout(() => {
      api(`/api/search?q=${encodeURIComponent(searchInput.trim())}`, "GET")
        .then((res) => setCrossResults(res.results))
        .finally(() => setCrossLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, crossWorkspace, searchOpen]);

  // 検索結果(別ワークスペース)からタスクを開く: WS切替後にタスクが読み込まれたら開く
  useEffect(() => {
    if (!pendingOpenTaskId) return;
    const t = tasks.find((x) => x.id === pendingOpenTaskId);
    if (t) {
      setOpenTask(t);
      setPendingOpenTaskId(null);
    }
  }, [pendingOpenTaskId, tasks]);

  // サイドバーの初期状態: デスクトップは開く(保存値を優先)、モバイルは閉じる
  useEffect(() => {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved !== null) setSidebarOpen(saved === "1");
    else setSidebarOpen(window.matchMedia("(min-width: 1024px)").matches);
  }, []);

  const toggleSidebar = () =>
    setSidebarOpen((v) => {
      localStorage.setItem(SIDEBAR_KEY, v ? "0" : "1");
      return !v;
    });

  // モバイルではナビ操作後にサイドバーを閉じる(デスクトップは開いたまま)
  const closeOnMobile = () => {
    if (!window.matchMedia("(min-width: 1024px)").matches) setSidebarOpen(false);
  };

  // テーマを設定に従って適用
  useEffect(() => {
    if (settings?.theme) applyTheme(settings.theme);
  }, [settings?.theme]);

  // ワークスペース選択の初期化・復元
  useEffect(() => {
    if (workspaces.length === 0) return;
    if (wsId && workspaces.some((w) => w.id === wsId)) return;
    const saved = localStorage.getItem(WS_KEY);
    const target = workspaces.find((w) => w.id === saved) ?? workspaces[0];
    setWsId(target.id);
  }, [workspaces, wsId]);

  useEffect(() => {
    if (wsId) localStorage.setItem(WS_KEY, wsId);
    setFilter({ type: "all" });
  }, [wsId]);

  // フォルダごとのリスト/ボード表示設定を復元
  useEffect(() => {
    if (currentFolderId) {
      setBoardMode(localStorage.getItem(`yohaku:view:${currentFolderId}`) === "board");
    }
  }, [currentFolderId]);

  const toggleBoardView = () => {
    if (!currentFolderId) return;
    setBoardMode((v) => {
      localStorage.setItem(`yohaku:view:${currentFolderId}`, v ? "list" : "board");
      return !v;
    });
  };

  const prefixes = settings?.prefixes ?? DEFAULT_PREFIXES;
  const currentWs = workspaces.find((w) => w.id === wsId) ?? null;
  const canEditWs = currentWs ? currentWs.myRole !== "viewer" : true;
  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    currentWs?.members.forEach((m) => map.set(m.id, m.name));
    return map;
  }, [currentWs]);

  const allTags = useMemo(
    () => [...new Set(tasks.flatMap((t) => t.tags))].sort(),
    [tasks]
  );

  const visibleTasks = useMemo(() => {
    let list = tasks;
    if (filter.type === "today") {
      const start = startOfToday().getTime();
      const end = endOfToday().getTime();
      list = list.filter((t) => {
        const due = t.dueAt ? new Date(t.dueAt).getTime() : null;
        const deadline = t.deadlineAt ? new Date(t.deadlineAt).getTime() : null;
        const dueMatch = due !== null && due <= end && (t.completed ? due >= start : true);
        const deadlineMatch =
          deadline !== null && deadline >= start && deadline <= end;
        return dueMatch || deadlineMatch;
      });
    } else if (filter.type === "folder") {
      list = list.filter((t) => t.folderId === filter.folderId);
    } else if (filter.type === "tag") {
      list = list.filter((t) => t.tags.includes(filter.tag));
    } else if (filter.type === "search") {
      list = list.filter((t) =>
        matchesQuery([t.title, stripTags(t.note), ...t.tags], filter.q)
      );
    } else if (filter.type === "mine") {
      list = list.filter((t) => t.assigneeId === user?.id);
    } else if (filter.type === "saved") {
      const sf = savedFilters.find((f) => f.id === filter.filterId);
      if (sf) {
        const pq = parseQuery(sf.query);
        list = list.filter((t) => matchTask(t, pq, folders));
      }
    }
    return list;
  }, [tasks, filter, user?.id, savedFilters, folders]);

  const { active, completed } = useMemo(() => {
    const sortKey = (t: Task) => [
      t.dueAt ? 0 : 1,
      t.dueAt ? new Date(t.dueAt).getTime() : 0,
      -t.priority,
      t.order,
    ];
    const cmp = (a: Task, b: Task) => {
      const ka = sortKey(a);
      const kb = sortKey(b);
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] !== kb[i]) return (ka[i] as number) - (kb[i] as number);
      }
      return 0;
    };
    return {
      active: visibleTasks.filter((t) => !t.completed).sort(cmp),
      completed: visibleTasks
        .filter((t) => t.completed)
        .sort(
          (a, b) =>
            new Date(b.completedAt ?? 0).getTime() -
            new Date(a.completedAt ?? 0).getTime()
        ),
    };
  }, [visibleTasks]);

  const activeNodes = useMemo(() => buildTaskTree(active), [active]);
  const completedNodes = useMemo(() => buildTaskTree(completed), [completed]);

  // フォルダ表示でセクションが存在する場合、トップレベルタスクをセクションごとにまとめる
  const showSections = filter.type === "folder" && sections.length > 0;
  const sectionGroups = useMemo(() => {
    if (!showSections) return [];
    const topLevel = active.filter((t) => !t.parentId);
    const bySection = new Map<string | null, Task[]>();
    for (const t of topLevel) {
      const key = t.sectionId;
      if (!bySection.has(key)) bySection.set(key, []);
      bySection.get(key)!.push(t);
    }
    const groups: { section: Section | null; nodes: TaskNode[] }[] = [];
    const nodesFor = (topLevelTasks: Task[]): TaskNode[] => {
      const ids = new Set(topLevelTasks.map((t) => t.id));
      const withChildren = active.filter(
        (t) => ids.has(t.id) || (t.parentId && ids.has(t.parentId))
      );
      return buildTaskTree(withChildren);
    };
    // 「セクションなし」は未分類タスクがあるときだけ表示。
    // ユーザーが作成したセクションは、まだタスクが無くても常に列として表示する
    if (bySection.has(null)) {
      groups.push({ section: null, nodes: nodesFor(bySection.get(null)!) });
    }
    for (const s of sections) {
      groups.push({ section: s, nodes: nodesFor(bySection.get(s.id) ?? []) });
    }
    return groups;
  }, [showSections, active, sections]);

  const taskCounts = useMemo(() => {
    const end = endOfToday().getTime();
    return {
      all: tasks.filter((t) => !t.completed).length,
      today: tasks.filter(
        (t) =>
          !t.completed &&
          ((t.dueAt && new Date(t.dueAt).getTime() <= end) ||
            (t.deadlineAt && new Date(t.deadlineAt).getTime() <= end))
      ).length,
      mine: tasks.filter((t) => !t.completed && t.assigneeId === user?.id).length,
    };
  }, [tasks, user?.id]);

  if (isLoading) {
    return (
      <main className="min-h-dvh flex items-center justify-center">
        <span className="text-lg tracking-[0.14em] text-ink-faint">よはく</span>
      </main>
    );
  }
  if (!user) {
    return (
      <Login
        onLogin={() => {
          mutateMe();
          mutateWs();
        }}
      />
    );
  }

  const addTask = async (raw: string) => {
    if (!wsId) return;
    const parsed = parseTitle(raw, prefixes);
    let folderId: string | null =
      filter.type === "folder" ? filter.folderId : null;
    if (parsed.folderName) {
      const res = await api("/api/folders", "POST", {
        workspaceId: wsId,
        name: parsed.folderName,
      });
      folderId = res.folder.id;
      mutateFolders();
    }
    const tags = [...parsed.tags];
    if (filter.type === "tag" && !tags.includes(filter.tag)) {
      tags.push(filter.tag);
    }
    await api("/api/tasks", "POST", {
      workspaceId: wsId,
      title: parsed.title || raw.trim(),
      folderId,
      priority: parsed.priority,
      tags,
      dueAt: parsed.dueAt ? parsed.dueAt.toISOString() : null,
      repeat: parsed.repeat,
      weekday: parsed.weekday,
      weekOfMonth: parsed.weekOfMonth,
      durationMinutes: parsed.durationMinutes,
    });
    mutateTasks();
  };

  const addSectionTask = async (sectionId: string | null, raw: string) => {
    if (!wsId || currentFolderId == null) return;
    const parsed = parseTitle(raw, prefixes);
    await api("/api/tasks", "POST", {
      workspaceId: wsId,
      title: parsed.title || raw.trim(),
      folderId: currentFolderId,
      sectionId,
      priority: parsed.priority,
      tags: parsed.tags,
      dueAt: parsed.dueAt ? parsed.dueAt.toISOString() : null,
      repeat: parsed.repeat,
      weekday: parsed.weekday,
      weekOfMonth: parsed.weekOfMonth,
      durationMinutes: parsed.durationMinutes,
    });
    mutateTasks();
  };

  const addTaskOnDate = async (date: Date, raw: string) => {
    if (!wsId) return;
    const parsed = parseTitle(raw, prefixes);
    let folderId: string | null = filter.type === "folder" ? filter.folderId : null;
    if (parsed.folderName) {
      const res = await api("/api/folders", "POST", { workspaceId: wsId, name: parsed.folderName });
      folderId = res.folder.id;
      mutateFolders();
    }
    const tags = [...parsed.tags];
    if (filter.type === "tag" && !tags.includes(filter.tag)) tags.push(filter.tag);
    const dueAt = new Date(date);
    if (parsed.dueAt) {
      dueAt.setHours(parsed.dueAt.getHours(), parsed.dueAt.getMinutes(), 0, 0);
    } else {
      dueAt.setHours(9, 0, 0, 0);
    }
    await api("/api/tasks", "POST", {
      workspaceId: wsId,
      title: parsed.title || raw.trim(),
      folderId,
      priority: parsed.priority,
      tags,
      dueAt: dueAt.toISOString(),
      repeat: parsed.repeat,
      weekday: parsed.weekday,
      weekOfMonth: parsed.weekOfMonth,
      durationMinutes: parsed.durationMinutes,
    });
    mutateTasks();
  };

  const createSection = async (name: string) => {
    if (!currentFolderId || !name.trim()) return;
    await api("/api/sections", "POST", { folderId: currentFolderId, name: name.trim() });
    mutateSections();
    setAddingSection(false);
    setNewSectionName("");
  };

  const renameSection = async (id: string, name: string) => {
    await api(`/api/sections/${id}`, "PATCH", { name });
    mutateSections();
  };

  const deleteSection = async (id: string) => {
    await api(`/api/sections/${id}`, "DELETE");
    mutateSections();
    mutateTasks();
  };

  const moveTaskToSection = async (taskId: string, sectionId: string | null) => {
    await api(`/api/tasks/${taskId}`, "PATCH", { sectionId });
    mutateTasks();
  };

  const toggleTask = async (task: Task) => {
    if (!task.completed) {
      const hasIncompleteChildren = tasks.some(
        (t) => t.parentId === task.id && !t.completed
      );
      if (
        hasIncompleteChildren &&
        !confirm("未完了のサブタスクが残っていますが、完了にしますか？")
      ) {
        return;
      }
    }
    await api(`/api/tasks/${task.id}`, "PATCH", { completed: !task.completed });
    mutateTasks();
  };

  const saveFolderAsTemplate = async (folderId: string, folderName: string) => {
    if (!wsId) return;
    const name = prompt("テンプレート名", folderName);
    if (!name || !name.trim()) return;
    await api("/api/templates", "POST", { name: name.trim(), workspaceId: wsId, folderId });
    mutateTemplates();
  };

  const applyTemplate = async (template: Template) => {
    if (!wsId) return;
    const folderName = prompt("作成するフォルダ名", template.name);
    if (!folderName || !folderName.trim()) return;
    await api(`/api/templates/${template.id}/apply`, "POST", {
      workspaceId: wsId,
      folderName: folderName.trim(),
    });
    mutateFolders();
    mutateTasks();
  };

  const renameTemplate = async (template: Template) => {
    const name = prompt("テンプレート名を変更", template.name);
    if (!name || !name.trim() || name.trim() === template.name) return;
    await api(`/api/templates/${template.id}`, "PATCH", { name: name.trim() });
    mutateTemplates();
  };

  const deleteTemplate = async (id: string) => {
    await api(`/api/templates/${id}`, "DELETE");
    mutateTemplates();
  };

  const importCsv = async (file: File) => {
    if (!wsId) return;
    const defaultName = file.name.replace(/\.csv$/i, "");
    const folderName = prompt("作成するフォルダ名", defaultName);
    if (!folderName || !folderName.trim()) return;
    const form = new FormData();
    form.set("workspaceId", wsId);
    form.set("folderName", folderName.trim());
    form.set("file", file);
    try {
      const res = await fetch("/api/import/csv", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "インポートに失敗しました");
      mutateFolders();
      mutateTasks();
      alert(`「${data.folder.name}」に${data.tasksCount}件のタスクをインポートしました`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "インポートに失敗しました");
    }
  };

  const exportFolderCsv = (folderId: string) => {
    const url = `/api/export/csv?folderId=${encodeURIComponent(folderId)}`;
    if (isNativeApp()) {
      const name = folders.find((f) => f.id === folderId)?.name ?? "tasks";
      shareFile(url, `${name}.csv`).catch((e) => alert(e.message));
      return;
    }
    // サーバーの Content-Disposition ヘッダーでファイル名・ダウンロード扱いを制御するため、
    // fetch+Blob は使わずエンドポイントへ直接遷移する。失敗時に現在のページを失わないよう
    // 新しいタブで開く。
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const isFavorite = (type: "folder" | "tag" | "filter", ref: string) =>
    (settings?.favorites ?? []).some(
      (f) => favoriteKey(f.type, f.ref) === favoriteKey(type, ref)
    );

  const toggleFavorite = async (type: "folder" | "tag" | "filter", ref: string) => {
    const current = settings?.favorites ?? [];
    const key = favoriteKey(type, ref);
    const exists = current.some((f) => favoriteKey(f.type, f.ref) === key);
    const next = exists
      ? current.filter((f) => favoriteKey(f.type, f.ref) !== key)
      : [...current, { type, ref, order: current.length }];
    await api("/api/settings", "PUT", { favorites: next });
    mutateSettings();
  };

  const reorderFavorites = async (ordered: ResolvedFavorite[]) => {
    const next = ordered.map((f, i) => ({ type: f.type, ref: f.ref, order: i }));
    await api("/api/settings", "PUT", { favorites: next });
    mutateSettings();
  };

  const selectFavorite = (f: ResolvedFavorite) => {
    if (f.type === "folder" && f.workspaceId) {
      if (f.workspaceId !== wsId) setWsId(f.workspaceId);
      setFilter({ type: "folder", folderId: f.ref.split(":")[1] });
    } else if (f.type === "tag") {
      setFilter({ type: "tag", tag: f.ref });
    } else if (f.type === "filter") {
      setFilter({ type: "saved", filterId: f.ref });
    }
    closeOnMobile();
  };

  const filterTitle =
    filter.type === "today"
      ? "今日"
      : filter.type === "mine"
        ? "自分の担当"
        : filter.type === "folder"
          ? folders.find((f) => f.id === filter.folderId)?.name ?? "フォルダ"
          : filter.type === "tag"
            ? `タグ: ${filter.tag}`
            : filter.type === "search"
              ? "検索"
              : filter.type === "saved"
                ? savedFilters.find((f) => f.id === filter.filterId)?.name ?? "フィルター"
                : currentWs?.name ?? "すべて";

  return (
    <div className="min-h-dvh">
      <Notifier
        workspaceId={tasksLoaded ? wsId : null}
        tasks={tasks}
        slackEnabled={settings?.slack?.enabled ?? false}
      />

      {/* メニューを開くボタン(閉じているとき・全サイズ共通) */}
      {!sidebarOpen && (
        <button
          onClick={toggleSidebar}
          aria-label="メニューを開く"
          className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] left-3 z-40 p-2 rounded-lg bg-card/90 border border-line shadow-soft text-ink-soft hover:text-ink backdrop-blur-sm"
        >
          <MenuIcon size={ICON_SIZE.xl} />
        </button>
      )}

      {/* サイドバー(画面の左端に固定。開閉可能) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-paper border-r border-line overflow-y-auto pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)] transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0 shadow-pop lg:shadow-none" : "-translate-x-full"
        }`}
      >
        <button
          onClick={toggleSidebar}
          aria-label="メニューを閉じる"
          className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-3 p-1 text-ink-faint hover:text-ink"
        >
          <ChevronLeftIcon size={ICON_SIZE.xl} />
        </button>
        <Sidebar
          workspaces={workspaces}
          currentWorkspaceId={wsId}
          onSelectWorkspace={(id) => {
            setWsId(id);
            closeOnMobile();
          }}
          onCreateWorkspace={() => setWsDialog("create")}
          onJoinWorkspace={() => setWsDialog("join")}
          onShare={() => setShowShare(true)}
          folders={folders}
          tags={allTags}
          filter={filter}
          onFilter={(f) => {
            if (searchOpen) {
              setSearchOpen(false);
              setSearchInput("");
              setCrossResults([]);
              setCrossWorkspace(false);
            }
            setFilter(f);
            closeOnMobile();
          }}
          onCreateFolder={async (name) => {
            await api("/api/folders", "POST", { workspaceId: wsId, name });
            mutateFolders();
          }}
          onDeleteFolder={async (id) => {
            await api(`/api/folders/${id}`, "DELETE");
            mutateFolders();
            mutateTasks();
            if (filter.type === "folder" && filter.folderId === id) {
              setFilter({ type: "all" });
            }
          }}
          onOpenSettings={() => setShowSettings(true)}
          onOpenStats={() => setShowStats(true)}
          taskCounts={taskCounts}
          savedFilters={savedFilters}
          onCreateFilter={() => setFilterDialog({ mode: "create" })}
          onEditFilter={(f) => setFilterDialog({ mode: "edit", filter: f })}
          onDeleteFilter={async (id) => {
            await api(`/api/filters/${id}`, "DELETE");
            mutateFilters();
            if (filter.type === "saved" && filter.filterId === id) {
              setFilter({ type: "all" });
            }
          }}
          favorites={resolvedFavorites}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          onSelectFavorite={selectFavorite}
          onReorderFavorites={reorderFavorites}
          templates={templates}
          onSaveFolderAsTemplate={saveFolderAsTemplate}
          onApplyTemplate={applyTemplate}
          onRenameTemplate={renameTemplate}
          onDeleteTemplate={deleteTemplate}
          onImportCsv={importCsv}
          onExportFolderCsv={exportFolderCsv}
        />
      </aside>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
          onClick={toggleSidebar}
        />
      )}

      {/* メイン */}
      <main
        className={`min-w-0 px-5 sm:px-10 pt-[calc(4rem+env(safe-area-inset-top))] lg:pt-10 pb-[calc(6rem+env(safe-area-inset-bottom))] transition-[padding] duration-200 ${
          sidebarOpen ? "lg:pl-72" : "lg:pl-0"
        }`}
      >
        <div className="max-w-2xl mx-auto">
            <div className="flex items-center gap-2 mb-6">
              <h2 className="text-2xl font-normal tracking-tight flex-1">
                {filterTitle}
              </h2>
              {!searchOpen && !calendarMode && filter.type === "folder" && sections.length > 0 && (
                <button
                  onClick={toggleBoardView}
                  className="inline-flex items-center gap-1 text-xs text-ink-faint hover:text-ink transition-colors"
                >
                  {boardMode ? (
                    <ToggleLabel icon={ViewListIcon} label="リスト" />
                  ) : (
                    <ToggleLabel icon={ViewKanbanIcon} label="ボード" />
                  )}
                </button>
              )}
              {!searchOpen && !calendarMode && canEditWs && filter.type === "folder" && (
                <button
                  onClick={() => setAddingSection(true)}
                  className="text-xs text-ink-faint hover:text-ink transition-colors"
                >
                  <IconText icon={AddIcon} size={ICON_SIZE.md}>セクション</IconText>
                </button>
              )}
              {!searchOpen && (
                <button
                  onClick={() => setCalendarMode((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-ink-faint hover:text-ink transition-colors"
                >
                  {calendarMode ? (
                    <ToggleLabel icon={ViewListIcon} label="リスト" />
                  ) : (
                    <ToggleLabel icon={CalendarMonthIcon} label="カレンダー" />
                  )}
                </button>
              )}
              {!searchOpen && (
                <button
                  onClick={openSearch}
                  aria-label="検索"
                  className="p-1.5 text-ink-faint hover:text-ink transition-colors"
                >
                  <SearchIcon size={ICON_SIZE.lg} />
                </button>
              )}
            </div>
            {addingSection && (
              <form
                className="flex gap-2 mb-4 -mt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  createSection(newSectionName);
                }}
              >
                <input
                  autoFocus
                  className={`${inputClass} text-sm`}
                  placeholder="セクション名"
                  value={newSectionName}
                  onChange={(e) => setNewSectionName(e.target.value)}
                  onBlur={() => {
                    if (!newSectionName.trim()) setAddingSection(false);
                  }}
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg border border-line px-3 text-sm text-ink-soft hover:text-ink"
                >
                  追加
                </button>
              </form>
            )}

            {searchOpen && (
              <div className="mb-6 animate-fade-up">
                <div className="flex items-center gap-2 rounded-xl border border-line bg-card px-4 py-2.5 shadow-soft focus-within:border-accent/50">
                  <SearchIcon size={ICON_SIZE.md} className="text-ink-faint shrink-0" />
                  <input
                    ref={searchInputRef}
                    className="flex-1 bg-transparent text-sm placeholder:text-ink-faint"
                    placeholder="タイトル・メモ・タグで検索"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                  <button
                    onClick={closeSearch}
                    aria-label="検索を閉じる"
                    className="text-ink-faint hover:text-ink shrink-0"
                  >
                    <CloseIcon size={ICON_SIZE.md} />
                  </button>
                </div>
                <label className="flex items-center gap-1.5 mt-2 px-1 text-xs text-ink-soft cursor-pointer">
                  <input
                    type="checkbox"
                    checked={crossWorkspace}
                    onChange={(e) => setCrossWorkspace(e.target.checked)}
                    className="accent-accent"
                  />
                  すべてのワークスペースを検索
                </label>
              </div>
            )}

            {!searchOpen && !calendarMode && canEditWs && (
              <Composer prefixes={prefixes} onSubmit={addTask} />
            )}
            {!searchOpen && !calendarMode && !canEditWs && (
              <p className="text-xs text-ink-faint mb-6 rounded-lg bg-card border border-line px-3 py-2">
                閲覧のみの権限です。タスクの完了/未完了は変更できます。
              </p>
            )}

            {calendarMode ? (
              <MonthView
                tasks={visibleTasks}
                onToggle={toggleTask}
                onOpen={setOpenTask}
                onAddTask={addTaskOnDate}
              />
            ) : searchOpen && crossWorkspace ? (
              <SearchResults
                loading={crossLoading}
                results={crossResults}
                query={searchInput}
                onOpen={(t) => {
                  if (t.workspaceId === wsId) {
                    setOpenTask(tasks.find((x) => x.id === t.id) ?? null);
                  } else {
                    setPendingOpenTaskId(t.id);
                    setWsId(t.workspaceId);
                  }
                  closeSearch();
                }}
              />
            ) : active.length === 0 && completed.length === 0 ? (
              <p className="text-center text-sm text-ink-faint py-20">
                {searchOpen ? (
                  "見つかりませんでした。"
                ) : (
                  <>
                    まだタスクがありません。
                    <br />
                    余白を楽しみましょう。
                  </>
                )}
              </p>
            ) : (
              <>
                {showSections && boardMode ? (
                  <Board
                    groups={sectionGroups}
                    memberNameById={memberNameById}
                    onOpen={setOpenTask}
                    onMoveTask={moveTaskToSection}
                    onAddTask={(sectionId, title) => addSectionTask(sectionId, title)}
                    onRenameSection={renameSection}
                    onDeleteSection={deleteSection}
                  />
                ) : showSections ? (
                  <div className="space-y-7">
                    {sectionGroups.map((g) => (
                      <SectionBlock
                        key={g.section?.id ?? "none"}
                        section={g.section}
                        nodes={g.nodes}
                        memberNameById={memberNameById}
                        onToggle={toggleTask}
                        onOpen={setOpenTask}
                        onAddTask={(title) => addSectionTask(g.section?.id ?? null, title)}
                        onRename={
                          g.section ? (name) => renameSection(g.section!.id, name) : undefined
                        }
                        onDelete={g.section ? () => deleteSection(g.section!.id) : undefined}
                      />
                    ))}
                  </div>
                ) : (
                  <ul>
                    {activeNodes.map((n) => (
                      <TaskItem
                        key={n.task.id}
                        task={n.task}
                        depth={n.depth}
                        childCount={n.childCount}
                        completedChildCount={n.completedChildCount}
                        assigneeName={
                          n.task.assigneeId ? memberNameById.get(n.task.assigneeId) : undefined
                        }
                        commentCount={commentCounts[n.task.id] ?? 0}
                        onToggle={toggleTask}
                        onOpen={setOpenTask}
                      />
                    ))}
                  </ul>
                )}

                {completed.length > 0 && (
                  <div className="mt-10">
                    <button
                      onClick={() => setShowCompleted((v) => !v)}
                      className="text-xs text-ink-faint hover:text-ink transition-colors"
                    >
                      <IconText icon={showCompleted ? ExpandMoreIcon : ChevronRightIcon} size={ICON_SIZE.md}>
                        完了済み（{completed.length}）
                      </IconText>
                    </button>
                    {showCompleted && (
                      <ul className="mt-2">
                        {completedNodes.map((n) => (
                          <TaskItem
                            key={n.task.id}
                            task={n.task}
                            depth={n.depth}
                            childCount={n.childCount}
                            completedChildCount={n.completedChildCount}
                            assigneeName={
                              n.task.assigneeId ? memberNameById.get(n.task.assigneeId) : undefined
                            }
                            commentCount={commentCounts[n.task.id] ?? 0}
                            onToggle={toggleTask}
                            onOpen={setOpenTask}
                          />
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </main>

      {/* ダイアログ群 */}
      {openTask && (
        <TaskDetail
          key={openTask.id}
          task={openTask}
          folders={folders}
          allTasks={tasks}
          members={currentWs?.members ?? []}
          canEdit={canEditWs}
          meId={user.id}
          onOpenTask={setOpenTask}
          onTasksChanged={mutateTasks}
          onSave={async (patch) => {
            await api(`/api/tasks/${openTask.id}`, "PATCH", patch);
            // 閉じてすぐ開き直しても保存後の内容になるよう、再取得を待つ
            await mutateTasks();
          }}
          onDelete={async () => {
            await api(`/api/tasks/${openTask.id}`, "DELETE");
            mutateTasks();
          }}
          onClose={() => setOpenTask(null)}
        />
      )}
      {showShare && currentWs && (
        <ShareDialog
          workspace={currentWs}
          meId={user.id}
          onChanged={() => {
            mutateWs();
            setWsId(null);
          }}
          onClose={() => setShowShare(false)}
        />
      )}
      {showSettings && settings && (
        <SettingsDialog
          settings={settings}
          userName={user.name}
          workspaceId={wsId}
          workspaceName={currentWs?.name}
          onSaved={() => mutateSettings()}
          onLogout={async () => {
            await cancelDeviceNotifications().catch(() => {});
            await api("/api/auth", "DELETE");
            localStorage.removeItem(WS_KEY);
            location.reload();
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
      {wsDialog && (
        <WorkspaceDialog
          mode={wsDialog}
          onDone={(newWsId) => {
            mutateWs();
            if (newWsId) setWsId(newWsId);
            setWsDialog(null);
          }}
          onClose={() => setWsDialog(null)}
        />
      )}
      {filterDialog && (
        <FilterDialog
          existing={filterDialog.mode === "edit" ? filterDialog.filter : null}
          folders={folders}
          onSaved={mutateFilters}
          onClose={() => setFilterDialog(null)}
        />
      )}
      {showStats && (
        <StatsDialog workspaces={workspaces} onClose={() => setShowStats(false)} />
      )}
    </div>
  );
}

function SectionBlock({
  section,
  nodes,
  memberNameById,
  onToggle,
  onOpen,
  onAddTask,
  onRename,
  onDelete,
}: {
  section: Section | null;
  nodes: TaskNode[];
  memberNameById: Map<string, string>;
  onToggle: (task: Task) => void;
  onOpen: (task: Task) => void;
  onAddTask: (title: string) => void;
  onRename?: (name: string) => void;
  onDelete?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(section?.name ?? "");

  return (
    <div>
      <div className="group flex items-center gap-2 mb-1.5">
        {renaming ? (
          <form
            className="flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim() && onRename) onRename(name.trim());
              setRenaming(false);
            }}
          >
            <input
              autoFocus
              className="w-full bg-transparent text-[11px] text-ink-soft border-b border-line"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setRenaming(false)}
            />
          </form>
        ) : (
          <button
            onClick={() => onRename && setRenaming(true)}
            className="text-[11px] text-ink-faint flex-1 text-left"
          >
            {section ? section.name : "セクションなし"}
          </button>
        )}
        <button
          onClick={() => setAdding(true)}
          className="text-ink-faint hover:text-ink opacity-0 group-hover:opacity-100 transition-opacity text-xs"
          title="タスクを追加"
        >
          <AddIcon size={ICON_SIZE.md} />
        </button>
        {onDelete && (
          <button
            onClick={() => {
              if (confirm(`セクション「${section?.name}」を削除しますか？（中のタスクは残ります）`)) {
                onDelete();
              }
            }}
            className="text-ink-faint hover:text-danger opacity-0 group-hover:opacity-100 transition-opacity text-xs"
            title="削除"
          >
            <CloseIcon size={ICON_SIZE.md} />
          </button>
        )}
      </div>
      <ul>
        {nodes.map((n) => (
          <TaskItem
            key={n.task.id}
            task={n.task}
            depth={n.depth}
            childCount={n.childCount}
            completedChildCount={n.completedChildCount}
            assigneeName={
              n.task.assigneeId ? memberNameById.get(n.task.assigneeId) : undefined
            }
            onToggle={onToggle}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {adding && (
        <form
          className="flex gap-2 mt-1.5 px-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) onAddTask(title.trim());
            setTitle("");
            setAdding(false);
          }}
        >
          <input
            autoFocus
            className="flex-1 bg-transparent text-sm border-b border-line py-1"
            placeholder="タスクを追加"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (!title.trim()) setAdding(false);
            }}
          />
        </form>
      )}
      {nodes.length === 0 && !adding && (
        <p className="px-2 text-xs text-ink-faint">タスクなし</p>
      )}
    </div>
  );
}

function SearchResults({
  loading,
  results,
  query,
  onOpen,
}: {
  loading: boolean;
  results: (Task & { workspaceName: string })[];
  query: string;
  onOpen: (t: Task & { workspaceName: string }) => void;
}) {
  if (!query.trim()) {
    return (
      <p className="text-center text-sm text-ink-faint py-20">
        キーワードを入力してください。
      </p>
    );
  }
  if (loading) {
    return <p className="text-center text-sm text-ink-faint py-20">検索中…</p>;
  }
  if (results.length === 0) {
    return (
      <p className="text-center text-sm text-ink-faint py-20">
        見つかりませんでした。
      </p>
    );
  }
  return (
    <ul>
      {results.map((t) => (
        <li key={t.id} className="border-b border-line/70 last:border-b-0">
          <button
            onClick={() => onOpen(t)}
            className="w-full text-left px-2 py-3 hover:bg-card/70 rounded-lg transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className={`text-sm truncate ${t.completed ? "text-ink-faint line-through" : ""}`}>
                {t.title}
              </span>
            </div>
            <span className="text-[11px] text-ink-faint">{t.workspaceName}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function WorkspaceDialog({
  mode,
  onDone,
  onClose,
}: {
  mode: "create" | "join";
  onDone: (wsId: string | null) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res =
        mode === "create"
          ? await api("/api/workspaces", "POST", { name: value.trim() })
          : await api("/api/join", "POST", { code: value.trim() });
      onDone(res.workspace?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "エラーが発生しました");
      setBusy(false);
    }
  };

  return (
    <Modal
      title={mode === "create" ? "ワークスペースを作成" : "招待コードで参加"}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <Field label={mode === "create" ? "ワークスペース名" : "招待コード"}>
          <input
            autoFocus
            className={inputClass}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={mode === "create" ? "チームA" : "例: 3f2a9c81e0"}
          />
        </Field>
        {error && <p className="text-xs text-danger mb-3">{error}</p>}
        <div className="flex justify-end">
          <PrimaryButton type="submit" disabled={!value.trim() || busy}>
            {mode === "create" ? "作成" : "参加"}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}
