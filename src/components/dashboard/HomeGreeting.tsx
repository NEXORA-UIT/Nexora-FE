import * as React from "react";
import { ArrowRight, Layers3 } from "lucide-react";
import { Link } from "react-router-dom";
import { ROUTES } from "@/constants/routes";
import { useAuthStore } from "@/stores/auth.store";
import type { Workspace } from "@/types";

interface HomeGreetingProps {
  workspace: Workspace;
  boardCount: number;
  openTaskCount: number;
  isTaskLoading: boolean;
  taskError: string | null;
}

export const HomeGreeting: React.FC<HomeGreetingProps> = ({ workspace, boardCount, openTaskCount, isTaskLoading, taskError }) => {
  const user = useAuthStore((state) => state.user);
  const displayName = user?.fullName || user?.email?.split("@")[0] || "there";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric" }).format(new Date());

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white px-6 py-5 shadow-xs sm:px-8 sm:py-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-neutral-500">{today}</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">{greeting}, {displayName}</h1>
          <p className="mt-1.5 text-sm text-neutral-600">Here’s what needs your attention today.</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-neutral-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800"><Layers3 aria-hidden="true" className="h-3.5 w-3.5 text-primary-600" />{workspace.name}</span>
            <span aria-hidden="true" className="text-neutral-300">·</span><span>{boardCount} {boardCount === 1 ? "active board" : "active boards"}</span>
            <span aria-hidden="true" className="text-neutral-300">·</span>
            <span>{isTaskLoading ? "Assigned task count loading…" : taskError ? "Assigned task count unavailable" : `${openTaskCount} open assigned ${openTaskCount === 1 ? "task" : "tasks"}`}</span>
          </div>
        </div>
        <Link to={ROUTES.MY_TASKS} className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2">
          Review my tasks <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
};
