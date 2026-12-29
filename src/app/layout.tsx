import type { Metadata, Viewport } from "next";
import { Zen_Maru_Gothic } from "next/font/google";
import "./globals.css";

// 本文・ロゴともに丸ゴシックの Zen Maru Gothic を使う。
const sans = Zen_Maru_Gothic({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-zen-maru",
  preload: false,
});

export const metadata: Metadata = {
  title: "よはく",
  description: "余白を大切にする、静かなToDoアプリ",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "よはく",
  },
};

export const viewport: Viewport = {
  themeColor: "#f5f3f0",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover", // ノッチのある端末で env(safe-area-inset-*) を使う
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 再読み込み時のダークモードのちらつきを防ぐため、描画前にクラスを付与する
  const themeScript = `(function(){try{var t=localStorage.getItem('yohaku:theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;
  return (
    <html
      lang="ja"
      className={sans.variable}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans font-normal text-[15px] leading-relaxed">
        {children}
      </body>
    </html>
  );
}
