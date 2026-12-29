import { test, expect } from "@playwright/test";
import { register, addTask } from "./helpers";

// Android の WebView が差し込むブリッジを置き、アプリ内として動く画面を確認する
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { androidBridge: unknown }).androidBridge = { postMessage() {} };
  });
});

test("アプリ内でもタスクを追加でき、通知の設定は端末向けの表示になる", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await register(page);
  await addTask(page, "アプリから追加");
  await expect(page.getByText("アプリから追加")).toBeVisible();
  await page.getByRole("button", { name: "設定", exact: true }).click();
  await expect(page.getByRole("button", { name: "端末の通知を許可する" })).toBeVisible();
  expect(errors).toEqual([]);
});
