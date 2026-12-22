import React from 'react';
import {
  Home,
  MessageSquare,
  AudioLines,
  History,
  Code2,
  LayoutGrid,
  Globe,
  FileText,
  Brain,
  FolderKanban,
  CheckSquare,
  Settings,
  X,
  Menu,
  Loader2,
  Download,
} from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { downloadAuthorizedZip } from './lib/api';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { HomeView } from './components/HomeView';
import { ChatView } from './components/ChatView';
import { LiveVoiceView } from './components/LiveVoiceView';
import { HistoryView } from './components/HistoryView';
import { CodingAgentView } from './components/CodingAgentView';
import {
  AppsActionsView,
  WebSearchView,
  FilesView,
  MemoryView,
  ProjectsView,
  TasksView,
} from './components/WorkspaceViews';
import { SettingsView } from './components/SettingsView';
import { OrbAvatar } from './components/OrbAvatar';
import type { AppRoute } from './types/app';

const SIDEBAR_ITEMS: Array<{
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: 'home', label: 'Home', icon: Home },
  { route: 'chat', label: 'Chat', icon: MessageSquare },
  { route: 'live', label: 'Live Voice', icon: AudioLines },
  { route: 'history', label: 'History', icon: History },
  { route: 'code', label: 'Coding Agent', icon: Code2 },
  { route: 'apps', label: 'Apps & Actions', icon: LayoutGrid },
  { route: 'search', label: 'Web Search', icon: Globe },
  { route: 'files', label: 'Files', icon: FileText },
  { route: 'memory', label: 'Memory', icon: Brain },
  { route: 'projects', label: 'Projects', icon: FolderKanban },
  { route: 'tasks', label: 'Tasks', icon: CheckSquare },
  { route: 'settings', label: 'Settings', icon: Settings },
];

const CUSTOM_HEADER_ROUTES: AppRoute[] = ['home', 'chat', 'history', 'settings'];

