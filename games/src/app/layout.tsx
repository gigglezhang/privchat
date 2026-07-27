import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "小游戏",
  description: "和好友一起玩的小游戏",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
