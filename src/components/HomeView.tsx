import React, { useState } from 'react';
import {
  Menu,
  Settings,
  Mic,
  Sparkles,
  Send,
  MessageSquare,
  Image,
  FileText,
  Code2,
  Globe,
  LayoutGrid,
  FolderKanban,
  Brain,
  CheckSquare,
  Heart,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { HOME_CHARACTER_BG_URL, type AppRoute } from '../types/app';
import { OrbAvatar } from './OrbAvatar';

const SECONDARY_TOOLS: Array<{
  route: AppRoute;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: 'code', label: 'Coding Agent', desc: 'Edit & run JS safely', icon: Code2 },
  { route: 'search', label: 'Web Search', desc: 'Live cited answers', icon: Globe },
  { route: 'apps', label: 'Phone Control', desc: 'Android bridge & APK', icon: LayoutGrid },
  { route: 'projects', label: 'Projects', desc: 'Organize workspace', icon: FolderKanban },
  { route: 'memory', label: 'Memory', desc: 'Saved preferences', icon: Brain },
  { route: 'tasks', label: 'Tasks', desc: 'Reminders & goals', icon: CheckSquare },
];

export function HomeView() {
  const {
    profile,
    assistantName,
    assistantState,
    setRoute,
    setMobileMenuOpen,
    setPendingChatPrompt,
    setAutoStartLive,
    createConversation,
    setActiveConversationId,
    conversations,
  } = useApp();

  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);

  if (!profile) return null;

  const orbStyle = profile.orbStyle || 'lava';
  const showArtwork = (profile.homeCharacter || 'artwork') === 'artwork';

  const handleSubmitPrompt = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const id = await createConversation(text.slice(0, 48));
      setActiveConversationId(id);
      setPendingChatPrompt(text);
      setPrompt('');
      setRoute('chat');
    } finally {
      setSending(false);
    }
  };

  const handleQuickChat = async () => {
    if (conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
    } else {
      const id = await createConversation(`Chat with ${assistantName}`);
      setActiveConversationId(id);
    }
    setRoute('chat');
  };

  const handleQuickWrite = async () => {
    const id = await createConversation('Writing & notes');
    setActiveConversationId(id);
    setRoute('chat');
  };

  return (
    <div className="space-y-5 pb-8 max-w-2xl mx-auto">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open menu"
          className="md:invisible w-10 h-10 rounded-xl border border-violet-400/25 bg-[#130f28]/90 text-slate-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="text-center min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wider uppercase leading-none text-white">
            <span>{assistantName}</span>{' '}
            <span className="text-violet-400">AI</span>
          </h1>
          <p className="text-[10px] tracking-[0.28em] text-slate-400 uppercase mt-1">
            Your AI Assistant
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRoute('settings')}
          aria-label="Open Settings"
          className="w-10 h-10 rounded-xl border border-violet-400/25 bg-[#130f28]/90 text-slate-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
        >
          <Settings className="w-4 h-4" />
        </button>
      </header>

      {/* Hero Stage using the uploaded Golu AI image cleanly cropped as background */}
      <section className="relative rounded-[32px] overflow-hidden bg-[#080614] border border-violet-400/20 pb-6 flex flex-col items-center">
        {showArtwork ? (
          <div className="relative w-full aspect-[1.42/1] max-h-[420px] overflow-hidden bg-[#080614]">
            <img
              src={HOME_CHARACTER_BG_URL}
              alt={`${assistantName} AI`}
              className="w-full h-auto max-w-none -translate-y-[10.5%] select-none pointer-events-none block"
            />
            {/* Top soft blend */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#080614]/85 via-[#080614]/35 to-transparent pointer-events-none"
            />
            {/* Side vignette to soften edges & hide right-edge screenshot widget */}
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#080614]/70 to-transparent pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#080614] via-[#080614]/60 to-transparent pointer-events-none"
            />
            {/* Soft radial patch over bottom-right floating bubble area */}
            <div
              aria-hidden="true"
              className="absolute bottom-0 right-0 w-24 h-28 bg-[radial-gradient(circle_at_100%_100%,#080614_48%,rgba(8,6,20,0.88)_68%,transparent_100%)] pointer-events-none"
            />
            {/* Seamless bottom glow fade into Tap to Talk stage */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#080614] via-[#080614]/65 to-transparent pointer-events-none"
            />
          </div>
        ) : (
          <div className="relative w-full pt-6 pb-8 px-4 sm:px-6 flex flex-col items-center">
            <div
              aria-hidden="true"
              className="absolute top-12 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-violet-600/30 blur-3xl pointer-events-none"
            />
            <div className="relative z-10 w-full flex items-start justify-between px-1 sm:px-3 pointer-events-none">
              <div className="font-script text-xl sm:text-2xl text-white/90 leading-tight -rotate-6 max-w-[115px] drop-shadow-[0_2px_10px_rgba(168,85,247,0.45)]">
                <div>Hi,</div>
                <div>I&apos;m {assistantName}</div>
                <Heart className="w-3.5 h-3.5 text-pink-300 mt-1" />
              </div>
              <div className="font-script text-lg sm:text-xl text-violet-100/90 leading-tight rotate-6 text-right max-w-[115px] drop-shadow-[0_2px_10px_rgba(168,85,247,0.45)]">
                <div>Always</div>
                <div>Here</div>
                <div>For You</div>
                <Heart className="w-3.5 h-3.5 text-pink-300 mt-1 ml-auto" />
              </div>
            </div>
            <div className="relative z-10 -mt-12">
              <OrbAvatar
                avatarId={profile.avatarId}
                orbStyle={orbStyle}
                assistantName={assistantName}
                state={assistantState}
                size="xl"
              />
            </div>
          </div>
        )}

        {/* Neon horizon wave behind Tap to Talk */}
        <div
          aria-hidden="true"
          className={`relative z-10 w-[92%] h-px bg-gradient-to-r from-transparent via-violet-400/75 to-transparent shadow-[0_0_18px_rgba(167,139,250,0.9)] pointer-events-none ${
            showArtwork ? '-mt-4 -mb-14' : '-mt-2 -mb-14'
          }`}
        />

        {/* Large Centered Circular "Tap to Talk" Mic Button */}
        <button
          type="button"
          onClick={() => {
            setAutoStartLive(true);
            setRoute('live');
          }}
          aria-label={`Tap to talk live with ${assistantName}`}
          className="relative z-20 group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-full"
        >
          <div
            aria-hidden="true"
            className="absolute -inset-3 rounded-full bg-gradient-to-tr from-violet-600/45 via-fuchsia-500/35 to-pink-500/40 blur-xl opacity-80 group-hover:opacity-100 transition-opacity"
          />
          <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full p-[3px] bg-gradient-to-b from-violet-400 via-indigo-400/80 to-pink-400 shadow-[0_0_32px_rgba(139,92,246,0.5)] group-active:scale-95 transition-transform">
            <div className="w-full h-full rounded-full bg-[#120d26] border-2 border-violet-950 flex items-center justify-center">
              <div className="w-[82%] h-[82%] rounded-full border border-violet-300/20 bg-gradient-to-b from-[#1f1740] to-[#0f0b20] flex items-center justify-center">
                <Mic className="w-9 h-9 text-slate-200 group-hover:text-white transition-colors" />
              </div>
            </div>
          </div>
        </button>

        <div className="relative z-20 mt-3.5 text-center">
          <div className="font-display text-xl sm:text-2xl font-medium text-white tracking-tight">
            Tap to Talk
          </div>
          {/* Dotted pink/violet waveform divider */}
          <div
            aria-hidden="true"
            className="mt-2.5 flex items-center justify-center gap-1.5"
          >
            {[4, 4, 8, 4, 4, 4, 4, 12, 4, 4, 4, 4, 8, 4, 4].map((h, i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-gradient-to-b from-violet-400 to-pink-400/80"
                style={{ height: `${h}px` }}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Pill Prompt Composer ("Ask me anything...") */}
      <form
        onSubmit={handleSubmitPrompt}
        className="flex items-center gap-2.5 rounded-2xl border border-violet-400/25 bg-[#120e26]/95 p-2 shadow-[0_8px_28px_rgba(0,0,0,0.45)] focus-within:border-violet-400/60 transition-colors"
      >
        <button
          type="button"
          onClick={handleQuickChat}
          aria-label="Start a new chat"
          className="w-11 h-11 rounded-full bg-violet-600/20 border border-violet-400/25 text-violet-300 flex items-center justify-center shrink-0 hover:bg-violet-600/30 transition-colors"
        >
          <Sparkles className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask me anything..."
          className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-white placeholder:text-slate-400 focus:outline-none px-1"
        />

        <button
          type="submit"
          disabled={!prompt.trim() || sending}
          aria-label="Send prompt"
          className="w-12 h-11 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 hover:from-violet-400 hover:to-indigo-500 disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-all active:scale-95"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {/* 3-Column Primary Quick-Action Row matching screenshot */}
      <section className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
        <button
          type="button"
          onClick={handleQuickChat}
          className="rounded-2xl border border-violet-400/22 bg-[#120e26]/90 hover:border-violet-400/50 p-3.5 sm:p-4 text-center flex flex-col items-center gap-2 transition-colors min-h-[120px] justify-center"
        >
          <div className="w-10 h-10 rounded-full bg-blue-500/15 border border-blue-400/25 text-blue-300 flex items-center justify-center">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-semibold text-white">Chat</div>
            <div className="text-[10px] sm:text-xs text-slate-400 leading-snug mt-0.5">
              Get instant answers
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoute('files')}
          className="rounded-2xl border border-violet-400/22 bg-[#120e26]/90 hover:border-violet-400/50 p-3.5 sm:p-4 text-center flex flex-col items-center gap-2 transition-colors min-h-[120px] justify-center"
        >
          <div className="w-10 h-10 rounded-full bg-violet-500/20 border border-violet-400/30 text-violet-300 flex items-center justify-center">
            <Image className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-semibold text-white">Analyze Image</div>
            <div className="text-[10px] sm:text-xs text-slate-400 leading-snug mt-0.5">
              Photos, docs &amp; OCR
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleQuickWrite}
          className="rounded-2xl border border-violet-400/22 bg-[#120e26]/90 hover:border-violet-400/50 p-3.5 sm:p-4 text-center flex flex-col items-center gap-2 transition-colors min-h-[120px] justify-center"
        >
          <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-semibold text-white">Write</div>
            <div className="text-[10px] sm:text-xs text-slate-400 leading-snug mt-0.5">
              Notes, code, content
            </div>
          </div>
        </button>
      </section>

      {/* Secondary Workspace Tools (scroll below main fold) */}
      <section className="space-y-3 pt-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
            Workspace Tools
          </h2>
          <button
            type="button"
            onClick={() => setRoute('history')}
            className="text-xs font-medium text-violet-400 hover:underline"
          >
            View history
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {SECONDARY_TOOLS.map(({ route: r, label, desc, icon: Icon }) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoute(r)}
              className="rounded-2xl border border-violet-400/15 bg-[#110d24]/80 hover:border-violet-400/40 px-3.5 py-3 text-left flex items-center gap-3 transition-colors"
            >
              <div className="w-8 h-8 rounded-lg bg-violet-600/20 text-violet-300 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{label}</div>
                <div className="text-[10px] text-slate-400 truncate">{desc}</div>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