function AppShell() {
  const {
    user,
    authReady,
    profile,
    profileLoading,
    assistantName,
    assistantState,
    route,
    setRoute,
    mobileMenuOpen,
    setMobileMenuOpen,
    setSettingsSubpage,
    setAutoStartLive,
    notify,
    toasts,
    dismissToast,
  } = useApp();
  const [downloadingZip, setDownloadingZip] = React.useState(false);

  const handleDownloadProjectZip = async () => {
    setDownloadingZip(true);
    try {
      await downloadAuthorizedZip('/api/project/export', 'Golu-AI-Full-Project.zip');
      notify('Downloaded Golu-AI-Full-Project.zip', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download project zip.', 'error');
    } finally {
      setDownloadingZip(false);
    }
  };

  if (!authReady || (user && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-[#080614] text-slate-100 flex flex-col items-center justify-center gap-4">
        <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
        <p className="text-sm text-slate-400">Loading Golu AI…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const orbStyle = profile?.orbStyle || 'lava';

  const navigate = (next: AppRoute, triggerMic = false) => {
    if (next === 'settings') setSettingsSubpage(null);
    if (next === 'live' && triggerMic) setAutoStartLive(true);
    setRoute(next);
    setMobileMenuOpen(false);
  };

  const renderView = () => {
    switch (route) {
      case 'home':
        return <HomeView />;
      case 'chat':
        return <ChatView />;
      case 'live':
        return <LiveVoiceView />;
      case 'history':
        return <HistoryView />;
      case 'code':
        return <CodingAgentView />;
      case 'apps':
        return <AppsActionsView />;
      case 'search':
        return <WebSearchView />;
      case 'files':
        return <FilesView />;
      case 'memory':
        return <MemoryView />;
      case 'projects':
        return <ProjectsView />;
      case 'tasks':
        return <TasksView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  const isCustomMobileHeader = CUSTOM_HEADER_ROUTES.includes(route);
  const isChatRoute = route === 'chat';

  const dockButtonClass = (active: boolean) =>
    `min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors relative ${
      active ? 'text-[#f5a623]' : 'text-slate-400 hover:text-slate-200'
    }`;

  return (
    <div className="min-h-screen bg-[#080614] text-slate-100 flex transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-60 shrink-0 border-r border-violet-400/15 bg-[#0b081b] sticky top-0 h-screen">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="px-4 py-4 flex items-center gap-3 border-b border-violet-400/15 text-left"
        >
          <OrbAvatar
            avatarId={profile?.avatarId}
            orbStyle={orbStyle}
            assistantName={assistantName}
            state={assistantState}
            size="sm"
          />
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight text-white truncate">
              {assistantName} <span className="text-violet-400">AI</span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {assistantState === 'idle' ? 'Here to help' : assistantState}
            </div>
          </div>
        </button>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {SIDEBAR_ITEMS.map(({ route: r, label, icon: Icon }) => {
            const active = route === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => navigate(r)}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-violet-500/20 text-[#f5b942] border border-violet-400/25'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-violet-400/15 space-y-2">
          <button
            type="button"
            disabled={downloadingZip}
            onClick={handleDownloadProjectZip}
            className="w-full min-h-[38px] px-3 rounded-xl border border-violet-400/25 bg-violet-500/10 hover:bg-violet-500/20 text-violet-200 text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {downloadingZip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Download Project (.zip)
          </button>
          <div className="text-[11px] text-slate-500 truncate px-1">
            {user.displayName || user.email || 'Signed in'}
          </div>
        </div>
      </aside>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[82vw] bg-[#0b081b] h-full flex flex-col border-r border-violet-400/20">
            <div className="px-4 py-4 flex items-center justify-between border-b border-violet-400/15">
              <div className="flex items-center gap-2.5 min-w-0">
                <OrbAvatar
                  avatarId={profile?.avatarId}
                  orbStyle={orbStyle}
                  assistantName={assistantName}
                  size="sm"
                />
                <span className="font-display font-bold text-white truncate">
                  {assistantName} <span className="text-violet-400">AI</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {SIDEBAR_ITEMS.map(({ route: r, label, icon: Icon }) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => navigate(r, r === 'live')}
                  className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium ${
                    route === r
                      ? 'bg-violet-500/20 text-[#f5b942] border border-violet-400/25'
                      : 'text-slate-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                </button>
              ))}
            </nav>
            <div className="p-3 border-t border-violet-400/15">
              <button
                type="button"
                disabled={downloadingZip}
                onClick={handleDownloadProjectZip}
                className="w-full min-h-[42px] px-3 rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-100 text-xs font-medium flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {downloadingZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Download Project (.zip)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Header only for secondary routes without custom headers */}
        {!isCustomMobileHeader && (
          <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between border-b border-violet-400/15 bg-[#0b081b]/90 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="w-10 h-10 rounded-xl border border-violet-400/25 bg-[#130f28] flex items-center justify-center text-slate-200"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-display text-base font-bold text-white truncate">
              {assistantName} <span className="text-violet-400">AI</span>
            </span>
            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label="Open Settings"
              className="w-10 h-10 rounded-xl border border-violet-400/25 bg-[#130f28] flex items-center justify-center text-slate-200"
            >
              <Settings className="w-4 h-4" />
            </button>
          </header>
        )}

        <main
          className={`flex-1 w-full ${
            isChatRoute
              ? 'max-w-6xl mx-auto px-0 md:px-6 lg:px-8 pt-0 md:pt-5 pb-0 md:pb-6'
              : 'max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 md:pb-8'
          }`}
        >
          {renderView()}
        </main>
      </div>

      {/* Floating Capsule Bottom Navigation Bar (Home | Chat | [Voice Orb] | History | Settings) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] pointer-events-none">
        <nav
          aria-label="Primary navigation"
          className="relative max-w-[440px] mx-auto h-[66px] rounded-full border border-violet-400/25 bg-[#17132f]/95 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.65)] pointer-events-auto grid grid-cols-5 items-center px-2"
        >
          {/* Home */}
          <button type="button" onClick={() => navigate('home')} className={dockButtonClass(route === 'home')}>
            <Home className="w-5 h-5" />
            <span>Home</span>
            {route === 'home' && <span className="absolute bottom-1 w-4 h-[3px] rounded-full bg-[#f5a623]" />}
          </button>

          {/* Chat */}
          <button type="button" onClick={() => navigate('chat')} className={dockButtonClass(route === 'chat')}>
            <MessageSquare className="w-5 h-5" />
            <span>Chat</span>
            {route === 'chat' && <span className="absolute bottom-1 w-4 h-[3px] rounded-full bg-[#f5a623]" />}
          </button>

          {/* Elevated Center Voice Orb Button */}
          <div className="flex items-center justify-center relative">
            <button
              type="button"
              onClick={() => navigate('live', true)}
              aria-label={`Talk live with ${assistantName}`}
              className={`-mt-9 rounded-full transition-transform duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                route === 'live' ? 'scale-105' : ''
              }`}
            >
              <div className="w-[64px] h-[64px] rounded-full flex items-center justify-center">
                <OrbAvatar
                  avatarId={profile?.avatarId}
                  orbStyle={orbStyle}
                  assistantName={assistantName}
                  state={route === 'live' ? 'listening' : assistantState}
                  size="md"
                  className="scale-[1.16]"
                />
              </div>
            </button>
          </div>

          {/* History */}
          <button
            type="button"
            onClick={() => navigate('history')}
            className={dockButtonClass(route === 'history')}
          >
            <History className="w-5 h-5" />
            <span>History</span>
            {route === 'history' && <span className="absolute bottom-1 w-4 h-[3px] rounded-full bg-[#f5a623]" />}
          </button>

          {/* Settings */}
          <button
            type="button"
            onClick={() => navigate('settings')}
            className={dockButtonClass(route === 'settings')}
          >
            <Settings className="w-5 h-5" />
            <span>Settings</span>
            {route === 'settings' && <span className="absolute bottom-1 w-4 h-[3px] rounded-full bg-[#f5a623]" />}
          </button>
        </nav>
      </div>

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-24 md:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-2xl border px-4 py-3 text-xs shadow-xl backdrop-blur-md flex items-center justify-between gap-3 ${
                t.tone === 'error'
                  ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                  : t.tone === 'success'
                    ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                    : 'border-violet-400/25 bg-[#15112c]/95 text-slate-100'
              }`}
            >
              <span className="leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
