import React, { useEffect, useState, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import {
  ArrowLeft,
  Send,
  Square,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Search,
  Trash2,
  Edit3,
  Copy,
  Check,
  Volume2,
  VolumeX,
  RotateCcw,
  Globe,
  X,
  ExternalLink,
} from 'lucide-react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiStreamChat, speakText, stopSpeaking } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { buildAssistantSystemPrompt, type ChatMessage } from '../types/app';
import { OrbAvatar } from './OrbAvatar';

interface PendingAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
}

export function ChatView() {
  const {
    user,
    profile,
    assistantName,
    assistantState,
    setAssistantState,
    conversations,
    activeConversationId,
    setActiveConversationId,
    createConversation,
    renameConversation,
    deleteConversation,
    pendingChatPrompt,
    setPendingChatPrompt,
    memories,
    projects,
    activeProjectId,
    apiConfigs,
    notify,
    setRoute,
    logActivity,
  } = useApp();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [searchConv, setSearchConv] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [enableSearch, setEnableSearch] = useState(false);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isListeningMic, setIsListeningMic] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const pendingFiredRef = useRef<string | null>(null);

  const activeConv = conversations.find((c) => c.id === activeConversationId) || null;
  const projectContext = activeConv?.projectId
    ? projects.find((p) => p.id === activeConv.projectId) || null
    : activeProjectId
      ? projects.find((p) => p.id === activeProjectId) || null
      : null;

  // Subscribe to messages of active conversation
  useEffect(() => {
    if (!user || !activeConversationId) {
      setMessages([]);
      return;
    }
    const path = `users/${user.uid}/conversations/${activeConversationId}/messages`;
    const q = query(
      collection(db, path),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'asc'),
      limit(150),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as ChatMessage));
      },
      (err) => {
        console.warn('Chat messages index fallback:', err);
        const fallbackQ = query(collection(db, path), where('ownerId', '==', user.uid), limit(150));
        onSnapshot(
          fallbackQ,
          (fsnap) => {
            const list = fsnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as ChatMessage);
            list.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
            setMessages(list);
          },
          (e2) => handleFirestoreError(e2, OperationType.LIST, path),
        );
      },
    );
    return unsub;
  }, [user, activeConversationId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const handlePlayVoice = useCallback(
    async (text: string, msgId: string) => {
      if (!profile) return;
      if (speakingId === msgId) {
        stopSpeaking();
        setSpeakingId(null);
        setAssistantState('idle');
        return;
      }
      setSpeakingId(msgId);
      setAssistantState('speaking');
      try {
        const elCfg = apiConfigs.elevenlabs;
        await speakText(text, {
          provider: profile.voiceProvider,
          voiceName: profile.geminiVoiceName,
          voiceId: elCfg?.voiceId || profile.elevenLabsVoiceId,
          modelId: elCfg?.model || profile.elevenLabsModelId,
          language: profile.preferredLanguage === 'hi' ? 'hi' : 'en',
          stability: elCfg?.stability,
          similarity: elCfg?.similarity,
          style: elCfg?.style,
          speed: profile.voiceSpeed,
          volume: profile.voiceVolume,
        });
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Voice playback failed.', 'error');
      } finally {
        setSpeakingId(null);
        setAssistantState('idle');
      }
    },
    [profile, apiConfigs, speakingId, setAssistantState, notify],
  );

  const sendMessage = useCallback(
    async (overridePrompt?: string, baseMessages?: ChatMessage[]) => {
      if (!user || !profile) return;
      const text = (overridePrompt ?? input).trim();
      if (!text && attachments.length === 0) return;

      let convId = activeConversationId;
      if (!convId) {
        convId = await createConversation(text.slice(0, 48) || `Chat with ${assistantName}`);
      } else if (messages.length === 0 && text && !baseMessages) {
        renameConversation(convId, text.slice(0, 48));
      }

      const now = new Date().toISOString();
      const userMsgId = `msg_${Date.now().toString(36)}_u`;
      const pendingAtts = [...attachments];
      const msgPath = `users/${user.uid}/conversations/${convId}/messages`;

      if (!overridePrompt || !baseMessages) {
        if (!overridePrompt) setInput('');
        setAttachments([]);
        try {
          await setDoc(doc(db, msgPath, userMsgId), {
            ownerId: user.uid,
            role: 'user',
            content: text || '(Attached files)',
            attachmentNames: pendingAtts.map((a) => a.name).slice(0, 10),
            createdAt: now,
            updatedAt: now,
          });
          await updateDoc(doc(db, `users/${user.uid}/conversations`, convId), {
            lastMessagePreview: (text || pendingAtts[0]?.name || '').slice(0, 200),
            messageCount: (baseMessages ?? messages).length + 1,
            updatedAt: now,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, msgPath);
        }
      }

      const historyList = (baseMessages ?? messages)
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-24)
        .map((m) => ({ role: m.role, content: m.content }));
      if (!overridePrompt || !baseMessages) {
        historyList.push({ role: 'user', content: text || 'Analyze attached files.' });
      } else {
        historyList.push({ role: 'user', content: text });
      }

      const systemInstruction = buildAssistantSystemPrompt(profile, memories, projectContext);
      const controller = new AbortController();
      abortRef.current = controller;
      setIsGenerating(true);
      setStreamingText('');
      setStatusNote('');
      setAssistantState('thinking');

      let accumulated = '';
      let usedProvider: string = profile.activeProvider;
      let usedModel: string = profile.activeModel;
      let finalSources: Array<{ url: string; title?: string }> = [];

      try {
        await apiStreamChat(
          {
            provider: profile.activeProvider,
            fallbackProvider: profile.fallbackProvider,
            model: profile.activeModel,
            thinkingLevel: profile.thinkingLevel,
            customBaseUrl: apiConfigs.custom?.baseUrl,
            systemInstruction,
            enableSearch,
            messages: historyList,
            attachments: pendingAtts,
          },
          controller.signal,
          {
            onDelta: (delta, meta) => {
              accumulated += delta;
              setStreamingText(accumulated);
              if (meta?.provider) usedProvider = meta.provider;
              if (meta?.model) usedModel = meta.model;
            },
            onStatus: (msg) => setStatusNote(msg),
            onDone: (meta) => {
              if (meta.provider) usedProvider = meta.provider;
              if (meta.model) usedModel = meta.model;
              if (meta.sources) finalSources = meta.sources;
            },
            onError: (errMsg) => {
              notify(errMsg, 'error');
              if (!accumulated) {
                accumulated = `⚠️ ${errMsg}`;
              }
            },
          },
        );

        if (accumulated) {
          const aiMsgId = `msg_${Date.now().toString(36)}_a`;
          const doneAt = new Date().toISOString();
          await setDoc(doc(db, msgPath, aiMsgId), {
            ownerId: user.uid,
            role: 'assistant',
            content: accumulated,
            provider: usedProvider,
            model: usedModel,
            sources: finalSources.slice(0, 20),
            createdAt: doneAt,
            updatedAt: doneAt,
          });
          await updateDoc(doc(db, `users/${user.uid}/conversations`, convId), {
            lastMessagePreview: accumulated.slice(0, 200),
            messageCount: historyList.length + 1,
            updatedAt: doneAt,
          });
          if (profile.autoSpeak && !accumulated.startsWith('⚠️')) {
            handlePlayVoice(accumulated, aiMsgId);
          }
          logActivity('Chat message', 'chat', `${usedProvider}/${usedModel}`);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          notify(err instanceof Error ? err.message : 'Chat stream failed.', 'error');
        }
      } finally {
        setIsGenerating(false);
        setStreamingText('');
        setStatusNote('');
        setAssistantState('idle');
        abortRef.current = null;
      }
    },
    [
      user,
      profile,
      input,
      attachments,
      activeConversationId,
      createConversation,
      renameConversation,
      assistantName,
      messages,
      memories,
      projectContext,
      apiConfigs,
      enableSearch,
      setAssistantState,
      notify,
      handlePlayVoice,
      logActivity,
    ],
  );

  // Auto-send prompt forwarded from Home screen composer
  useEffect(() => {
    if (!pendingChatPrompt || !user || !profile || !activeConversationId) return;
    if (pendingFiredRef.current === `${activeConversationId}:${pendingChatPrompt}`) return;
    pendingFiredRef.current = `${activeConversationId}:${pendingChatPrompt}`;
    const text = pendingChatPrompt;
    setPendingChatPrompt(null);
    sendMessage(text);
  }, [pendingChatPrompt, user, profile, activeConversationId, setPendingChatPrompt, sendMessage]);

  const handleStopGeneration = () => {
    abortRef.current?.abort();
    setIsGenerating(false);
    setAssistantState('idle');
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of fileList.slice(0, 3)) {
      if (file.size > 6 * 1024 * 1024) {
        notify(`${file.name} exceeds 6MB limit.`, 'error');
        continue;
      }
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          setAttachments((prev) => [...prev, { name: file.name, mimeType: file.type, dataBase64: base64 }]);
        };
        reader.readAsDataURL(file);
      } else {
        const textContent = await file.text();
        setAttachments((prev) => [
          ...prev,
          { name: file.name, mimeType: file.type || 'text/plain', textContent: textContent.slice(0, 60000) },
        ]);
      }
    }
  };

  const toggleMicInput = () => {
    if (isListeningMic) {
      recognitionRef.current?.stop();
      setIsListeningMic(false);
      setAssistantState('idle');
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      notify('Speech dictation is unavailable in this browser. Try Live Voice instead.', 'error');
      return;
    }
    const rec = new SpeechRec() as {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = profile?.preferredLanguage === 'hi' ? 'hi-IN' : 'en-IN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => {
      setIsListeningMic(false);
      setAssistantState('idle');
      notify('Microphone permission required for dictation.', 'error');
    };
    rec.onend = () => {
      setIsListeningMic(false);
      setAssistantState('idle');
    };
    recognitionRef.current = rec;
    setIsListeningMic(true);
    setAssistantState('listening');
    rec.start();
  };

  const handleCopy = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSaveEditMessage = async (msg: ChatMessage) => {
    if (!user || !activeConversationId || !editingText.trim()) return;
    await updateDoc(
      doc(db, `users/${user.uid}/conversations/${activeConversationId}/messages`, msg.id),
      { content: editingText.trim(), updatedAt: new Date().toISOString() },
    );
    setEditingMsgId(null);
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!user || !activeConversationId) return;
    await deleteDoc(doc(db, `users/${user.uid}/conversations/${activeConversationId}/messages`, msgId));
  };

  const handleRegenerate = async () => {
    if (isGenerating || messages.length === 0) return;
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const lastUserMsg = messages[lastUserIdx];
    const prior = messages.slice(0, lastUserIdx);
    await sendMessage(lastUserMsg.content, prior);
  };

  const filteredConvs = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchConv.trim().toLowerCase()),
  );

  return (
    <div className="flex h-[100dvh] md:h-[calc(100vh-44px)] md:rounded-3xl md:border md:border-violet-400/20 overflow-hidden chat-starfield relative">
      {/* Desktop Conversation Sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 border-r border-violet-400/15 bg-[#0a0718]/85 flex-col">
        <div className="p-3.5 border-b border-violet-400/15 space-y-2.5">
          <button
            type="button"
            onClick={() => createConversation(`Chat with ${assistantName}`)}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl text-xs font-medium text-white px-3 py-2 bg-violet-600 hover:bg-violet-500 transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchConv}
              onChange={(e) => setSearchConv(e.target.value)}
              placeholder="Search chats..."
              className="w-full rounded-lg border border-violet-400/20 bg-black/30 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConvs.length === 0 ? (
            <p className="text-xs text-slate-500 p-3 text-center">No matching conversations.</p>
          ) : (
            filteredConvs.map((conv) => (
              <div
                key={conv.id}
                onClick={() => setActiveConversationId(conv.id)}
                className={`group rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  conv.id === activeConversationId
                    ? 'bg-violet-500/20 text-white'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                }`}
              >
                {renamingConvId === conv.id ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameText}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameText(e.target.value)}
                    onBlur={async () => {
                      await renameConversation(conv.id, renameText);
                      setRenamingConvId(null);
                    }}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        await renameConversation(conv.id, renameText);
                        setRenamingConvId(null);
                      }
                    }}
                    className="flex-1 bg-transparent border-b border-violet-400 text-xs focus:outline-none text-white"
                  />
                ) : (
                  <span className="text-xs font-medium truncate flex-1">{conv.title}</span>
                )}
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <button
                    type="button"
                    aria-label="Rename conversation"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingConvId(conv.id);
                      setRenameText(conv.title);
                    }}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(conv.id);
                    }}
                    className="p-1 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header matching Screenshot 2 */}
        <header className="px-4 py-3 border-b border-white/[0.06] bg-[#0d0821]/70 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setRoute('home')}
              aria-label="Back to Home"
              className="md:hidden w-9 h-9 -ml-1 rounded-full text-slate-200 hover:text-white flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <OrbAvatar
              avatarId={profile?.avatarId}
              assistantName={assistantName}
              state={assistantState}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-white truncate leading-tight">
                {assistantName}
              </div>
              <div className="text-[11px] text-slate-300/80 truncate leading-tight mt-0.5">
                {isGenerating
                  ? 'Thinking…'
                  : speakingId
                    ? 'Speaking…'
                    : isListeningMic
                      ? 'Listening…'
                      : 'Here to help'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setEnableSearch((v) => !v)}
              title="Toggle web search grounding"
              aria-label="Toggle web search"
              className={`h-9 px-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1 border transition-colors ${
                enableSearch
                  ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
                  : 'border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>
            <button
              type="button"
              onClick={() => createConversation(`Chat with ${assistantName}`)}
              aria-label="New conversation"
              className="w-9 h-9 rounded-xl text-slate-200 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
          {messages.length === 0 && !streamingText && (
            <div className="h-full flex flex-col items-center justify-center text-center px-5 py-8">
              <OrbAvatar
                avatarId={profile?.avatarId}
                orbStyle={profile?.orbStyle}
                assistantName={assistantName}
                state={assistantState}
                size="lg"
              />
              <h2 className="mt-5 font-display text-xl font-semibold text-white">
                Hi {profile?.userNickname || 'Jaan'}, I&apos;m {assistantName}
              </h2>
              <p className="mt-1.5 text-sm text-slate-400 max-w-md">
                Ask me anything in Hindi, Hinglish, or English — attach photos or docs, enable Search, or tap the center orb for Live Voice.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2 max-w-lg">
                {[
                  'Hey, kaise ho aaj?',
                  'Motivate me to finish my project',
                  'Write a clean React login form',
                  'Aaj kuch funny joke sunao',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => sendMessage(sample)}
                    className="rounded-2xl border border-violet-400/25 bg-[#1b1538]/80 hover:border-violet-400/55 px-3.5 py-2 text-xs text-slate-200 transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[76%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed shadow-sm ${
                  msg.role === 'user'
                    ? 'bg-[#3e2b1d]/85 border border-amber-400/20 text-amber-50'
                    : 'bg-[#211b49]/90 border border-violet-400/28 text-slate-100'
                }`}
              >
                {editingMsgId === msg.id ? (
                  <div className="space-y-2 min-w-[210px]">
                    <textarea
                      rows={3}
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      className="w-full rounded-lg bg-black/30 border border-white/20 p-2 text-sm text-white focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="text-xs px-2.5 py-1 rounded-md bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEditMessage(msg)}
                        className="text-xs px-2.5 py-1 rounded-md bg-white text-slate-900 font-medium"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : msg.role === 'assistant' ? (
                  <div className="md-prose break-words">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                )}

                {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-white/10 text-[11px] opacity-80">
                    Attached: {msg.attachmentNames.join(' · ')}
                  </div>
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-white/10 space-y-1">
                    <div className="text-[11px] font-medium text-slate-400">Sources</div>
                    <div className="flex flex-wrap gap-2">
                      {msg.sources.map((src, idx) => (
                        <a
                          key={src.url + idx}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-violet-300 hover:underline max-w-[230px] truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{src.title || src.url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inline icon toolbar matching screenshot */}
                {msg.role === 'assistant' && (
                  <div className="mt-2.5 flex items-center gap-3.5 text-slate-300/75">
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.content, msg.id)}
                      aria-label="Copy message"
                      className="hover:text-white transition-colors"
                    >
                      {copiedId === msg.id ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleRegenerate}
                      aria-label="Regenerate reply"
                      className="hover:text-white transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePlayVoice(msg.content, msg.id)}
                      aria-label={speakingId === msg.id ? 'Stop voice' : 'Play voice'}
                      className="hover:text-white transition-colors"
                    >
                      {speakingId === msg.id ? (
                        <VolumeX className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditingText(msg.content);
                      }}
                      aria-label="Edit message"
                      className="hover:text-white transition-colors ml-auto"
                    >
                      <Edit3 className="w-3.5 h-3.5 opacity-60" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(msg.id)}
                      aria-label="Delete message"
                      className="hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 opacity-60" />
                    </button>
                  </div>
                )}

                {msg.role === 'user' && (
                  <div className="mt-1.5 flex items-center justify-end gap-2.5 text-amber-200/55">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditingText(msg.content);
                      }}
                      aria-label="Edit message"
                      className="hover:text-amber-100"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(msg.id)}
                      aria-label="Delete message"
                      className="hover:text-rose-300"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {(streamingText || isGenerating) && (
            <div className="flex justify-start">
              <div className="max-w-[85%] rounded-2xl px-4 py-3 text-[15px] bg-[#211b49]/90 border border-violet-400/28 text-slate-100">
                {statusNote && <p className="text-[11px] text-amber-300 mb-1.5">{statusNote}</p>}
                {streamingText ? (
                  <div className="md-prose break-words">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                      {streamingText}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <span className="text-slate-300/80 text-sm">{assistantName} is thinking…</span>
                )}
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Attachments preview */}
        {attachments.length > 0 && (
          <div className="px-4 py-2 flex flex-wrap gap-2 bg-[#0d0821]/90 border-t border-white/[0.06]">
            {attachments.map((att, idx) => (
              <div
                key={`${att.name}_${idx}`}
                className="inline-flex items-center gap-1.5 text-xs text-slate-200 bg-white/10 rounded-full px-3 py-1 border border-white/10"
              >
                <span className="truncate max-w-[150px]">{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove attachment"
                >
                  <X className="w-3 h-3 text-slate-300 hover:text-rose-400" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Rounded Bottom Composer clearing the floating bottom nav dock */}
        <div className="px-3.5 pt-2.5 pb-[104px] md:pb-4 shrink-0 bg-gradient-to-t from-[#080614] via-[#0b0719]/90 to-transparent">
          <div className="flex items-center gap-2 rounded-full border border-violet-400/30 bg-[#1a1536]/95 px-2 py-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.css,.html,.xml,.csv"
              className="hidden"
              onChange={handleAttachFile}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach file or image"
              className="w-9 h-9 rounded-full text-slate-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleMicInput}
              aria-label={isListeningMic ? 'Stop dictation' : 'Start voice dictation'}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                isListeningMic
                  ? 'bg-pink-500/25 text-pink-300'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {isListeningMic ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={`Message ${assistantName}`}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-white placeholder:text-slate-400 focus:outline-none px-1"
            />

            {isGenerating ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                aria-label="Stop generation"
                className="w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shrink-0"
              >
                <Square className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                className="w-10 h-10 rounded-full bg-[#352d63] hover:bg-violet-600 disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
