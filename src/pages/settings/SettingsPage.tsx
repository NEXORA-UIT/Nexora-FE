import * as React from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { User, Shield, Link2, LogOut, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth.store";
import { authApi } from "@/apis/auth.api";
import { profileApi } from "@/apis/profile.api";
import { ROUTES } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { getUserFacingApiError } from "@/utils/api-error-message";
import {
  ProfileInformationCard,
  ChangePasswordCard,
  ConnectedAccountsCard,
} from "@/components/profile";
import type { SettingsTab } from "@/types";
import { PageHeader } from "@/components/ui/PageHeader";

const VALID_SETTINGS_TABS = new Set<SettingsTab>([
  "profile",
  "security",
  "connections",
]);

function parseSettingsTab(raw: string | null): SettingsTab {
  if (raw && VALID_SETTINGS_TABS.has(raw as SettingsTab)) {
    return raw as SettingsTab;
  }
  return "profile";
}

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const activeTab = parseSettingsTab(searchParams.get("tab"));
  const [isLoading, setIsLoading] = React.useState<boolean>(!user);
  const [isSigningOutAll, setIsSigningOutAll] = React.useState(false);
  const [isConfirmLogoutAllOpen, setIsConfirmLogoutAllOpen] = React.useState(false);
  const handledGitHubStateKeyRef = React.useRef<string | null>(null);

  const handleSelectTab = (tab: SettingsTab) => {
    if (tab === "profile") {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  };

  React.useEffect(() => {
    const state = location.state as
      | { githubConnected?: boolean; providerUsername?: string }
      | null;
    if (!state?.githubConnected) return;
    if (handledGitHubStateKeyRef.current === location.key) return;
    handledGitHubStateKeyRef.current = location.key;
    const handle = state.providerUsername ? ` (@${state.providerUsername})` : "";
    toast.success(`GitHub account${handle} connected.`);
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: null,
    });
  }, [location.key, location.pathname, location.search, location.state, navigate]);

  const handleLogoutAllDevices = async () => {
    setIsSigningOutAll(true);
    try {
      await authApi.logoutAll();
      clearAuth();
      toast.success("Signed out of all devices.");
      navigate(ROUTES.LOGIN, { replace: true });
    } catch (error) {
      toast.error(getUserFacingApiError(error, "Failed to sign out of all devices."));
    } finally {
      setIsSigningOutAll(false);
    }
  };

  React.useEffect(() => {
    let isMounted = true;
    const fetchLatestProfile = async () => {
      try {
        const profile = await profileApi.getProfile();
        if (isMounted) {
          setUser(profile);
        }
      } catch {
        // If offline or network issue, fallback to cached state in useAuthStore
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchLatestProfile();

    return () => {
      isMounted = false;
    };
  }, [setUser]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Account settings"
        description="Manage your profile details, security, and connected accounts."
      />

      {/* Navigation Tabs */}
      <div role="tablist" aria-label="Settings sections" className="flex overflow-x-auto border-b border-neutral-200">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "profile"}
          onClick={() => handleSelectTab("profile")}
          className={cn(
            "flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors select-none",
            activeTab === "profile"
              ? "border-primary-600 text-primary-600 font-semibold"
              : "border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700"
          )}
        >
          <User className="h-4 w-4" />
          <span>Profile</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "security"}
          onClick={() => handleSelectTab("security")}
          className={cn(
            "flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors select-none",
            activeTab === "security"
              ? "border-primary-600 text-primary-600 font-semibold"
              : "border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700"
          )}
        >
          <Shield className="h-4 w-4" />
          <span>Security</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "connections"}
          onClick={() => handleSelectTab("connections")}
          className={cn(
            "flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors select-none",
            activeTab === "connections"
              ? "border-primary-600 text-primary-600 font-semibold"
              : "border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700"
          )}
        >
          <Link2 className="h-4 w-4" />
          <span>Connected Accounts</span>
        </button>
      </div>

      {/* Main Tab Content */}
      {isLoading ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-8 shadow-xs animate-pulse space-y-6">
          <div className="h-5 w-40 bg-neutral-200 rounded" />
          <div className="flex items-center gap-4">
            <div className="h-20 w-20 rounded-2xl bg-neutral-200" />
            <div className="space-y-2">
              <div className="h-8 w-28 rounded-lg bg-neutral-200" />
              <div className="h-3 w-48 rounded bg-neutral-200" />
            </div>
          </div>
          <div className="space-y-4 max-w-lg pt-4">
            <div className="h-10 w-full rounded-md bg-neutral-200" />
            <div className="h-10 w-full rounded-md bg-neutral-200" />
          </div>
        </div>
      ) : activeTab === "profile" ? (
        <ProfileInformationCard
          user={user}
          onUpdateSuccess={(updatedUser) => {
            const latestUser = useAuthStore.getState().user;
            setUser({
              ...updatedUser,
              oauthAccounts: updatedUser.oauthAccounts ?? latestUser?.oauthAccounts,
            });
          }}
        />
      ) : activeTab === "connections" ? (
        <ConnectedAccountsCard
          user={user}
          onUserRefresh={(refreshedUser) => setUser(refreshedUser)}
        />
      ) : (
        <div className="space-y-6">
          <ChangePasswordCard />

          <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  Active sessions
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  Sign out from all browsers and devices where you are currently logged in.
                </p>
              </div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isSigningOutAll}
                onClick={() => setIsConfirmLogoutAllOpen(true)}
                className="gap-1.5"
              >
                {isSigningOutAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogOut className="h-3.5 w-3.5" />
                )}
                Sign out all devices
              </Button>
            </div>
          </div>

          <ConfirmDialog
            open={isConfirmLogoutAllOpen}
            onOpenChange={setIsConfirmLogoutAllOpen}
            title="Sign out of all devices?"
            description="You will be signed out of all active browsers and devices, including this one."
            confirmLabel="Sign out all"
            variant="destructive"
            isLoading={isSigningOutAll}
            onConfirm={handleLogoutAllDevices}
          />
        </div>
      )}
    </div>
  );
};
