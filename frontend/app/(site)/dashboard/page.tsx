import type { Metadata } from "next";
import { AgentWorkspace } from "@/components/agent/workspace";

export const metadata: Metadata = {
  title: "Chat",
};

export default function DashboardPage() {
  return <AgentWorkspace />;
}
