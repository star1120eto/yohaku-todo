// ストア掲載用の画像を、手元で起動したアプリから撮る。
// 使い方: アプリを起動してから `node scripts/store-screenshots.mjs http://localhost:3000`
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3000";
const out = "docs/store/screenshots";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const devices = [
  { name: "iphone", viewport: { width: 430, height: 932 }, deviceScaleFactor: 3 }, // 1290x2796
  { name: "ipad", viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 2 }, // 2048x2732
  { name: "android", viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 }, // 1080x1920
];

for (const { name, ...device } of devices) {
  const page = await browser.newPage({ ...device, locale: "ja-JP" });
  await page.goto(base);
  await page.getByPlaceholder("メールアドレス").fill(`store-${name}-${Date.now()}@example.com`);
  await page.getByPlaceholder(/パスワード/).fill("password123");
  await page.getByRole("button", { name: "アカウントを作成" }).click();
  await page.getByRole("heading", { name: "プライベート" }).waitFor();
  const input = page.getByPlaceholder(/タスクを追加/);
  for (const t of ["企画書を出す 今日 18:00 !高 #仕事", "牛乳を買う 明日 #買い物", "週次レビュー 毎週金曜 18:00", "部屋の掃除 30分"]) {
    await input.fill(t);
    await input.press("Enter");
    await page.waitForTimeout(600);
  }
  const shot = async (file) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${name}-${file}.png` });
  };
  await shot("1-list");
  await input.fill("打ち合わせ 来週金曜 午後3時 #仕事");
  await page.getByRole("button", { name: "日時を指定" }).click();
  await shot("2-input");
  await input.fill("");
  await page.getByRole("button", { name: "日時を指定" }).click();
  await page.getByRole("button", { name: "カレンダー" }).click();
  await shot("3-calendar");
  await page.close();
}

// Google Play のフィーチャーグラフィック
const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
await page.setContent(`<body style="margin:0;height:500px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#f5f3f0;color:#33312e;font-family:sans-serif">
<div style="font-size:96px;letter-spacing:.14em">よはく</div><div style="font-size:30px;margin-top:16px">余白を大切にする、静かな ToDo。</div></body>`);
await page.screenshot({ path: `${out}/play-feature-graphic.png` });
await browser.close();
