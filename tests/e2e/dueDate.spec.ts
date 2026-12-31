import { test, expect } from "@playwright/test";
import { register } from "./helpers";

// 「今日」「明日」の表示は実行日で変わるため、ブラウザの時刻を水曜の午前に固定する
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-17T10:00:00"));
});

test("入力欄の「日時を指定」で曜日と時刻を選んでタスクを作れる", async ({ page }) => {
  await register(page);
  const input = page.getByPlaceholder(/タスクを追加/);
  await input.fill("打ち合わせ");
  await page.getByRole("button", { name: "日時を指定" }).click();
  const picker = page.getByTestId("due-picker");
  // 選び直すと前の指定が置き換わる
  await picker.getByRole("button", { name: "明日" }).click();
  await picker.getByRole("button", { name: "金", exact: true }).click();
  await picker.getByLabel("時刻").fill("15:30");
  await expect(input).toHaveValue("打ち合わせ 金曜 15:30");
  await expect(page.getByTestId("composer-preview")).toContainText("(金) 15:30");
  await input.press("Enter");
  const item = page.locator("li").filter({ hasText: "打ち合わせ" });
  await expect(item).toContainText("15:30");
});

test("日本語の日付と時刻を文章で入力できる", async ({ page }) => {
  await register(page);
  const input = page.getByPlaceholder(/タスクを追加/);
  await input.fill("年末の掃除 12月31日 午後3時");
  await input.press("Enter");
  const item = page.locator("li").filter({ hasText: "年末の掃除" });
  await expect(item).toContainText("12/31");
  await expect(item).toContainText("15:00");
});
