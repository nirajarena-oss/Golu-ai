import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Search,
  MessageSquare,
  Globe,
  Activity,
  Trash2,
  Edit3,
  Plus,
  ExternalLink,
  Check,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';

type HistoryTab = 'chats' | 'searches' | 'activity';

export function HistoryView() {
  const {
    assistantName,
    conversations,
    searchHistory,
    activityLogs,
    setActiveConversationId,
    createConversation,
    renameConversation,
    deleteConversation,
    deleteSearchHistory,
    setRoute,
  } = useApp();

  const [tab, setTab] = useState<HistoryTab>('chats');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const q = query.trim().toLowerCase();

  const filteredChats = useMemo(
    () =>
      conversations.filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          (c.lastMessagePreview || '').toLowerCase().includes(q),
      ),
    [conversations, q],
  );

  const filteredSearches = useMemo(
    () =>
      searchHistory.filter(
        (s) =>
          !q ||
          s.query.toLowerCase().includes(q) ||
          (s.summary || '').toLowerCase().includes(q),
      ),
    [searchHistory, q],
  );

  const filteredActivity = useMemo(
    () =>
      activityLogs.filter(
        (a) =>
          !q ||
          a.action.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q) ||
          (a.details || '').toLowerCase().includes(q),
      ),
    [activityLogs, q],
  );

  const handleOpenChat = (id: string) => {
    setActiveConversationId(id);
    setRoute('chat');
  };

  const handleNewChat = async () => {
    const id = await createConversation(`Chat with ${assistantName}`);
    setActiveConversationId(id);
    setRoute('chat');
  };

  const handleCommitRename = async (id: string) => {
    if (editTitle.trim()) {
      await renameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <div className="min-h-[calc(100vh-110px)] space-y-5 pb-28 md:pb-10">
      {/* Header matching screenshot style */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setRoute('home')}
            aria-label="Back to Home"
            className="w-10 h-10 rounded-xl border border-violet-400/25 bg-[#130f28] text-slate-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold text-white truncate">History</h1>
            <p className="text-xs text-slate-400 truncate">
              Your saved chats, searches, and recent activity
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          className="h-10 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">New chat</span>
        </button>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conversations, topics, or actions…"
          className="w-full h-12 rounded-2xl border border-violet-400/25 bg-[#120e26]/90 pl-11 pr-4 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/70"
        />
      </div>

      {/* Segmented tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl border border-violet-400/20 bg-[#120e26]/90">
        {(
          [
            { id: 'chats', label: 'Chats', count: conversations.length, icon: MessageSquare },
            { id: 'searches', label: 'Searches', count: searchHistory.length, icon: Globe },
            { id: 'activity', label: 'Activity', count: activityLogs.length, icon: Activity },
          ] as const
        ).map(({ id, label, count, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[42px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                active
                  ? 'bg-violet-600/85 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              <span className="text-[10px] opacity-75 tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'chats' && (
        <div className="rounded-3xl border border-violet-400/20 bg-[#120e26]/90 divide-y divide-white/[0.07] overflow-hidden">
          {filteredChats.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-400">
                {q ? 'No chats match your search.' : `No saved chats yet. Say hi to ${assistantName}!`}
              </p>
              {!q && (
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-medium"
                >
                  Start a conversation
                </button>
              )}
            </div>
          ) : (
            filteredChats.map((conv) => (
              <div
                key={conv.id}
                onClick={() => {
                  if (editingId !== conv.id) handleOpenChat(conv.id);
                }}
                className="px-4 py-3.5 hover:bg-white/[0.04] transition-colors flex items-center gap-3 cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-violet-600/25 border border-violet-400/25 text-violet-300 flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>

                <div className="flex-1 min-w-0">
                  {editingId === conv.id ? (
                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRename(conv.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="flex-1 min-w-0 rounded-lg border border-violet-400/40 bg-black/40 px-2.5 py-1 text-sm text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleCommitRename(conv.id)}
                        aria-label="Save title"
                        className="p-1.5 rounded-lg bg-violet-600 text-white"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="p-1.5 rounded-lg bg-white/10 text-slate-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="text-sm font-semibold text-white truncate">{conv.title}</div>
                      <div className="text-xs text-slate-400 truncate mt-0.5">
                        {conv.lastMessagePreview || 'Empty conversation'}
                      </div>
                    </>
                  )}
                </div>

                {editingId !== conv.id && (
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <span className="hidden sm:inline text-[11px] text-slate-500 mr-1 tabular-nums">
                      {conv.updatedAt ? new Date(conv.updatedAt).toLocaleDateString() : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(conv.id);
                        setEditTitle(conv.title);
                      }}
                      aria-label="Rename conversation"
                      className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteConversation(conv.id)}
                      aria-label="Delete conversation"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'searches' && (
        <div className="rounded-3xl border border-violet-400/20 bg-[#120e26]/90 divide-y divide-white/[0.07] overflow-hidden">
          {filteredSearches.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-400">
                {q ? 'No saved searches match.' : 'Your grounded web searches will appear here.'}
              </p>
              {!q && (
                <button
                  type="button"
                  onClick={() => setRoute('search')}
                  className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-medium"
                >
                  Open Web Search
                </button>
              )}
            </div>
          ) : (
            filteredSearches.map((item) => (
              <div key={item.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white">{item.query}</div>
                    {item.summary && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">{item.summary}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteSearchHistory(item.id)}
                    aria-label="Delete search item"
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {item.sources && item.sources.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {item.sources.slice(0, 3).map((src, idx) => (
                      <a
                        key={`${src.url}_${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-violet-300 hover:underline max-w-[220px] truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title || src.url}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className="rounded-3xl border border-violet-400/20 bg-[#120e26]/90 divide-y divide-white/[0.07] overflow-hidden">
          {filteredActivity.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No recent activity logged yet.
            </div>
          ) : (
            filteredActivity.map((log) => (
              <div key={log.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-violet-600/20 text-violet-300 flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{log.action}</div>
                    <div className="text-xs text-slate-400 truncate">
                      {log.category}
                      {log.details ? ` · ${log.details}` : ''}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
