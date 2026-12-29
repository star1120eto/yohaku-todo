import { test, expect } from "@playwright/test";
import { register } from "./helpers";

test("プライバシーポリシーとサポートはログインせずに読める", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "プライバシーポリシー" }).click();
  await expect(page.getByRole("heading", { name: "プライバシーポリシー" })).toBeVisible();
  await page.goto("/support");
  await expect(page.getByRole("heading", { name: "サポート" })).toBeVisible();
});

test("設定からパスワードを確認してアカウントを削除できる", async ({ page }) => {
  const me = () => page.request.get("/api/auth").then((r) => r.json());
  await register(page);
  const { user } = await me();
  await page.getByRole("button", { name: "設定", exact: true }).click();
  await page.getByRole("button", { name: "アカウントを削除" }).click();
  const password = page.getByPlaceholder("確認のためパスワードを入力");

  await password.fill("wrong-password");
  await page.getByRole("button", { name: "完全に削除する" }).click();
  await expect(page.getByText("パスワードが正しくありません")).toBeVisible();

  await password.fill("password123");
  await page.getByRole("button", { name: "完全に削除する" }).click();
  await expect(page.getByRole("button", { name: "アカウントを作成" })).toBeVisible();
  expect((await me()).user).toBeNull();

  const login = await page.request.post("/api/auth/login", {
    data: { email: user.email, password: "password123" },
  });
  expect(login.status()).toBe(401);
});
