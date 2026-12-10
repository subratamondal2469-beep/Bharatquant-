import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { TopHeader } from './components/TopHeader';
import { DesktopSidebar, MobileBottomNav, OfflineBanner } from './components/Navigation';
import {
  AlertCreatorModal,
  PaperOrderModal,
  ProfileModal,
  SettingsModal,
  ToastStack,
} from './components/Modals';
import { PulseWorkspace } from './workspaces/PulseWorkspace';
import { ScannerWorkspace } from './workspaces/ScannerWorkspace';
import { AnalyzeWorkspace } from './workspaces/AnalyzeWorkspace';
import { AiGuruWorkspace } from './workspaces/AiGuruWorkspace';
import { PortfolioWorkspace } from './workspaces/PortfolioWorkspace';

const AppShell: React.FC = () => {
  const { activeTab } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      <TopHeader />

      <div className="flex flex-1 min-h-0">
        <DesktopSidebar />

        <main className="flex-1 min-w-0 px-3.5 sm:px-6 py-4 sm:py-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8 max-w-[1440px] mx-auto w-full">
          {activeTab === 'pulse' && <PulseWorkspace />}
          {activeTab === 'scanner' && <ScannerWorkspace />}
          {activeTab === 'analyze' && <AnalyzeWorkspace />}
          {activeTab === 'guru' && <AiGuruWorkspace />}
          {activeTab === 'portfolio' && <PortfolioWorkspace />}
        </main>
      </div>

      <MobileBottomNav />
      <OfflineBanner />

      {/* Global Interactive Modals & Notifications */}
      <ProfileModal />
      <SettingsModal />
      <PaperOrderModal />
      <AlertCreatorModal />
      <ToastStack />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
