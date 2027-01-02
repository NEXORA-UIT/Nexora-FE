import React, { Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { AuthLayout } from "@/layouts/AuthLayout";
import { HelpLayout } from "@/layouts/HelpLayout";
import {
  ProtectedRoute,
  PublicOnlyRoute,
  SystemAdminRoute,
} from "@/components/auth";
import { RouteFallback } from "@/components/common/RouteFallback";
import { RouteErrorFallback } from "@/components/common/ErrorBoundary";
import { ROUTES } from "@/constants/routes";

const AppLayout = React.lazy(() =>
  import("@/layouts/AppLayout").then((m) => ({ default: m.AppLayout })),
);
const AdminLayout = React.lazy(() =>
  import("@/components/layout/AdminLayout").then((m) => ({
    default: m.AdminLayout,
  })),
);
const RealtimeProvider = React.lazy(() =>
  import("@/providers/RealtimeProvider").then((m) => ({
    default: m.RealtimeProvider,
  })),
);

const LandingPage = React.lazy(() =>
  import("@/pages/LandingPage").then((m) => ({ default: m.LandingPage })),
);
const HomePage = React.lazy(() =>
  import("@/pages/HomePage").then((m) => ({ default: m.HomePage })),
);
const LoginPage = React.lazy(() =>
  import("@/pages/auth/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = React.lazy(() =>
  import("@/pages/auth/RegisterPage").then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = React.lazy(() =>
  import("@/pages/auth/ForgotPasswordPage").then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = React.lazy(() =>
  import("@/pages/auth/ResetPasswordPage").then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const VerifyEmailPage = React.lazy(() =>
  import("@/pages/auth/VerifyEmailPage").then((m) => ({
    default: m.VerifyEmailPage,
  })),
);
const OAuthCallbackPage = React.lazy(() =>
  import("@/pages/auth/OAuthCallbackPage").then((m) => ({
    default: m.OAuthCallbackPage,
  })),
);
const SettingsPage = React.lazy(() =>
  import("@/pages/settings/SettingsPage").then((m) => ({
    default: m.SettingsPage,
  })),
);
const BoardsPage = React.lazy(() =>
  import("@/pages/boards/BoardsPage").then((m) => ({ default: m.BoardsPage })),
);
const BoardDetailPage = React.lazy(() =>
  import("@/pages/boards/BoardDetailPage").then((m) => ({
    default: m.BoardDetailPage,
  })),
);
const UnderDevelopmentPage = React.lazy(() =>
  import("@/pages/UnderDevelopmentPage").then((m) => ({
    default: m.UnderDevelopmentPage,
  })),
);
const KnowledgeBasePage = React.lazy(() =>
  import("@/pages/knowledge/KnowledgeBasePage").then((m) => ({
    default: m.KnowledgeBasePage,
  })),
);
const HelpPage = React.lazy(() =>
  import("@/pages/help/HelpPage").then((m) => ({ default: m.HelpPage })),
);
const NotFoundPage = React.lazy(() =>
  import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);
const WorkspaceInvitationPage = React.lazy(() =>
  import("@/pages/workspaces/WorkspaceInvitationPage").then((m) => ({
    default: m.WorkspaceInvitationPage,
  })),
);
const MyTasksPage = React.lazy(() =>
  import("@/pages/tasks/MyTasksPage").then((m) => ({ default: m.MyTasksPage })),
);
const WorkspaceCalendarPage = React.lazy(() =>
  import("@/pages/calendar/WorkspaceCalendarPage").then((m) => ({
    default: m.WorkspaceCalendarPage,
  })),
);
const QuickNotesPage = React.lazy(() =>
  import("@/pages/quick-notes/QuickNotesPage").then((m) => ({
    default: m.QuickNotesPage,
  })),
);
const AiAssistantPage = React.lazy(() =>
  import("@/pages/ai").then((m) => ({ default: m.AiAssistantPage })),
);
const SystemAdminPage = React.lazy(() =>
  import("@/pages/admin").then((m) => ({ default: m.SystemAdminPage })),
);

function withSuspense(node: React.ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{node}</Suspense>;
}

export const router = createBrowserRouter([
  // Public Marketing Landing Page
  {
    path: ROUTES.LANDING,
    element: withSuspense(<LandingPage />),
    errorElement: <RouteErrorFallback />,
  },

  // Authenticated App Workspace Layout
  {
    element: (
      <ProtectedRoute>
        {withSuspense(
          <RealtimeProvider>
            <AppLayout />
          </RealtimeProvider>
        )}
      </ProtectedRoute>
    ),
    errorElement: <RouteErrorFallback />,
    children: [
      {
        path: ROUTES.HOME,
        element: withSuspense(<HomePage />),
      },
      {
        path: ROUTES.BOARDS,
        element: withSuspense(<BoardsPage />),
      },
      {
        path: ROUTES.BOARD_DETAIL,
        element: withSuspense(<BoardDetailPage />),
      },
      {
        path: ROUTES.WORKSPACE_INVITATION,
        element: withSuspense(<WorkspaceInvitationPage />),
      },
      {
        path: ROUTES.MY_TASKS,
        element: withSuspense(<MyTasksPage />),
      },
      {
        path: ROUTES.CALENDAR,
        element: withSuspense(<WorkspaceCalendarPage />),
      },
      {
        path: ROUTES.QUICK_NOTES,
        element: withSuspense(<QuickNotesPage />),
      },
      {
        path: ROUTES.KNOWLEDGE_BASE,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_PAGES,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_PAGE_DETAIL,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_SPACES,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_SPACE_DETAIL,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_FILES,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_GRAPH,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.WIKI_TRASH,
        element: withSuspense(<KnowledgeBasePage />),
      },
      {
        path: ROUTES.AI_ASSISTANT,
        element: withSuspense(<AiAssistantPage />),
      },
      {
        path: "/ai-assistant",
        element: <Navigate to={ROUTES.AI_ASSISTANT} replace />,
      },
      {
        path: ROUTES.SETTINGS,
        element: withSuspense(<SettingsPage />),
      },
      {
        path: ROUTES.PROFILE,
        element: withSuspense(<SettingsPage />),
      },
    ],
  },

  // Public Help & Guides Route (accessible signed out or signed in)
  {
    path: ROUTES.HELP,
    element: <HelpLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      {
        index: true,
        element: withSuspense(<HelpPage />),
      },
    ],
  },

  // Dedicated System Admin Console Layout
  {
    path: ROUTES.SYSTEM_ADMIN,
    element: (
      <ProtectedRoute>
        <SystemAdminRoute>
          {withSuspense(
            <RealtimeProvider>
              <AdminLayout />
            </RealtimeProvider>
          )}
        </SystemAdminRoute>
      </ProtectedRoute>
    ),
    errorElement: <RouteErrorFallback />,
    children: [
      {
        index: true,
        element: withSuspense(<SystemAdminPage section="overview" />),
      },
      {
        path: "users",
        element: withSuspense(<SystemAdminPage section="users" />),
      },
      {
        path: "workspaces",
        element: withSuspense(<SystemAdminPage section="workspaces" />),
      },
      {
        path: "security",
        element: withSuspense(<SystemAdminPage section="security" />),
      },
      {
        path: "ai-usage",
        element: withSuspense(<SystemAdminPage section="ai-usage" />),
      },
      {
        path: "audit-logs",
        element: withSuspense(<SystemAdminPage section="audit-logs" />),
      },
    ],
  },

  // Authentication Flow Layout
  {
    element: <AuthLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      {
        path: ROUTES.LOGIN,
        element: (
          <PublicOnlyRoute>
            {withSuspense(<LoginPage />)}
          </PublicOnlyRoute>
        ),
      },
      {
        path: ROUTES.REGISTER,
        element: (
          <PublicOnlyRoute>
            {withSuspense(<RegisterPage />)}
          </PublicOnlyRoute>
        ),
      },
      {
        path: ROUTES.FORGOT_PASSWORD,
        element: (
          <PublicOnlyRoute>
            {withSuspense(<ForgotPasswordPage />)}
          </PublicOnlyRoute>
        ),
      },
      {
        path: ROUTES.RESET_PASSWORD,
        element: (
          <PublicOnlyRoute>
            {withSuspense(<ResetPasswordPage />)}
          </PublicOnlyRoute>
        ),
      },
      {
        path: ROUTES.VERIFY_EMAIL,
        element: withSuspense(<VerifyEmailPage />),
      },
      {
        path: ROUTES.OAUTH_CALLBACK,
        element: withSuspense(<OAuthCallbackPage />),
      },
      {
        path: ROUTES.UNDER_DEVELOPMENT,
        element: withSuspense(<UnderDevelopmentPage />),
      },
    ],
  },
  {
    path: "*",
    element: withSuspense(<NotFoundPage />),
    errorElement: <RouteErrorFallback />,
  },
]);
