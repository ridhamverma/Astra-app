import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { AuthProvider } from "@/components/auth-provider";
import "@xyflow/react/dist/style.css";
import "./globals.css";
import "@/styles/astra-tokens.css";

const geist = localFont({
  src: "../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--geist",
  display: "swap",
});

const fraunces = localFont({
  src: "../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  weight: "100 900",
  variable: "--fraunces",
  adjustFontFallback: "Times New Roman",
  preload: true,
  display: "swap",
});

const geistMono = localFont({
  src: "../node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--geist-mono",
  adjustFontFallback: false,
  display: "swap",
});

export const metadata: Metadata = {
  title: "Astra",
  icons: { icon: "/astra-logo.svg" },
  description: "Model. Simulate. Improve.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en" className={`${geist.variable} ${fraunces.variable} ${geistMono.variable}`}><body><AuthProvider>{children}</AuthProvider></body></html>;
}
