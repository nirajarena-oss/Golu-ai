import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  KeyRound,
  Volume2,
  MessageSquare,
  Palette,
  Sparkles,
  Smile,
  Accessibility,
  Shield,
  Smartphone,
  AudioLines,
  Code2,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  RotateCcw,
  Download,
  LogOut,
  Trash2,
  Lock,
  ExternalLink,
  User,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch, downloadAuthorizedZip, speakText, stopSpeaking } from '../lib/api';
import { logOut } from '../lib/firebase';
import {
  ACCENT_OPTIONS,
  AVATAR_PRESETS,
  DEFAULT_ASSISTANT_NAME,
  GEMINI_VOICE_OPTIONS,
  ORB_STYLE_OPTIONS,
  PERSONALITY_OPTIONS,
  SERVICE_CATALOG,
  type AccentColor,
  type AIProviderId,
  type GreetingStyle,
  type HomeCharacterMode,
  type OrbStyle,
  type PersonalityMode,
  type PreferredLanguage,
  type ThemeMode,
  type VoiceProviderId,
} from '../types/app';
import { OrbAvatar } from './OrbAvatar';

type Subpage =
  | null
  | 'connections'
  | 'voice'
  | 'identity'
  | 'look'
  | 'live'
  | 'phone'
  | 'privacy';

