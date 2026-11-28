import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  Building2,
  ClipboardCheck,
  FilePlus2,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/vendors', label: 'All Vendors', icon: Building2 },
  { to: '/onboarding', label: 'New Onboarding', icon: FilePlus2 },
  { to: '/reviews', label: 'Verification Center', icon: ClipboardCheck },
  { to: '/executions', label: 'Workflow Executions', icon: Activity },
  { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Procurement Overview',
  '/vendors': 'Vendor Registry',
  '/onboarding': 'New Vendor Onboarding',
  '/reviews': 'Human Verification Center',
  '/executions': 'Workflow Executions & Demo Scenarios',
  '/audit-logs': 'Compliance Audit Logs',
  '/settings': 'Validation Rules & Settings',
};

export function Layout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const location = useLocation();
  const { health, vendors, storageError, apiError } = useApp();

  const pendingCount = vendors.filter((v) => v.currentStatus === 'PENDING').length;

  const pageTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.includes('/report')
      ? 'Verification Report'
      : location.pathname.startsWith('/vendors/')
        ? 'Vendor Verification Dossier'
        : location.pathname.startsWith('/executions/')
          ? 'Live Workflow Execution'
          : 'VendorFlow AI');

  const isRealAi = health?.aiConfigured;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-white border-r border-slate-200 flex flex-col transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[76px]' : 'w-[256px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
          <Link
            to="/"
            className="flex items-center gap-2.5 min-w-0 text-slate-900 hover:opacity-90"
            onClick={() => setMobileOpen(false)}
          >
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </div>
            {!collapsed && (
              <span className="font-semibold text-base tracking-tight truncate whitespace-nowrap">
                VendorFlow AI
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium'
                  }`
                }
                title={collapsed ? item.label : undefined}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.to === '/reviews' && pendingCount > 0 && (
                  <span className="font-mono tabular-nums text-xs text-amber-700 font-semibold">
                    {pendingCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Reviewer Profile */}
        <div className="p-3 border-t border-slate-200">
          <div className="flex items-center gap-3 px-2 py-1.5">
            {!avatarError ? (
              <img
                src="/src/assets/images/avatar_procurement_reviewer_1795872499999.jpg"
                alt="Claire Vance"
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                CV
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">Claire Vance</p>
                <p className="text-xs text-slate-500 truncate">Compliance Reviewer</p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base lg:text-lg font-semibold text-slate-900 truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/onboarding"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Onboarding</span>
            </Link>
          </div>
        </header>

        {(storageError || apiError) && (
          <div className="mx-4 lg:mx-8 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {storageError || apiError}
          </div>
        )}

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
