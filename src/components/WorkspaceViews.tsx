import React, { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ExternalLink,
  Smartphone,
  Search,
  Loader2,
  Trash2,
  FileUp,
  Image as ImageIcon,
  Plus,
  Check,
  Edit3,
  FolderKanban,
  Bell,
  Clock,
  MessageSquare,
  Code2,
  Flashlight,
  Volume2,
  Wifi,
  Bluetooth,
  BatteryCharging,
  Sun,
  Download,
  Phone,
  Share2,
  AlarmClock,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { getIdToken } from '../lib/firebase';
import {
  apiFetch,
  downloadAuthorizedZip,
  executeNativeOrWebAction,
  getNativeDeviceStatus,
  isAndroidBridgeAvailable,
  type BridgeActionPayload,
  type NativeDeviceStatus,
} from '../lib/api';
import type { MemoryItem, ProjectType } from '../types/app';

// ---------------- APPS & ACTIONS ----------------
const APP_ACTIONS: Array<BridgeActionPayload & { description: string; sensitive?: boolean }> = [
  { type: 'OPEN_URL', label: 'YouTube', url: 'https://www.youtube.com', androidPackage: 'com.google.android.youtube', description: 'Open YouTube web or native app' },
  { type: 'OPEN_URL', label: 'Gmail', url: 'https://mail.google.com', androidPackage: 'com.google.android.gm', description: 'Open Gmail inbox' },
  { type: 'OPEN_URL', label: 'Google', url: 'https://www.google.com', androidPackage: 'com.android.chrome', description: 'Open Google search' },
  { type: 'OPEN_URL', label: 'Google Maps', url: 'https://maps.google.com', androidPackage: 'com.google.android.apps.maps', description: 'Open Maps & directions' },
  { type: 'OPEN_URL', label: 'WhatsApp', url: 'https://web.whatsapp.com', androidPackage: 'com.whatsapp', description: 'Open WhatsApp Web or Android app' },
  { type: 'OPEN_URL', label: 'Telegram', url: 'https://web.telegram.org', androidPackage: 'org.telegram.messenger', description: 'Open Telegram Web or app' },
  { type: 'OPEN_URL', label: 'Instagram', url: 'https://www.instagram.com', androidPackage: 'com.instagram.android', description: 'Open Instagram' },
  { type: 'OPEN_URL', label: 'Calendar', url: 'https://calendar.google.com', androidPackage: 'com.google.android.calendar', description: 'Open Google Calendar' },
  { type: 'OPEN_APP', label: 'Calculator', androidPackage: 'com.google.android.calculator', description: 'Native Android bridge action' },
  { type: 'OPEN_APP', label: 'Camera', androidPackage: 'com.android.camera', description: 'Native Android bridge action' },
];

export function AppsActionsView() {
  const { notify, logActivity, pushNotification, assistantName } = useApp();
  const [calcExpr, setCalcExpr] = useState('');
  const [calcResult, setCalcResult] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [shareText, setShareText] = useState('');
  const [dialNumber, setDialNumber] = useState('');
  const [pendingAction, setPendingAction] = useState<BridgeActionPayload | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [mediaVolume, setMediaVolume] = useState(60);
  const [deviceStatus, setDeviceStatus] = useState<NativeDeviceStatus | null>(() => getNativeDeviceStatus());
  const [downloadingApkZip, setDownloadingApkZip] = useState(false);
  const bridgeActive = isAndroidBridgeAvailable();

  const refreshStatus = () => {
    const status = getNativeDeviceStatus();
    setDeviceStatus(status);
    if (status) {
      setTorchOn(status.torchOn);
      setMediaVolume(status.mediaVolumePercent);
    }
  };

  const runAction = (action: BridgeActionPayload) => {
    const res = executeNativeOrWebAction(action);
    notify(res.message, res.mode === 'unsupported' ? 'info' : 'success');
    logActivity(`Action: ${action.label}`, 'actions', `${action.type} (${res.mode})`);
    setPendingAction(null);
    if (res.mode === 'android-bridge') {
      setTimeout(refreshStatus, 200);
    }
  };

  const handleDownloadAndroidZip = async () => {
    setDownloadingApkZip(true);
    try {
      await downloadAuthorizedZip('/api/android/export', 'GOLU-AI-Android.zip');
      notify('Downloaded GOLU-AI-Android.zip project.', 'success');
      logActivity('Exported Android project', 'android', 'GOLU-AI-Android.zip');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to export Android project.', 'error');
    } finally {
      setDownloadingApkZip(false);
    }
  };

  const handleDownloadFullProjectZip = async () => {
    setDownloadingApkZip(true);
    try {
      await downloadAuthorizedZip('/api/project/export', 'Golu-AI-Full-Project.zip');
      notify('Downloaded Golu-AI-Full-Project.zip.', 'success');
      logActivity('Exported full project', 'export', 'Golu-AI-Full-Project.zip');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to export full project.', 'error');
    } finally {
      setDownloadingApkZip(false);
    }
  };

  const evaluateMath = (expr: string): number => {
    const tokens = expr.match(/(\d+(?:\.\d+)?|\.\d+|[+\-*/()%])/g) || [];
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];
    const parsePrimary = (): number => {
      const tok = peek();
      if (tok === '(') {
        consume();
        const v = parseExpr();
        if (consume() !== ')') throw new Error('Unmatched parenthesis');
        return v;
      }
      if (tok === '-') {
        consume();
        return -parsePrimary();
      }
      if (tok === '+') {
        consume();
        return parsePrimary();
      }
      const num = Number(consume());
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      return num;
    };
    const parseTerm = (): number => {
      let left = parsePrimary();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = consume();
        const right = parsePrimary();
        if (op === '*') left *= right;
        else if (op === '/') left /= right;
        else left %= right;
      }
      return left;
    };
    const parseExpr = (): number => {
      let left = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = consume();
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };
    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) throw new Error('Invalid expression');
    return result;
  };

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calcExpr.trim()) return;
    try {
      setCalcResult(String(evaluateMath(calcExpr)));
    } catch {
      setCalcResult('Invalid expression');
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Apps &amp; Actions
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Launch supported web apps directly or route native actions through the Android WebView bridge.
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
          <Smartphone className="w-4 h-4" />
          Android Bridge: {bridgeActive ? 'Connected' : 'Browser mode'}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {APP_ACTIONS.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => (item.type === 'OPEN_APP' ? setPendingAction(item) : runAction(item))}
            className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] hover:border-violet-400/50 p-4 flex items-center justify-between gap-3 transition-colors"
          >
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">{item.label}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.description}</div>
            </div>
            {item.url ? (
              <ExternalLink className="w-4 h-4 text-violet-500 shrink-0" />
            ) : (
              <Smartphone className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>
        ))}
      </div>

      {/* Confirmation dialog for native/sensitive action */}
      {pendingAction && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-amber-800 dark:text-amber-200">
            Confirm action: <strong>{pendingAction.label}</strong> ({pendingAction.androidPackage})
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="px-3 py-1.5 rounded-lg text-xs border border-amber-500/30"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => runAction(pendingAction)}
              className="px-3 py-1.5 rounded-lg text-xs bg-amber-500 text-slate-950 font-medium"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* Custom URL + Calculator + Notification Test */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customUrl.trim()) return;
            const formatted = /^https?:\/\//i.test(customUrl.trim())
              ? customUrl.trim()
              : `https://${customUrl.trim()}`;
            runAction({ type: 'OPEN_URL', label: formatted, url: formatted });
            setCustomUrl('');
          }}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Open URL Action</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
            />
            <button type="submit" className="min-h-[42px] px-4 rounded-xl bg-violet-600 text-white text-sm font-medium">
              Open
            </button>
          </div>
        </form>

        <form
          onSubmit={handleCalculate}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Quick Calculator Tool</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={calcExpr}
              onChange={(e) => setCalcExpr(e.target.value)}
              placeholder="e.g. (250 * 1.18) + 45"
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm font-mono"
            />
            <button type="submit" className="min-h-[42px] px-4 rounded-xl bg-violet-600 text-white text-sm font-medium">
              Calculate
            </button>
          </div>
          {calcResult && (
            <p className="text-sm font-mono text-violet-500 tabular-nums">= {calcResult}</p>
          )}
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Native Android Device Controls
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Works live inside the Golu AI Android APK via <code className="font-mono">window.GoluNativeBridge</code>.
            </p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {deviceStatus
              ? `Battery ${deviceStatus.batteryPercent}%${deviceStatus.isCharging ? ' (charging)' : ''} · Android ${deviceStatus.androidVersion}`
              : bridgeActive
                ? 'APK connected'
                : 'Preview mode (browser)'}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => {
              const next = !torchOn;
              setTorchOn(next);
              runAction({ type: 'TOGGLE_TORCH', label: next ? 'Flashlight On' : 'Flashlight Off', enabled: next });
            }}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-violet-400/50 px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Flashlight className="w-3.5 h-3.5 text-violet-500" />
            {torchOn ? 'Torch On' : 'Flashlight'}
          </button>
          <button
            type="button"
            onClick={() => runAction({ type: 'OPEN_DEVICE_SETTING', label: 'Wi-Fi Settings', setting: 'wifi' })}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-violet-400/50 px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Wifi className="w-3.5 h-3.5 text-violet-500" />
            Wi-Fi
          </button>
          <button
            type="button"
            onClick={() => runAction({ type: 'OPEN_DEVICE_SETTING', label: 'Bluetooth Settings', setting: 'bluetooth' })}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-violet-400/50 px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Bluetooth className="w-3.5 h-3.5 text-violet-500" />
            Bluetooth
          </button>
          <button
            type="button"
            onClick={() => runAction({ type: 'OPEN_DEVICE_SETTING', label: 'Display Settings', setting: 'display' })}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-violet-400/50 px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Sun className="w-3.5 h-3.5 text-violet-500" />
            Display
          </button>
          <button
            type="button"
            onClick={() => runAction({ type: 'OPEN_DEVICE_SETTING', label: 'Battery Settings', setting: 'battery' })}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-violet-400/50 px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <BatteryCharging className="w-3.5 h-3.5 text-violet-500" />
            Battery
          </button>
          <button
            type="button"
            onClick={() => setPendingAction({ type: 'SET_ALARM', label: 'Set Alarm (7:00 AM)', hour: 7, minute: 0, message: `${assistantName} Alarm` })}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-violet-400/50 px-3 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <AlarmClock className="w-3.5 h-3.5 text-violet-500" />
            Set Alarm
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="range"
            min="0"
            max="100"
            value={mediaVolume}
            onChange={(e) => setMediaVolume(Number(e.target.value))}
            aria-label="Media volume"
            className="flex-1 min-w-[140px] accent-violet-600"
          />
          <span className="text-xs font-mono text-slate-500 tabular-nums w-10 text-right">{mediaVolume}%</span>
          <button
            type="button"
            onClick={() => runAction({ type: 'SET_VOLUME', label: `Set Media Volume (${mediaVolume}%)`, stream: 'media', volumePercent: mediaVolume })}
            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium"
          >
            Apply
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!shareText.trim()) return;
              runAction({ type: 'SHARE_TEXT', label: 'Share Text', message: shareText.trim() });
              setShareText('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={shareText}
              onChange={(e) => setShareText(e.target.value)}
              placeholder="Text to share..."
              className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-xs"
            />
            <button type="submit" className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!dialNumber.trim()) return;
              setPendingAction({ type: 'OPEN_DIALER', label: `Open Dialer (${dialNumber.trim()})`, phoneNumber: dialNumber.trim() });
            }}
            className="flex gap-2"
          >
            <input
              type="tel"
              value={dialNumber}
              onChange={(e) => setDialNumber(e.target.value)}
              placeholder="Phone number for dialer..."
              className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-xs"
            />
            <button type="submit" className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              Dialer
            </button>
          </form>
        </div>
      </div>

      {/* Android APK Project Download & Build Guide */}
      <div className="rounded-2xl border border-violet-500/25 bg-violet-500/[0.06] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Golu AI Native Android APK Project
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            This cloud web environment does not include the Android SDK to compile a binary <code className="font-mono">.apk</code> directly. Download the complete Kotlin + Gradle Android project (<code className="font-mono">android/</code>) with GitHub Actions auto-build (<code className="font-mono">build-android-apk.yml</code>) to build and install <strong>Golu AI</strong> on your phone.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={downloadingApkZip}
            onClick={handleDownloadFullProjectZip}
            className="min-h-[42px] px-4 rounded-xl text-white text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
          >
            {downloadingApkZip ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Download Full Project (.zip)
          </button>
          <button
            type="button"
            disabled={downloadingApkZip}
            onClick={handleDownloadAndroidZip}
            className="min-h-[42px] px-4 rounded-xl border border-violet-400/35 text-xs font-medium inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            Android Project (.zip)
          </button>
          <button
            type="button"
            onClick={() => pushNotification('Test Reminder', `${assistantName} notifications are working.`)}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Bell className="w-3.5 h-3.5" />
            Test Alert
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- WEB SEARCH ----------------
export function WebSearchView() {
  const { searchHistory, saveSearchHistory, deleteSearchHistory, notify } = useApp();
  const [queryText, setQueryText] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    query: string;
    summary: string;
    sources: Array<{ url: string; title?: string }>;
  } | null>(null);

  const runSearch = async (q: string, f?: string) => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const data = await apiFetch<{
        query: string;
        summary: string;
        sources: Array<{ url: string; title?: string }>;
      }>('/api/search', {
        method: 'POST',
        body: JSON.stringify({ query: q.trim(), followUp: f?.trim() || undefined }),
      });
      setResult(data);
      if (!f) await saveSearchHistory(data.query, data.summary, data.sources);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Web search failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">Web Search</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Live Google Search grounding with cited source links and follow-up Q&amp;A.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(queryText);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search current news, tutorials, docs, or facts..."
            className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] pl-10 pr-4 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !queryText.trim()}
          className="min-h-[46px] px-5 rounded-xl text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Search'}
        </button>
      </form>

      {result && (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{result.query}</h2>
          <div className="md-prose text-sm text-slate-700 dark:text-slate-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.summary}</ReactMarkdown>
          </div>

          {result.sources.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2">
              <div className="text-xs font-semibold text-slate-500">Sources</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {result.sources.map((s, idx) => (
                  <a
                    key={s.url + idx}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2 text-xs text-violet-600 dark:text-violet-300 hover:border-violet-400/50 flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{s.title || s.url}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(result.query, followUp);
              setFollowUp('');
            }}
            className="flex gap-2 pt-2"
          >
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              placeholder="Ask a follow-up question about these results..."
              className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-xs"
            />
            <button type="submit" disabled={busy} className="px-4 rounded-xl bg-violet-600 text-white text-xs font-medium">
              Ask
            </button>
          </form>
        </div>
      )}

      {searchHistory.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Search History</h2>
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] overflow-hidden">
            {searchHistory.map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setResult({ query: item.query, summary: item.summary || '', sources: item.sources || [] })
                  }
                  className="text-left min-w-0 flex-1"
                >
                  <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{item.query}</div>
                  <div className="text-xs text-slate-500 truncate">{item.sources?.length ?? 0} sources</div>
                </button>
                <button
                  type="button"
                  onClick={() => deleteSearchHistory(item.id)}
                  aria-label="Delete search"
                  className="p-1.5 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- FILES & IMAGE ANALYSIS ----------------
export function FilesView() {
  const { uploadedFiles, saveUploadedFile, deleteUploadedFile, notify } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState('Summarize this file, read any visible text, and highlight key insights or errors.');
  const [busy, setBusy] = useState(false);
  const [latestResult, setLatestResult] = useState<{ name: string; analysis: string } | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      notify('File must be under 6MB.', 'error');
      return;
    }
    setBusy(true);
    try {
      let dataBase64: string | undefined;
      let textContent: string | undefined;
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        dataBase64 = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => {
            const s = String(r.result || '');
            resolve(s.includes(',') ? s.split(',')[1] : s);
          };
          r.readAsDataURL(file);
        });
      } else {
        textContent = (await file.text()).slice(0, 100000);
      }

      const res = await apiFetch<{ analysis: string }>('/api/analyze/file', {
        method: 'POST',
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || 'text/plain',
          prompt,
          dataBase64,
          textContent,
        }),
      });

      setLatestResult({ name: file.name, analysis: res.analysis });
      await saveUploadedFile({
        name: file.name,
        mimeType: file.type || 'text/plain',
        size: file.size,
        summary: res.analysis.slice(0, 3800),
        extractedText: textContent,
      });
      notify(`Analyzed ${file.name}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'File analysis failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
          Files &amp; Image Analysis
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Upload documents, screenshots, code files, or images for real AI reading, OCR, UI analysis, and summaries.
        </p>
      </div>

      <div className="rounded-3xl border border-dashed border-violet-400/50 bg-white dark:bg-[#0d0c1c] p-6 space-y-4">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept="image/*,.pdf,.txt,.md,.json,.js,.ts,.tsx,.py,.css,.html,.csv"
          onChange={handleUpload}
        />
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Analysis instruction</span>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="min-h-[46px] px-5 rounded-xl text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-60"
          style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
          {busy ? 'Analyzing…' : 'Upload & Analyze File or Image'}
        </button>
      </div>

      {latestResult && (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ImageIcon className="w-4 h-4 text-violet-500" />
            {latestResult.name}
          </div>
          <div className="md-prose text-sm text-slate-700 dark:text-slate-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{latestResult.analysis}</ReactMarkdown>
          </div>
        </div>
      )}

      <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] overflow-hidden">
        {uploadedFiles.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No analyzed files yet.</p>
        ) : (
          uploadedFiles.map((f) => (
            <div key={f.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setLatestResult({ name: f.name, analysis: f.summary || 'No summary saved.' })}
                className="text-left min-w-0 flex-1"
              >
                <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{f.name}</div>
                <div className="text-xs text-slate-500 truncate">
                  {f.mimeType} · {Math.round((f.size || 0) / 1024)} KB
                </div>
              </button>
              <button
                type="button"
                onClick={() => deleteUploadedFile(f.id)}
                aria-label="Delete file record"
                className="p-1.5 text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------- MEMORY ----------------
export function MemoryView() {
  const { memories, saveMemory, deleteMemory, clearAllMemories, profile, saveProfile, notify, assistantName } = useApp();
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('preference');
  const [editingId, setEditingId] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await saveMemory({ id: editingId || undefined, title, content, category, enabled: true });
    setTitle('');
    setContent('');
    setEditingId(null);
    notify('Memory saved.', 'success');
  };

  const filtered = memories.filter(
    (m) =>
      m.title.toLowerCase().includes(search.toLowerCase()) ||
      m.content.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">Memory</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Save user-approved facts and preferences that {assistantName} uses naturally in conversations.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={profile?.memoryEnabled ?? true}
              onChange={(e) => saveProfile({ memoryEnabled: e.target.checked })}
              className="rounded accent-violet-600"
            />
            Use memory
          </label>
          {memories.length > 0 && (
            <button
              type="button"
              onClick={clearAllMemories}
              className="text-xs text-rose-500 hover:underline"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g. Favorite language)"
            className="sm:col-span-2 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
          >
            <option value="preference">Preference</option>
            <option value="personal">Personal</option>
            <option value="project">Project</option>
            <option value="instruction">Instruction</option>
            <option value="style">Style</option>
          </select>
        </div>
        <textarea
          rows={2}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="What should your assistant remember?"
          className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 p-3 text-sm"
        />
        <div className="flex justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
                setContent('');
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5"
            style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {editingId ? 'Update Memory' : 'Add Memory'}
          </button>
        </div>
      </form>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search memories..."
        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] px-3.5 text-sm"
      />

      <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No memories saved yet.</p>
        ) : (
          filtered.map((m) => (
            <div key={m.id} className="p-4 flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-sm text-slate-900 dark:text-white">{m.title}</span>
                  <span>· {m.category}</span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{m.content}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="checkbox"
                  checked={m.enabled}
                  onChange={() => saveMemory({ ...m, enabled: !m.enabled })}
                  aria-label="Toggle memory item"
                  className="accent-violet-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(m.id);
                    setTitle(m.title);
                    setContent(m.content);
                    setCategory(m.category);
                  }}
                  aria-label="Edit memory"
                  className="p-1.5 text-slate-400 hover:text-violet-400"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteMemory(m.id)}
                  aria-label="Delete memory"
                  className="p-1.5 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------- PROJECTS ----------------
export function ProjectsView() {
  const {
    projects,
    createProject,
    updateProject,
    deleteProject,
    setActiveProjectId,
    createConversation,
    setRoute,
    notify,
  } = useApp();
  const [name, setName] = useState('');
  const [type, setType] = useState<ProjectType>('website');
  const [description, setDescription] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await createProject({ name, type, description, instructions: '', notes: '' });
    setName('');
    setDescription('');
    notify('Project created.', 'success');
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">Projects</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Dedicated workspaces connecting chat context, coding files, notes, and instructions.
        </p>
      </div>

      <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name"
            className="sm:col-span-2 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ProjectType)}
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
          >
            <option value="android">Android App</option>
            <option value="website">Website</option>
            <option value="ai-assistant">AI Assistant</option>
            <option value="coding">Coding Project</option>
            <option value="youtube">YouTube Project</option>
            <option value="study">Study Project</option>
            <option value="custom">Custom Project</option>
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description..."
            className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
          />
          <button
            type="submit"
            className="min-h-[42px] px-5 rounded-xl text-white text-sm font-medium inline-flex items-center justify-center gap-1.5"
            style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
          >
            <Plus className="w-4 h-4" />
            Create
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {projects.length === 0 ? (
          <p className="text-sm text-slate-500">No projects yet. Create one above.</p>
        ) : (
          projects.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderKanban className="w-5 h-5 text-violet-500 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                      {p.name}
                    </h2>
                    <p className="text-xs text-slate-500">{p.type}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteProject(p.id)}
                  aria-label="Delete project"
                  className="p-1.5 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {p.description && <p className="text-xs text-slate-500 dark:text-slate-400">{p.description}</p>}
              <textarea
                rows={2}
                defaultValue={p.notes || ''}
                onBlur={(e) => updateProject(p.id, { notes: e.target.value })}
                placeholder="Project notes (auto-saved on blur)..."
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 p-2.5 text-xs"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    setActiveProjectId(p.id);
                    await createConversation(`${p.name} chat`, p.id);
                    setRoute('chat');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Project Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveProjectId(p.id);
                    setRoute('code');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Open in Code
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------- TASKS & REMINDERS ----------------
export function TasksView() {
  const { tasks, saveTask, deleteTask, notify } = useApp();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [recurring, setRecurring] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none');

  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') {
      notify('Notifications not supported on this browser.', 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    notify(`Notification permission: ${perm}`, perm === 'granted' ? 'success' : 'info');
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveTask({ title, dueDate, recurring, completed: false, notes: '' });
    setTitle('');
    setDueDate('');
    setRecurring('none');
    notify('Task added.', 'success');
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Tasks &amp; Reminders
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track daily goals, due dates, and recurring reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={requestNotifPermission}
          className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5"
        >
          <Bell className="w-3.5 h-3.5" />
          Enable Browser Alerts
        </button>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-5 grid grid-cols-1 sm:grid-cols-12 gap-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task or reminder..."
          className="sm:col-span-6 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-sm"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="sm:col-span-3 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-xs"
        />
        <select
          value={recurring}
          onChange={(e) => setRecurring(e.target.value as typeof recurring)}
          className="sm:col-span-2 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2 text-xs"
        >
          <option value="none">One-time</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
        <button
          type="submit"
          className="sm:col-span-1 min-h-[42px] rounded-xl text-white font-medium text-sm flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>

      <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] overflow-hidden">
        {tasks.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">All clear — no tasks added yet.</p>
        ) : (
          tasks.map((task) => (
            <div key={task.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => saveTask({ ...task, completed: !task.completed })}
                className="flex items-center gap-3 text-left flex-1 min-w-0"
              >
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    task.completed
                      ? 'bg-violet-600 border-violet-600 text-white'
                      : 'border-slate-300 dark:border-white/25'
                  }`}
                >
                  {task.completed && <Check className="w-3.5 h-3.5" />}
                </span>
                <div className="min-w-0">
                  <div
                    className={`text-sm truncate ${
                      task.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white font-medium'
                    }`}
                  >
                    {task.title}
                  </div>
                  {(task.dueDate || (task.recurring && task.recurring !== 'none')) && (
                    <div className="text-[11px] text-slate-500 inline-flex items-center gap-1.5 mt-0.5 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {task.dueDate || 'No date'}
                      {task.recurring && task.recurring !== 'none' ? ` · ${task.recurring}` : ''}
                    </div>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => deleteTask(task.id)}
                aria-label="Delete task"
                className="p-1.5 text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
