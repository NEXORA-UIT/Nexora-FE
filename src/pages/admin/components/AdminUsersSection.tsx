import * as React from "react";
import { AlertTriangle, Loader2, Lock, Search, Unlock, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AdminUserItem, AdminUserStatus } from "@/types";
import { formatDate } from "./formatters";

export interface AdminUsersSectionProps {
  users: AdminUserItem[];
  total: number;
  page: number;
  pageLimit: number;
  currentUserId?: string;
  search: string;
  statusFilter: "ALL" | AdminUserStatus;
  isLoading: boolean;
  error: string | null;
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (value: "ALL" | AdminUserStatus) => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onRequestStatusChange: (user: AdminUserItem, nextStatus: AdminUserStatus) => void;
}

export const AdminUsersSection: React.FC<AdminUsersSectionProps> = ({
  users,
  total,
  page,
  pageLimit,
  currentUserId,
  search,
  statusFilter,
  isLoading,
  error,
  onSearchChange,
  onStatusFilterChange,
  onPageChange,
  onRetry,
  onRequestStatusChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageLimit));

  return (
    <section
      aria-labelledby="users-management-heading"
      className="rounded-xl border border-neutral-200/80 bg-white dark:border-neutral-800/80 dark:bg-neutral-950"
    >
      <div className="flex flex-col gap-3 border-b border-neutral-200/80 px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <Users className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <h2
              id="users-management-heading"
              className="text-[15px] font-medium tracking-tight text-neutral-900 dark:text-neutral-50"
            >
              Users Management
            </h2>
            <p className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
              {total} registered {total === 1 ? "account" : "accounts"}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400 dark:text-neutral-500" />
            <input
              type="search"
              aria-label="Search users"
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-8 w-full rounded-md border border-neutral-300 bg-white pl-8 pr-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500"
            />
          </div>

          <select
            aria-label="Filter users by status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as "ALL" | AdminUserStatus)}
            className="h-8 w-full max-w-full rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-neutral-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 sm:w-auto dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="LOCKED">Locked</option>
          </select>
        </div>
      </div>

      {error ? (
        <div className="p-5">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          </div>
        </div>
      ) : isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-neutral-500 dark:text-neutral-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading users...
        </div>
      ) : users.length === 0 ? (
        <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
          No users match your current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200/80 bg-neutral-50/60 text-xs font-medium text-neutral-500 dark:border-neutral-800/80 dark:bg-neutral-900/50 dark:text-neutral-400">
                <th className="px-6 py-2.5">User</th>
                <th className="px-6 py-2.5">Role</th>
                <th className="px-6 py-2.5">Status</th>
                <th className="px-6 py-2.5">Created</th>
                <th className="px-6 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {users.map((item) => {
                const isSelf = item.id === currentUserId;
                const isLocked = item.status === "LOCKED";
                return (
                  <tr key={item.id} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-900/50">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-neutral-900 dark:text-neutral-100">
                        {item.fullName}
                        {isSelf && (
                          <span className="ml-1.5 text-xs font-normal text-neutral-400 dark:text-neutral-500">
                            (You)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">{item.email}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge
                        variant={item.systemRole === "SYSTEM_ADMIN" ? "primary" : "secondary"}
                        size="sm"
                      >
                        {item.systemRole}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={isLocked ? "error" : "success"} size="sm">
                        {item.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {formatDate(item.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant={isLocked ? "outline" : "destructive"}
                        disabled={isSelf && !isLocked}
                        title={
                          isSelf && !isLocked
                            ? "You cannot lock your own account"
                            : undefined
                        }
                        onClick={() =>
                          onRequestStatusChange(item, isLocked ? "ACTIVE" : "LOCKED")
                        }
                      >
                        {isLocked ? (
                          <>
                            <Unlock className="mr-1.5 h-3.5 w-3.5" />
                            Unlock
                          </>
                        ) : (
                          <>
                            <Lock className="mr-1.5 h-3.5 w-3.5" />
                            Lock
                          </>
                        )}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > pageLimit && (
        <div className="flex items-center justify-between border-t border-neutral-200 px-5 py-3 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => onPageChange(Math.max(1, page - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  );
};
