import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Briefcase,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Download,
  Radar,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { WorkspaceTab } from '../types';

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; shortLabel: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'pulse', label: 'Market Pulse', shortLabel: 'Pulse', icon: Activity },
  { id: 'scanner', label: 'AI Scanner', shortLabel: 'Scanner', icon: Radar },
  { id: 'analyze', label: 'Deep Analyze', shortLabel: 'Analyze', icon: CandlestickChart },
  { id: 'guru', label: 'AI Guru', shortLabel: 'AI Guru', icon: Bot },
  { id: 'portfolio', label: 'Paper Portfolio', shortLabel: 'Portfolio', icon: Briefcase },
];

export const DesktopSidebar: React.FC = () => {
  const { activeTab, setActiveTab, positions, watchlist, setShowSettingsModal } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const handleTabSelect = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <aside
      aria-label="Primary navigation"
      className={`hidden md:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0D1322] transition-all duration-200 ${
        collapsed ? 'w-[68px]' : 'w-[228px]'
      }`}
    >
      <div className="flex-1 py-4 px-2.5 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTabSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className={`w-4.5 h-4.5 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && item.id === 'portfolio' && positions.length > 0 && (
                <span className="ml-auto font-mono-num text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {positions.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom Summary & Install CTA */}
      <div className="p-2.5 border-t border-slate-200 dark:border-slate-800/90 space-y-2">
        {!collapsed && (
          <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#111827] text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Watchlist</span>
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">{watchlist.length} NSE</span>
          </div>
        )}

        {!isInstalled && (isInstallable || isIOS) && (
          <button
            type="button"
            onClick={() => (isInstallable ? install() : setShowSettingsModal(true))}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>Install PWA</span>}
          </button>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
};

export const MobileBottomNav: React.FC = () => {
  const { activeTab, setActiveTab, positions } = useApp();

  const handleTabSelect = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
    >
      <div className="grid grid-cols-5 h-14">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const showBadge = item.id === 'portfolio' && positions.length > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTabSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 transition-colors ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-5 h-5" />
                {showBadge && (
                  <span className="absolute -top-1 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-emerald-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
                    {positions.length}
                  </span>
                )}
              </span>
              <span className="text-[10px] leading-none whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isOnline) {
      setDismissed(false);
    }
  }, [isOnline]);

  if (isOnline || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-4 left-3 right-3 sm:right-auto z-50 flex items-center justify-between gap-2.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-lg"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">Offline Mode — Local quant engine &amp; cached data active.</span>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offline notice"
        className="p-0.5 rounded hover:bg-amber-700/70 text-white/90 hover:text-white shrink-0 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
