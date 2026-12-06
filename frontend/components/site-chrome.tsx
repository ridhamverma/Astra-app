"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SiteHeader } from "./site-header";
export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (["/", "/dashboard", "/simulator", "/projects", "/settings"].includes(pathname)) return <>{children}</>;
  return <><SiteHeader /><main className="min-h-[calc(100vh-73px)]">{children}</main></>;
}
