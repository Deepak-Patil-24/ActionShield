/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Link, RouterProvider, useRouter } from './components/Router.tsx';
import { ErrorBanner, LoadingSkeleton } from './components/UiPrimitives.tsx';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import { ThemeProvider } from './hooks/useTheme.tsx';
import { AppShell } from './layouts/AppShell.tsx';

// ActionShield Pages
import { OverviewPage } from './pages/OverviewPage.tsx';
import { AgentsPage } from './pages/AgentsPage.tsx';
import { AgentDetailPage } from './pages/AgentDetailPage.tsx';
import { DocumentsPage } from './pages/DocumentsPage.tsx';
import { DocumentDetailPage } from './pages/DocumentDetailPage.tsx';
import { AttackLineagePage } from './pages/AttackLineagePage.tsx';
import { MemoryIntelligencePage } from './pages/MemoryIntelligencePage.tsx';
import { IncidentsPage } from './pages/IncidentsPage.tsx';
import { IncidentDetailPage } from './pages/IncidentDetailPage.tsx';
import { SecurityPoliciesPage } from './pages/SecurityPoliciesPage.tsx';
import { ApprovalQueuePage } from './pages/ApprovalQueuePage.tsx';
import { AuditLogsPage } from './pages/AuditLogsPage.tsx';
import { UserManagementPage } from './pages/UserManagementPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './pages/AuthPages.tsx';

function AppRoutes() {
  const { path, navigate } = useRouter();
  const { user, loading } = useAuth();
  const [pulseKey, setPulseKey] = useState(0);

  // Synchronize URL in effects rather than during render
  useEffect(() => {
    if (!loading) {
      if (user && (path === '' || path === '/' || path === '/login' || path === '/register')) {
        navigate('/app/dashboard', true);
      } else if (!user && path.startsWith('/app/')) {
        navigate('/login', true);
      }
    }
  }, [loading, user, path, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 p-8 text-slate-100 flex items-center justify-center">
        <div className="mx-auto max-w-md space-y-4 text-center">
          <p className="text-xs font-mono font-medium text-slate-400">Loading ActionShield SOC workspace…</p>
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }

  // If not logged in, render public auth routes without calling navigate during render
  if (!user) {
    if (path === '/register') {
      return <RegisterPage />;
    }
    if (path === '/forgot-password') {
      return <ForgotPasswordPage />;
    }
    if (path === '/reset-password') {
      return <ResetPasswordPage />;
    }
    if (path === '/verify-email') {
      return <VerifyEmailPage />;
    }
    // Default unauthenticated view is LoginPage (with 1-click Security Administrator access)
    return <LoginPage />;
  }

  // Authenticated user: route to appropriate page
  let page: React.ReactNode = null;
  const agentMatch = path.match(/^\/app\/agents\/([^/]+)$/);
  const documentMatch = path.match(/^\/app\/documents\/([^/]+)$/);
  const incidentMatch = path.match(/^\/app\/incidents\/([^/]+)$/);

  if (
    path === '' ||
    path === '/' ||
    path === '/login' ||
    path === '/register' ||
    path === '/app' ||
    path === '/app/dashboard' ||
    path === '/app/overview'
  ) {
    page = <OverviewPage key={pulseKey} />;
  } else if (agentMatch) {
    page = <AgentDetailPage agentId={agentMatch[1]} />;
  } else if (path === '/app/agents') {
    page = <AgentsPage />;
  } else if (documentMatch) {
    page = <DocumentDetailPage documentId={documentMatch[1]} />;
  } else if (path === '/app/documents') {
    page = <DocumentsPage />;
  } else if (path === '/app/lineage') {
    page = <AttackLineagePage />;
  } else if (path === '/app/memory') {
    page = <MemoryIntelligencePage />;
  } else if (incidentMatch) {
    page = <IncidentDetailPage incidentId={incidentMatch[1]} />;
  } else if (path === '/app/incidents') {
    page = <IncidentsPage />;
  } else if (path === '/app/policies') {
    page = <SecurityPoliciesPage />;
  } else if (path === '/app/approvals') {
    page = <ApprovalQueuePage />;
  } else if (path === '/app/audit') {
    page = <AuditLogsPage />;
  } else if (path === '/app/users') {
    page = <UserManagementPage />;
  } else if (path === '/app/settings') {
    page = <SettingsPage />;
  } else {
    page = (
      <div className="m-8 rounded-xl border border-slate-800 bg-slate-900/60 p-12 text-center text-slate-100">
        <h1 className="text-xl font-bold font-mono">404 — SOC View Not Found</h1>
        <p className="mt-2 text-xs text-slate-400 font-mono">
          No active security view exists at path: {path}
        </p>
        <Link
          to="/app/dashboard"
          className="mt-5 inline-block rounded-lg bg-sky-600 hover:bg-sky-500 px-5 py-2 text-xs font-semibold text-white transition-colors"
        >
          Return to SOC Overview
        </Link>
      </div>
    );
  }

  return <AppShell onRealtimePulse={() => setPulseKey((k) => k + 1)}>{page}</AppShell>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider>
          <AppRoutes />
        </RouterProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
