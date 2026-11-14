import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Celebria | إدارة صالات الأفراح",
  description: "منصة متكاملة لإدارة صالات الأفراح والحجوزات والدعوات.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://celebria.app"),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className={cairo.variable}>{children}</body>
    </html>
  );
}