function IconTile({
  children,
  className = 'bg-gradient-to-br from-violet-500 to-indigo-600 text-white',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${className}`}>
      {children}
    </div>
  );
}

export function SettingsView() {
  const {
    user,
    profile,
    saveProfile,
    resetAssistantName,
    apiConfigs,
    saveApiConfig,
    serverKeyStatus,
    refreshServiceStatus,
    conversations,
    memories,
    clearAllMemories,
    clearAllConversations,
    activityLogs,
    exportAllData,
    settingsSubpage,
    setSettingsSubpage,
    setRoute,
    notify,
    logActivity,
  } = useApp();

  const [subpage, setSubpage] = useState<Subpage>(
    (settingsSubpage as Subpage) || null,
  );
  const [expandedLookSection, setExpandedLookSection] = useState<'theme' | 'orb' | 'character' | null>(null);
  const [testingSvc, setTestingSvc] = useState<string | null>(null);

  // Draft Profile & Assistant Identity
  const [draftName, setDraftName] = useState(profile?.assistantName || DEFAULT_ASSISTANT_NAME);
  const [draftNickname, setDraftNickname] = useState(profile?.userNickname || 'Jaan');
  const [draftUserName, setDraftUserName] = useState(profile?.userName || '');
  const [draftInstructions, setDraftInstructions] = useState(profile?.customInstructions || '');
  const [draftLiveInstructions, setDraftLiveInstructions] = useState(profile?.liveInstructions || '');
  const [saving, setSaving] = useState(false);

  // Voice & ElevenLabs drafts
  const [elVoiceId, setElVoiceId] = useState(apiConfigs.elevenlabs?.voiceId || profile?.elevenLabsVoiceId || '');
  const [elModelId, setElModelId] = useState(apiConfigs.elevenlabs?.model || profile?.elevenLabsModelId || 'eleven_multilingual_v2');
  const [testingVoice, setTestingVoice] = useState(false);
  const [downloadingProjectZip, setDownloadingProjectZip] = useState(false);

  // Per-service non-secret model/baseUrl drafts
  const [serviceModels, setServiceModels] = useState<Record<string, string>>({});
  const [serviceBaseUrls, setServiceBaseUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (settingsSubpage) {
      setSubpage(settingsSubpage as Subpage);
      setSettingsSubpage(null);
    }
  }, [settingsSubpage, setSettingsSubpage]);

  useEffect(() => {
    if (!profile) return;
    setDraftName(profile.assistantName);
    setDraftNickname(profile.userNickname);
    setDraftUserName(profile.userName || '');
    setDraftInstructions(profile.customInstructions || '');
    setDraftLiveInstructions(profile.liveInstructions || '');
  }, [profile?.assistantName, profile?.userNickname, profile?.userName, profile?.customInstructions, profile?.liveInstructions]);

  useEffect(() => {
    const models: Record<string, string> = {};
    const urls: Record<string, string> = {};
    SERVICE_CATALOG.forEach((s) => {
      models[s.id] = apiConfigs[s.id]?.model || s.defaultModel;
      urls[s.id] = apiConfigs[s.id]?.baseUrl || '';
    });
    setServiceModels(models);
    setServiceBaseUrls(urls);
  }, [apiConfigs]);

  if (!profile) return null;

  const orbStyle: OrbStyle = profile.orbStyle || 'lava';
  const orbLabel = ORB_STYLE_OPTIONS.find((o) => o.id === orbStyle)?.label || 'Lava';
  const homeCharLabel = (profile.homeCharacter || 'artwork') === 'artwork' ? 'Original artwork' : 'Glowing orb';
  const langLabel =
    profile.preferredLanguage === 'hi'
      ? 'Hindi'
      : profile.preferredLanguage === 'en'
        ? 'English'
        : 'Auto';
  const anyAiReady = Boolean(
    serverKeyStatus.gemini || serverKeyStatus.openai || serverKeyStatus.anthropic || serverKeyStatus.custom,
  );

  const handleSaveIdentity = async () => {
    setSaving(true);
    try {
      await saveProfile({
        assistantName: draftName.trim() || DEFAULT_ASSISTANT_NAME,
        userNickname: draftNickname.trim() || 'Jaan',
        userName: draftUserName.trim(),
        customInstructions: draftInstructions,
      });
      await logActivity('Updated assistant identity', 'settings', `Name: ${draftName.trim() || DEFAULT_ASSISTANT_NAME}`);
      notify(`Saved! Your assistant is now ${draftName.trim() || DEFAULT_ASSISTANT_NAME}.`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleTestVoice = async () => {
    setTestingVoice(true);
    try {
      await speakText(
        `Hi ${profile.userNickname}! I am ${profile.assistantName}. Your voice is working smoothly.`,
        {
          provider: profile.voiceProvider,
          voiceName: profile.geminiVoiceName,
          voiceId: elVoiceId,
          modelId: elModelId,
          language: profile.preferredLanguage === 'hi' ? 'hi' : 'en',
          speed: profile.voiceSpeed,
          volume: profile.voiceVolume,
        },
      );
      notify('Voice test completed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Voice test failed.', 'error');
    } finally {
      setTestingVoice(false);
    }
  };

  const handleTestService = async (serviceId: string) => {
    setTestingSvc(serviceId);
    try {
      const res = await apiFetch<{ status: 'ok' | 'error' | 'missing_key'; message: string }>('/api/providers/test', {
        method: 'POST',
        body: JSON.stringify({
          serviceId,
          model: serviceModels[serviceId],
          baseUrl: serviceBaseUrls[serviceId],
        }),
      });
      await saveApiConfig(serviceId, {
        lastTestStatus: res.status,
        lastTestMessage: res.message,
      });
      notify(res.message, res.status === 'ok' ? 'success' : 'error');
      refreshServiceStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Connection test failed.', 'error');
    } finally {
      setTestingSvc(null);
    }
  };

  const handleExportData = () => {
    const payload = exportAllData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(profile.assistantName || 'golu').toLowerCase().replace(/\s+/g, '-')}-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Data backup downloaded.', 'success');
  };

  const handleDownloadFullProject = async () => {
    setDownloadingProjectZip(true);
    try {
      await downloadAuthorizedZip('/api/project/export', 'Golu-AI-Full-Project.zip');
      notify('Downloaded Golu-AI-Full-Project.zip', 'success');
      logActivity('Exported full project', 'export', 'Golu-AI-Full-Project.zip');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to download project zip.', 'error');
    } finally {
      setDownloadingProjectZip(false);
    }
  };

  const requestPermission = async (type: 'microphone' | 'notifications' | 'camera') => {
    try {
      if (type === 'notifications') {
        const perm = await Notification.requestPermission();
        notify(`Notifications permission: ${perm}`, perm === 'granted' ? 'success' : 'info');
      } else {
        const stream = await navigator.mediaDevices.getUserMedia(
          type === 'microphone' ? { audio: true } : { video: true },
        );
        stream.getTracks().forEach((t) => t.stop());
        notify(`${type} permission granted.`, 'success');
      }
    } catch {
      notify(`${type} permission denied or unavailable.`, 'error');
    }
  };

  const renderSubpageHeader = (title: string) => (
    <div className="flex items-center gap-3.5 pb-1">
      <button
        type="button"
        onClick={() => {
          setSubpage(null);
          setExpandedLookSection(null);
        }}
        aria-label="Back to Settings"
        className="w-10 h-10 rounded-xl border border-violet-400/25 bg-[#130f28] text-slate-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
      </button>
      <h1 className="font-display text-2xl font-semibold text-white">{title}</h1>
    </div>
  );

  // ==================== SUBPAGE: LOOK & FEEL (Screenshot 4) ====================
  if (subpage === 'look') {
    return (
      <div className="max-w-2xl mx-auto space-y-5 pb-10">
        {renderSubpageHeader('Look & feel')}

        <div className="rounded-3xl border border-violet-400/25 bg-[#120e26]/95 divide-y divide-white/[0.07] overflow-hidden">
          {/* Theme */}
          <div>
            <button
              type="button"
              onClick={() => setExpandedLookSection((s) => (s === 'theme' ? null : 'theme'))}
              className="w-full px-4 py-4 flex items-center gap-3.5 hover:bg-white/[0.03] transition-colors text-left"
            >
              <IconTile>
                <Palette className="w-5 h-5" />
              </IconTile>
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-semibold text-white">Theme</div>
                <div className="text-xs text-slate-400 capitalize mt-0.5">{profile.theme}</div>
              </div>
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expandedLookSection === 'theme' ? 'rotate-90' : ''}`} />
            </button>
            {expandedLookSection === 'theme' && (
              <div className="px-4 pb-4 space-y-3">
                <div className="flex gap-2">
                  {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => saveProfile({ theme: mode })}
                      className={`flex-1 min-h-[40px] rounded-xl border text-xs font-medium capitalize ${
                        profile.theme === mode
                          ? 'border-violet-400 bg-violet-600/25 text-white'
                          : 'border-white/10 text-slate-400'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_OPTIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => saveProfile({ accentColor: a.id as AccentColor })}
                      className={`px-3 py-1.5 rounded-xl border text-xs inline-flex items-center gap-2 ${
                        profile.accentColor === a.id
                          ? 'border-violet-400 bg-violet-600/20 text-white'
                          : 'border-white/10 text-slate-400'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: a.swatch }} />
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Orb style */}
          <div>
            <button
              type="button"
              onClick={() => setExpandedLookSection((s) => (s === 'orb' ? null : 'orb'))}
              className="w-full px-4 py-4 flex items-center gap-3.5 hover:bg-white/[0.03] transition-colors text-left"
            >
              <IconTile>
                <Sparkles className="w-5 h-5" />
              </IconTile>
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-semibold text-white">Orb style</div>
                <div className="text-xs text-slate-400 mt-0.5">{orbLabel}</div>
              </div>
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expandedLookSection === 'orb' ? 'rotate-90' : ''}`} />
            </button>
            {expandedLookSection === 'orb' && (
              <div className="px-4 pb-4 grid grid-cols-2 gap-2.5">
                {ORB_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => saveProfile({ orbStyle: opt.id })}
                    className={`rounded-2xl border p-3 flex flex-col items-center gap-2 text-center transition-colors ${
                      orbStyle === opt.id
                        ? 'border-amber-400/70 bg-amber-500/10'
                        : 'border-white/10 hover:border-violet-400/40'
                    }`}
                  >
                    <OrbAvatar orbStyle={opt.id} assistantName={profile.assistantName} size="md" />
                    <div>
                      <div className="text-xs font-semibold text-white">{opt.label}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-1">{opt.description}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Home character */}
          <div>
            <button
              type="button"
              onClick={() => setExpandedLookSection((s) => (s === 'character' ? null : 'character'))}
              className="w-full px-4 py-4 flex items-center gap-3.5 hover:bg-white/[0.03] transition-colors text-left"
            >
              <IconTile>
                <Smile className="w-5 h-5" />
              </IconTile>
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-semibold text-white">Home character</div>
                <div className="text-xs text-slate-400 mt-0.5">{homeCharLabel}</div>
              </div>
              <ChevronRight className={`w-4 h-4 text-slate-400 transition-transform ${expandedLookSection === 'character' ? 'rotate-90' : ''}`} />
            </button>
            {expandedLookSection === 'character' && (
              <div className="px-4 pb-4 grid grid-cols-2 gap-2.5">
                {(
                  [
                    { id: 'artwork', label: 'Original artwork', sub: 'Soft portrait showcase' },
                    { id: 'orb', label: 'Glowing orb', sub: 'Matches your chosen orb' },
                  ] as Array<{ id: HomeCharacterMode; label: string; sub: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => saveProfile({ homeCharacter: item.id })}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      (profile.homeCharacter || 'artwork') === item.id
                        ? 'border-violet-400 bg-violet-600/20'
                        : 'border-white/10'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{item.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{item.sub}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Reduce motion toggle */}
          <div className="px-4 py-4 flex items-center gap-3.5">
            <IconTile>
              <Accessibility className="w-5 h-5" />
            </IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Reduce motion</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Calmer screens with fewer animations
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(profile.reduceMotion)}
              aria-label="Reduce motion"
              onClick={() => saveProfile({ reduceMotion: !profile.reduceMotion })}
              className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                profile.reduceMotion ? 'bg-violet-600' : 'bg-[#2a2740]'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  profile.reduceMotion ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SUBPAGE: CONNECTIONS (Screenshot 1, secure server secrets) ====================
  if (subpage === 'connections') {
    return (
      <div className="max-w-2xl mx-auto space-y-4 pb-10">
        {renderSubpageHeader('Connections')}

        <div className="rounded-2xl border border-violet-400/20 bg-violet-500/10 p-3.5 text-xs text-slate-300 flex items-start gap-2.5 leading-relaxed">
          <Lock className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" />
          <span>
            API secret keys are stored securely on the backend server via environment secrets (never exposed in the browser). Configure non-secret model options and test live connectivity below.
          </span>
        </div>

        <div className="space-y-3.5">
          {SERVICE_CATALOG.map((svc) => {
            const cfg = apiConfigs[svc.id];
            const isReady =
              svc.id === 'gemini' || svc.id === 'gemini-live' || svc.id === 'tts-gemini' || svc.id === 'image-analysis'
                ? serverKeyStatus.gemini
                : svc.id === 'web-search'
                  ? serverKeyStatus.webSearch
                  : svc.id === 'firebase' || svc.id === 'sandbox'
                    ? true
                    : Boolean(serverKeyStatus[svc.id]);

            const isProvider = ['gemini', 'openai', 'anthropic', 'custom'].includes(svc.id);
            const isActiveProvider = profile.activeProvider === svc.id;
            const docsLink =
              svc.id === 'gemini'
                ? 'https://aistudio.google.com/apikey'
                : svc.id === 'openai'
                  ? 'https://platform.openai.com/api-keys'
                  : svc.id === 'anthropic'
                    ? 'https://console.anthropic.com/'
                    : svc.id === 'elevenlabs'
                      ? 'https://elevenlabs.io/app/settings/api-keys'
                      : null;

            return (
              <div
                key={svc.id}
                className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 p-5 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-white">{svc.name}</h2>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{svc.description}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                      isReady ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {isReady ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    {isReady ? 'Ready' : 'Not set'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400">Model / Mode</span>
                    <input
                      type="text"
                      value={serviceModels[svc.id] ?? svc.defaultModel}
                      onChange={(e) =>
                        setServiceModels((prev) => ({ ...prev, [svc.id]: e.target.value }))
                      }
                      className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-xs font-mono text-white"
                    />
                  </label>
                  {svc.id === 'custom' && (
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Custom Base URL (HTTPS)</span>
                      <input
                        type="url"
                        value={serviceBaseUrls[svc.id] ?? ''}
                        onChange={(e) =>
                          setServiceBaseUrls((prev) => ({ ...prev, [svc.id]: e.target.value }))
                        }
                        placeholder="https://openrouter.ai/api/v1"
                        className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-xs font-mono text-white"
                      />
                    </label>
                  )}
                </div>

                {cfg?.lastTestMessage && (
                  <p className="text-[11px] text-slate-300 bg-white/[0.04] rounded-xl px-3 py-2">
                    {cfg.lastTestMessage}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testingSvc === svc.id}
                    onClick={() => handleTestService(svc.id)}
                    className="flex-1 min-w-[130px] h-11 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 hover:from-violet-400 hover:to-indigo-400 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {testingSvc === svc.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Test connection
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveApiConfig(svc.id, {
                        name: svc.name,
                        model: serviceModels[svc.id],
                        baseUrl: serviceBaseUrls[svc.id],
                        enabled: !(cfg?.enabled === false),
                      });
                      notify(`Saved ${svc.name} settings.`, 'success');
                    }}
                    className="h-11 px-4 rounded-xl border border-violet-400/25 text-xs font-medium text-slate-200 hover:bg-white/[0.05]"
                  >
                    Save
                  </button>
                  {isProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        saveProfile({
                          activeProvider: svc.id as AIProviderId,
                          activeModel: serviceModels[svc.id] || svc.defaultModel,
                        });
                        notify(`${svc.name} set as active provider.`, 'success');
                      }}
                      className={`h-11 px-3.5 rounded-xl border text-xs font-medium ${
                        isActiveProvider
                          ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                          : 'border-violet-400/25 text-violet-300 hover:bg-violet-500/10'
                      }`}
                    >
                      {isActiveProvider ? 'Active' : 'Use'}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Server secret: <code className="font-mono text-slate-400">{svc.envHint}</code>
                  </span>
                  {docsLink && (
                    <a
                      href={docsLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-violet-400 hover:underline inline-flex items-center gap-1"
                    >
                      Get key <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ==================== SUBPAGE: CHATS, IDENTITY & MEMORY ====================
  if (subpage === 'identity') {
    return (
      <div className="max-w-2xl mx-auto space-y-5 pb-10">
        {renderSubpageHeader('Chats & memory')}

        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 p-5 space-y-5">
          {/* Live Preview */}
          <div className="rounded-2xl border border-violet-400/25 bg-violet-500/10 p-4 flex items-center gap-4">
            <OrbAvatar avatarId={profile.avatarId} orbStyle={orbStyle} assistantName={draftName || DEFAULT_ASSISTANT_NAME} size="md" />
            <div className="min-w-0">
              <div className="text-[11px] text-violet-300">Live preview</div>
              <div className="font-display text-lg font-semibold text-white truncate">
                Hi, {draftNickname || 'Jaan'}
              </div>
              <div className="text-xs text-slate-300 truncate">
                I&apos;m {draftName || DEFAULT_ASSISTANT_NAME}. How can I help you?
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1.5">
              <span className="text-xs text-slate-300 font-medium">Assistant Name</span>
              <input
                type="text"
                maxLength={40}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3.5 text-sm text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs text-slate-300 font-medium">Your Nickname</span>
              <input
                type="text"
                maxLength={40}
                value={draftNickname}
                onChange={(e) => setDraftNickname(e.target.value)}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3.5 text-sm text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs text-slate-300 font-medium">Your Name</span>
              <input
                type="text"
                maxLength={80}
                value={draftUserName}
                onChange={(e) => setDraftUserName(e.target.value)}
                placeholder={user?.displayName || 'Optional'}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3.5 text-sm text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs text-slate-300 font-medium">Greeting Style</span>
              <select
                value={profile.greetingStyle}
                onChange={(e) => saveProfile({ greetingStyle: e.target.value as GreetingStyle })}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-sm text-white"
              >
                <option value="warm">Warm</option>
                <option value="playful">Playful</option>
                <option value="calm">Calm</option>
                <option value="executive">Executive</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveIdentity}
              className="h-11 px-5 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Name &amp; Profile
            </button>
            <button
              type="button"
              onClick={async () => {
                setDraftName(DEFAULT_ASSISTANT_NAME);
                await resetAssistantName();
              }}
              className="h-11 px-4 rounded-xl border border-violet-400/25 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset ({DEFAULT_ASSISTANT_NAME})
            </button>
          </div>

          {/* Avatar selection */}
          <div className="space-y-2.5 pt-3 border-t border-white/[0.08]">
            <div className="text-xs font-semibold text-white">Avatar</div>
            <div className="grid grid-cols-3 gap-2.5">
              {AVATAR_PRESETS.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => saveProfile({ avatarId: av.id })}
                  className={`rounded-2xl border p-2.5 flex flex-col items-center gap-1.5 ${
                    profile.avatarId === av.id ? 'border-violet-400 bg-violet-600/20' : 'border-white/10'
                  }`}
                >
                  <img
                    src={av.url}
                    alt={av.label}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover"
                  />
                  <span className="text-[11px] font-medium text-white truncate w-full text-center">{av.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Personality */}
          <div className="space-y-2.5 pt-3 border-t border-white/[0.08]">
            <div className="text-xs font-semibold text-white">Personality Mode</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PERSONALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => saveProfile({ personalityMode: opt.id as PersonalityMode })}
                  className={`text-left rounded-xl border p-3 ${
                    profile.personalityMode === opt.id ? 'border-violet-400 bg-violet-600/20' : 'border-white/10'
                  }`}
                >
                  <div className="text-xs font-semibold text-white">{opt.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{opt.description}</div>
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={draftInstructions}
              onChange={(e) => setDraftInstructions(e.target.value)}
              onBlur={() => saveProfile({ customInstructions: draftInstructions })}
              placeholder="Custom personality instructions…"
              className="w-full rounded-xl border border-violet-400/20 bg-[#0b0819] p-3 text-xs text-white"
            />
          </div>

          {/* Memory */}
          <div className="space-y-3 pt-3 border-t border-white/[0.08]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <User className="w-4 h-4 text-violet-300" />
                Persistent memory ({memories.length})
              </div>
              <input
                type="checkbox"
                checked={profile.memoryEnabled}
                onChange={(e) => saveProfile({ memoryEnabled: e.target.checked })}
                className="accent-violet-500 w-4 h-4"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRoute('memory')}
                className="h-10 px-4 rounded-xl bg-violet-600 text-white text-xs font-medium"
              >
                Manage memories
              </button>
              <button
                type="button"
                onClick={() => setRoute('history')}
                className="h-10 px-4 rounded-xl border border-violet-400/25 text-xs font-medium text-slate-200"
              >
                Browse {conversations.length} chats
              </button>
              <button
                type="button"
                onClick={clearAllMemories}
                className="h-10 px-4 rounded-xl border border-rose-500/35 text-rose-300 text-xs font-medium"
              >
                Clear memory
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SUBPAGE: VOICE & LANGUAGE ====================
  if (subpage === 'voice') {
    return (
      <div className="max-w-2xl mx-auto space-y-5 pb-10">
        {renderSubpageHeader('Voice & language')}

        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1.5">
              <span className="text-xs text-slate-300">Voice Provider</span>
              <select
                value={profile.voiceProvider}
                onChange={(e) => saveProfile({ voiceProvider: e.target.value as VoiceProviderId })}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-sm text-white"
              >
                <option value="gemini">Gemini Voice (Built-in)</option>
                <option value="elevenlabs">ElevenLabs ({serverKeyStatus.elevenlabs ? 'Ready' : 'Not set'})</option>
                <option value="browser">Browser TTS</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs text-slate-300">Gemini Voice Preset</span>
              <select
                value={profile.geminiVoiceName}
                onChange={(e) => saveProfile({ geminiVoiceName: e.target.value })}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-sm text-white"
              >
                {GEMINI_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs text-slate-300">Preferred Language</span>
              <select
                value={profile.preferredLanguage}
                onChange={(e) => saveProfile({ preferredLanguage: e.target.value as PreferredLanguage })}
                className="w-full h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-sm text-white"
              >
                <option value="hinglish">Auto / Hinglish</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="en">English</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs text-slate-300 tabular-nums">Speed ({profile.voiceSpeed.toFixed(1)}x)</span>
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.1"
                value={profile.voiceSpeed}
                onChange={(e) => saveProfile({ voiceSpeed: Number(e.target.value) })}
                className="w-full accent-violet-500 mt-3"
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={profile.autoSpeak}
              onChange={(e) => saveProfile({ autoSpeak: e.target.checked })}
              className="accent-violet-500"
            />
            Auto-speak AI replies in Chat
          </label>

          <div className="pt-3 border-t border-white/[0.08] space-y-3">
            <div className="text-xs font-semibold text-white">ElevenLabs Voice ID (Optional)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={elVoiceId}
                onChange={(e) => setElVoiceId(e.target.value)}
                placeholder="Voice ID"
                className="h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-xs font-mono text-white"
              />
              <input
                type="text"
                value={elModelId}
                onChange={(e) => setElModelId(e.target.value)}
                placeholder="Model ID"
                className="h-11 rounded-xl border border-violet-400/20 bg-[#0b0819] px-3 text-xs font-mono text-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await saveApiConfig('elevenlabs', { enabled: true, voiceId: elVoiceId, model: elModelId });
                  await saveProfile({ elevenLabsVoiceId: elVoiceId, elevenLabsModelId: elModelId });
                  notify('Voice settings saved.', 'success');
                }}
                className="h-10 px-4 rounded-xl bg-violet-600 text-white text-xs font-medium"
              >
                Save voice settings
              </button>
              <button
                type="button"
                disabled={testingVoice}
                onClick={handleTestVoice}
                className="h-10 px-4 rounded-xl border border-violet-400/25 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
              >
                {testingVoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                Test voice
              </button>
              <button
                type="button"
                onClick={stopSpeaking}
                className="h-10 px-4 rounded-xl border border-white/10 text-xs text-slate-300"
              >
                Stop
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SUBPAGE: LIVE VOICE SETTINGS ====================
  if (subpage === 'live') {
    return (
      <div className="max-w-2xl mx-auto space-y-5 pb-10">
        {renderSubpageHeader('Live voice')}
        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 p-5 space-y-4">
          <p className="text-xs text-slate-400 leading-relaxed">
            Real-time full-duplex audio streaming via <code className="font-mono text-slate-200">gemini-4-live</code>.
          </p>
          <label className="flex items-center gap-2.5 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={profile.liveInterruptMode}
              onChange={(e) => saveProfile({ liveInterruptMode: e.target.checked })}
              className="accent-violet-500 w-4 h-4"
            />
            Allow real-time voice interruption
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={profile.liveAutoReconnect}
              onChange={(e) => saveProfile({ liveAutoReconnect: e.target.checked })}
              className="accent-violet-500 w-4 h-4"
            />
            Auto-reconnect if connection drops
          </label>
          <textarea
            rows={3}
            value={draftLiveInstructions}
            onChange={(e) => setDraftLiveInstructions(e.target.value)}
            onBlur={() => saveProfile({ liveInstructions: draftLiveInstructions })}
            placeholder="Optional live voice cadence instructions…"
            className="w-full rounded-xl border border-violet-400/20 bg-[#0b0819] p-3 text-sm text-white"
          />
          <button
            type="button"
            onClick={() => setRoute('live')}
            className="h-11 px-5 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 text-white text-xs font-semibold"
          >
            Open Live Voice
          </button>
        </div>
      </div>
    );
  }

  // ==================== SUBPAGE: PHONE CONTROL & PERMISSIONS ====================
  if (subpage === 'phone') {
    return (
      <div className="max-w-2xl mx-auto space-y-5 pb-10">
        {renderSubpageHeader('Phone control')}
        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 divide-y divide-white/[0.07] overflow-hidden">
          {(['microphone', 'notifications', 'camera'] as const).map((perm) => (
            <div key={perm} className="px-4 py-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white capitalize">{perm}</div>
                <div className="text-xs text-slate-400">Used for voice, alerts, and camera features.</div>
              </div>
              <button
                type="button"
                onClick={() => requestPermission(perm)}
                className="h-9 px-3.5 rounded-xl border border-violet-400/25 text-xs font-medium text-violet-200 hover:bg-violet-500/15"
              >
                Allow
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setRoute('apps')}
          className="w-full rounded-2xl bg-gradient-to-r from-violet-500 to-indigo-500 py-3.5 text-sm font-semibold text-white"
        >
          Open Apps, Device Controls &amp; Android APK
        </button>
      </div>
    );
  }

  // ==================== SUBPAGE: PRIVACY & ABOUT ====================
  if (subpage === 'privacy') {
    return (
      <div className="max-w-2xl mx-auto space-y-5 pb-10">
        {renderSubpageHeader('Privacy & about')}
        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 p-5 space-y-4">
          <div className="text-xs text-slate-400">
            Signed in as <strong className="text-white">{user?.email || user?.uid}</strong>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={downloadingProjectZip}
              onClick={handleDownloadFullProject}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {downloadingProjectZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Download Project (.zip)
            </button>
            <button
              type="button"
              onClick={handleExportData}
              className="h-10 px-4 rounded-xl border border-violet-400/25 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" /> Export Data
            </button>
            <button
              type="button"
              onClick={clearAllConversations}
              className="h-10 px-4 rounded-xl border border-rose-500/35 text-rose-300 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" /> Clear All Chats
            </button>
            <button
              type="button"
              onClick={() => logOut()}
              className="h-10 px-4 rounded-xl bg-white text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
          <div className="pt-3 border-t border-white/[0.08] space-y-1.5 text-xs text-slate-400 leading-relaxed">
            <div className="text-sm font-semibold text-white">Golu AI · {profile.assistantName} · v1.0.0</div>
            <p>
              {profile.assistantName} is an AI companion and assistant — not a real human being. All API secret keys remain strictly on the backend server.
            </p>
            <div className="pt-2 text-[11px] text-slate-500 tabular-nums">
              {activityLogs.length} recent activity records synced
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== MAIN GROUPED SETTINGS MENU (Screenshot 5) ====================
  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-10">
      <div className="flex items-center justify-between pt-1">
        <h1 className="font-display text-2xl font-semibold text-white">Settings</h1>
      </div>

      {/* Top Setup Banner Card */}
      <button
        type="button"
        onClick={() => setRoute('apps')}
        className="w-full rounded-2xl border border-rose-500/35 bg-gradient-to-r from-[#241122]/90 via-[#181029]/95 to-[#140e27]/95 px-4 py-4 flex items-center gap-3.5 text-left hover:border-rose-400/55 transition-colors"
      >
        <div className="w-11 h-11 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-400 flex items-center justify-center shrink-0">
          <PlayCircle className="w-6 h-6" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-semibold text-white">Setup &amp; Android APK</div>
          <div className="text-xs text-slate-400 mt-0.5 leading-snug">
            Permissions, device controls, and APK download guide
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {/* Download Completed Project ZIP Card */}
      <button
        type="button"
        disabled={downloadingProjectZip}
        onClick={handleDownloadFullProject}
        className="w-full rounded-2xl border border-violet-400/30 bg-gradient-to-r from-[#1a1338]/95 to-[#120e26]/95 px-4 py-3.5 flex items-center gap-3.5 text-left hover:border-violet-400/60 transition-colors disabled:opacity-60"
      >
        <IconTile>
          {downloadingProjectZip ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
        </IconTile>
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-semibold text-white">Download Full Project (.zip)</div>
          <div className="text-xs text-slate-400 mt-0.5 leading-snug">
            Web app, backend server, assets &amp; Android project (no secrets)
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {/* AI SETTINGS */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            AI Settings
          </div>
          <span className="text-[11px] text-slate-400">Configure your AI assistant</span>
        </div>

        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 divide-y divide-white/[0.07] overflow-hidden">
          <button
            type="button"
            onClick={() => setSubpage('connections')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><KeyRound className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Connections</div>
              <div className="text-xs text-slate-400 mt-0.5">Gemini, OpenAI, and services</div>
            </div>
            <span
              className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                anyAiReady ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {anyAiReady ? 'Ready' : 'Setup'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setSubpage('voice')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><Volume2 className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Voice &amp; language</div>
              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {profile.geminiVoiceName} · {langLabel} · {profile.voiceSpeed.toFixed(1)}x
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setSubpage('identity')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><MessageSquare className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Chats &amp; memory</div>
              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {profile.assistantName} · {conversations.length} saved chats
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* APP SETTINGS */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-slate-200">
            <Smartphone className="w-3.5 h-3.5 text-violet-400" />
            App Settings
          </div>
          <span className="text-[11px] text-slate-400">Appearance and behavior</span>
        </div>

        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 divide-y divide-white/[0.07] overflow-hidden">
          <button
            type="button"
            onClick={() => setSubpage('look')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><Palette className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Look &amp; feel</div>
              <div className="text-xs text-slate-400 mt-0.5 capitalize">
                {profile.theme} · {orbLabel} orb
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setSubpage('live')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><AudioLines className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Live voice</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Interruption, auto-reconnect &amp; cadence
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setRoute('code')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><Code2 className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Coding Agent &amp; Sandbox</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Edit project files and run JS safely
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setSubpage('phone')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><Shield className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Phone control</div>
              <div className="text-xs text-slate-400 mt-0.5">
                Quick actions and permissions
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* ABOUT */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-slate-200">
            <Shield className="w-3.5 h-3.5 text-violet-400" />
            About
          </div>
          <span className="text-[11px] text-slate-400">App information and support</span>
        </div>

        <div className="rounded-3xl border border-violet-400/22 bg-[#120e26]/95 overflow-hidden">
          <button
            type="button"
            onClick={() => setSubpage('privacy')}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-white/[0.03] text-left transition-colors"
          >
            <IconTile><Lock className="w-5 h-5" /></IconTile>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-white">Privacy &amp; about</div>
              <div className="text-xs text-slate-400 mt-0.5">Your data, version, sign out</div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>
    </div>
  );
}
