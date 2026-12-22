import React, { useEffect, useState, useMemo } from 'react';
import JSZip from 'jszip';
import {
  FileCode2,
  FolderPlus,
  Play,
  Trash2,
  Download,
  Wand2,
  Terminal,
  Eye,
  Save,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { collection, query, where, limit, onSnapshot, setDoc, deleteDoc, doc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { ProjectFile } from '../types/app';

const STARTER_FILES = [
  {
    path: 'index.js',
    name: 'index.js',
    language: 'javascript',
    content: `function greet(name) {\n  return "Hello from the sandbox, " + name + "!";\n}\n\nconsole.log(greet("Developer"));\nconsole.log("2 + 2 =", 2 + 2);\n`,
  },
  {
    path: 'index.html',
    name: 'index.html',
    language: 'html',
    content: `<!doctype html>\n<html>\n<head>\n  <meta charset="utf-8" />\n  <style>\n    body { font-family: system-ui, sans-serif; background: #0f0e21; color: #f8fafc; display: grid; place-items: center; min-height: 92vh; margin: 0; }\n    .card { padding: 28px; border-radius: 16px; border: 1px solid rgba(168,85,247,0.35); background: rgba(255,255,255,0.04); text-align: center; }\n    h1 { margin: 0 0 8px; font-size: 22px; }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <h1>Live Sandbox Preview</h1>\n    <p>Ask the AI Coding Agent to build or edit any file.</p>\n  </div>\n</body>\n</html>`,
  },
];

function inferLanguage(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (['ts', 'tsx'].includes(ext)) return 'typescript';
  if (['js', 'jsx', 'mjs'].includes(ext)) return 'javascript';
  if (ext === 'html') return 'html';
  if (ext === 'css') return 'css';
  if (ext === 'json') return 'json';
  if (ext === 'py') return 'python';
  if (ext === 'md') return 'markdown';
  return 'text';
}

function fileIdFromPath(path: string): string {
  return `f_${path.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90)}`;
}

export function CodingAgentView() {
  const { user, projects, activeProjectId, setActiveProjectId, createProject, notify, logActivity } = useApp();
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [editorText, setEditorText] = useState('');
  const [fileSearch, setFileSearch] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentBusy, setAgentBusy] = useState(false);
  const [runBusy, setRunBusy] = useState(false);
  const [agentPlan, setAgentPlan] = useState<string[]>([]);
  const [agentSummary, setAgentSummary] = useState('');
  const [logs, setLogs] = useState<Array<{ level: string; text: string }>>([]);
  const [lastError, setLastError] = useState('');
  const [rightTab, setRightTab] = useState<'terminal' | 'preview'>('terminal');

  const currentProjectId = activeProjectId || projects[0]?.id || null;

  // Watch project files
  useEffect(() => {
    if (!user || !currentProjectId) {
      setFiles([]);
      return;
    }
    const path = `users/${user.uid}/projects/${currentProjectId}/files`;
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as object) }) as ProjectFile)
          .sort((a, b) => a.path.localeCompare(b.path));
        setFiles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path),
    );
    return unsub;
  }, [user, currentProjectId]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || files[0] || null,
    [files, selectedFileId],
  );

  useEffect(() => {
    setEditorText(activeFile?.content ?? '');
  }, [activeFile?.id]);

  const ensureWorkspaceProject = async (): Promise<string> => {
    if (currentProjectId) return currentProjectId;
    const id = await createProject({
      name: 'Coding Sandbox',
      type: 'coding',
      description: 'AI Coding Agent workspace with isolated JS runner.',
    });
    setActiveProjectId(id);
    return id;
  };

  const handleInitStarter = async () => {
    if (!user) return;
    const projId = await ensureWorkspaceProject();
    const now = new Date().toISOString();
    const colPath = `users/${user.uid}/projects/${projId}/files`;
    for (const f of STARTER_FILES) {
      await setDoc(doc(db, colPath, fileIdFromPath(f.path)), {
        ownerId: user.uid,
        path: f.path,
        name: f.name,
        language: f.language,
        content: f.content,
        createdAt: now,
        updatedAt: now,
      });
    }
    notify('Starter files added.', 'success');
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newFileName.trim()) return;
    const projId = await ensureWorkspaceProject();
    const cleanPath = newFileName.trim().replace(/^\/+/, '');
    const id = fileIdFromPath(cleanPath);
    const now = new Date().toISOString();
    await setDoc(doc(db, `users/${user.uid}/projects/${projId}/files`, id), {
      ownerId: user.uid,
      path: cleanPath,
      name: cleanPath.split('/').pop() || cleanPath,
      language: inferLanguage(cleanPath),
      content: '',
      createdAt: now,
      updatedAt: now,
    });
    setSelectedFileId(id);
    setNewFileName('');
  };

  const handleSaveFile = async () => {
    if (!user || !currentProjectId || !activeFile) return;
    await setDoc(doc(db, `users/${user.uid}/projects/${currentProjectId}/files`, activeFile.id), {
      ownerId: user.uid,
      path: activeFile.path,
      name: activeFile.name,
      language: activeFile.language || inferLanguage(activeFile.path),
      content: editorText,
      createdAt: activeFile.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    notify(`Saved ${activeFile.path}`, 'success');
  };

  const handleDeleteFile = async (file: ProjectFile) => {
    if (!user || !currentProjectId) return;
    await deleteDoc(doc(db, `users/${user.uid}/projects/${currentProjectId}/files`, file.id));
    if (selectedFileId === file.id) setSelectedFileId(null);
  };

  const runSandbox = async () => {
    if (!activeFile) return;
    if (activeFile.path.endsWith('.html')) {
      setRightTab('preview');
      return;
    }
    setRightTab('terminal');
    setRunBusy(true);
    setLastError('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        durationMs: number;
        logs: Array<{ level: string; text: string }>;
        returnValue?: string;
        error?: string;
      }>('/api/coding/run', {
        method: 'POST',
        body: JSON.stringify({ code: editorText, filename: activeFile.path }),
      });
      const nextLogs = [
        ...res.logs,
        ...(res.returnValue !== undefined ? [{ level: 'info', text: `→ ${res.returnValue}` }] : []),
        res.ok
          ? { level: 'info', text: `Finished cleanly in ${res.durationMs}ms.` }
          : { level: 'error', text: `Error: ${res.error}` },
      ];
      setLogs(nextLogs);
      if (!res.ok && res.error) setLastError(res.error);
      logActivity('Ran sandbox code', 'coding', activeFile.path);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed.';
      setLogs([{ level: 'error', text: msg }]);
      setLastError(msg);
    } finally {
      setRunBusy(false);
    }
  };

  const runAgent = async (customPrompt?: string) => {
    const prompt = (customPrompt ?? agentPrompt).trim();
    if (!prompt || !user) return;
    setAgentBusy(true);
    setAgentPlan([]);
    setAgentSummary('');
    try {
      const projId = await ensureWorkspaceProject();
      const result = await apiFetch<{
        plan: string[];
        summary: string;
        files: Array<{ path: string; action: 'create' | 'update'; content: string }>;
      }>('/api/coding/agent', {
        method: 'POST',
        body: JSON.stringify({
          prompt,
          files: files.map((f) => ({ path: f.path, content: f.id === activeFile?.id ? editorText : f.content })),
          lastError: lastError || undefined,
        }),
      });
      setAgentPlan(result.plan || []);
      setAgentSummary(result.summary || '');
      const now = new Date().toISOString();
      const colPath = `users/${user.uid}/projects/${projId}/files`;
      for (const file of result.files || []) {
        const cleanPath = file.path.replace(/^\/+/, '');
        const id = fileIdFromPath(cleanPath);
        await setDoc(doc(db, colPath, id), {
          ownerId: user.uid,
          path: cleanPath,
          name: cleanPath.split('/').pop() || cleanPath,
          language: inferLanguage(cleanPath),
          content: file.content,
          createdAt: now,
          updatedAt: now,
        });
        setSelectedFileId(id);
      }
      if (!customPrompt) setAgentPrompt('');
      logActivity('AI Coding Agent', 'coding', prompt.slice(0, 120));
      notify(`Updated ${result.files?.length ?? 0} file(s).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Coding agent failed.', 'error');
    } finally {
      setAgentBusy(false);
    }
  };

  const handleExportZip = async () => {
    const zip = new JSZip();
    for (const f of files) {
      zip.file(f.path, f.id === activeFile?.id ? editorText : f.content);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'golu-project.zip';
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported project ZIP.', 'success');
  };

  const htmlPreviewDoc =
    activeFile?.path.endsWith('.html')
      ? editorText
      : files.find((f) => f.path.endsWith('.html'))?.content || '';

  const filteredFiles = files.filter((f) =>
    f.path.toLowerCase().includes(fileSearch.trim().toLowerCase()),
  );

  return (
    <div className="space-y-4 pb-10">
      {/* Header & Agent Bar */}
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
              AI Coding Agent
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Plan, edit, preview, export ZIP, and run JavaScript in an isolated sandbox.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 0 && (
              <select
                value={currentProjectId || ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3 text-xs text-slate-900 dark:text-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleExportZip}
              disabled={files.length === 0}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export ZIP
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAgent();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={agentPrompt}
            onChange={(e) => setAgentPrompt(e.target.value)}
            placeholder='Describe what to build (e.g. "Create a responsive login page in index.html")'
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <button
            type="submit"
            disabled={agentBusy || !agentPrompt.trim()}
            className="min-h-[44px] px-5 rounded-xl text-white text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}
          >
            {agentBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            Run Agent
          </button>
        </form>

        {(agentPlan.length > 0 || agentSummary) && (
          <div className="rounded-2xl border border-violet-500/25 bg-violet-500/[0.06] p-3.5 text-xs space-y-2">
            {agentSummary && (
              <p className="font-medium text-slate-900 dark:text-white flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{agentSummary}</span>
              </p>
            )}
            {agentPlan.length > 0 && (
              <ol className="list-decimal list-inside text-slate-600 dark:text-slate-300 space-y-0.5">
                {agentPlan.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      {/* Main IDE Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
        {/* File Explorer */}
        <aside className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] p-3 flex flex-col gap-3">
          <form onSubmit={handleCreateFile} className="flex gap-1.5">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="New file (e.g. app.js)"
              className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              aria-label="Create file"
              className="p-2 rounded-lg bg-violet-600 text-white shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={fileSearch}
              onChange={(e) => setFileSearch(e.target.value)}
              placeholder="Filter files..."
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 pl-8 pr-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {filteredFiles.length === 0 ? (
              <div className="p-3 text-center space-y-2.5">
                <p className="text-xs text-slate-500">No files in workspace yet.</p>
                <button
                  type="button"
                  onClick={handleInitStarter}
                  className="text-xs font-medium text-violet-500 hover:underline"
                >
                  Load starter files
                </button>
              </div>
            ) : (
              filteredFiles.map((f) => (
                <div
                  key={f.id}
                  onClick={() => setSelectedFileId(f.id)}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer text-xs ${
                    activeFile?.id === f.id
                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-200 font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0 truncate">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{f.path}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete ${f.path}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteFile(f);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Code Editor */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
              {activeFile?.path || 'No file selected'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!activeFile}
                onClick={handleSaveFile}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Save className="w-3 h-3" />
                Save
              </button>
              <button
                type="button"
                disabled={!activeFile || runBusy}
                onClick={runSandbox}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40"
              >
                {runBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                Run
              </button>
            </div>
          </div>

          <textarea
            value={editorText}
            onChange={(e) => setEditorText(e.target.value)}
            disabled={!activeFile}
            spellCheck={false}
            placeholder="Select or create a file to start coding..."
            className="flex-1 min-h-[360px] w-full bg-[#0b0d14] text-slate-100 font-mono text-xs leading-relaxed p-4 focus:outline-none resize-none"
          />

          {activeFile && (
            <div className="px-3 py-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={agentBusy}
                onClick={() => runAgent(`Explain ${activeFile.path} concisely in comments or summary and improve readability.`)}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300 hover:text-violet-400"
              >
                Explain
              </button>
              <button
                type="button"
                disabled={agentBusy}
                onClick={() => runAgent(`Refactor ${activeFile.path} to be cleaner and more modular.`)}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300 hover:text-violet-400"
              >
                Refactor
              </button>
              {lastError && (
                <button
                  type="button"
                  disabled={agentBusy}
                  onClick={() => runAgent(`Fix this error in ${activeFile.path}: ${lastError}`)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 inline-flex items-center gap-1"
                >
                  <AlertCircle className="w-3 h-3" />
                  Auto-Fix Error
                </button>
              )}
            </div>
          )}
        </div>

        {/* Terminal & Preview */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0c1c] flex flex-col overflow-hidden">
          <div className="px-2 py-2 border-b border-slate-200 dark:border-white/10 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRightTab('terminal')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                rightTab === 'terminal'
                  ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                  : 'text-slate-500'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Console
            </button>
            <button
              type="button"
              onClick={() => setRightTab('preview')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                rightTab === 'preview'
                  ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                  : 'text-slate-500'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Preview
            </button>
          </div>

          {rightTab === 'terminal' ? (
            <div className="flex-1 min-h-[360px] bg-[#08090f] p-3.5 font-mono text-xs space-y-1.5 overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-slate-500">Click Run on a JavaScript file to execute it in the isolated VM sandbox.</p>
              ) : (
                logs.map((entry, idx) => (
                  <div
                    key={idx}
                    className={`whitespace-pre-wrap break-words ${
                      entry.level === 'error'
                        ? 'text-rose-400'
                        : entry.level === 'warn'
                          ? 'text-amber-400'
                          : entry.level === 'info'
                            ? 'text-emerald-400'
                            : 'text-slate-200'
                    }`}
                  >
                    {entry.text}
                  </div>
                ))
              )}
            </div>
          ) : htmlPreviewDoc ? (
            <iframe
              title="Sandbox HTML Preview"
              sandbox="allow-scripts"
              srcDoc={htmlPreviewDoc}
              className="flex-1 min-h-[360px] w-full bg-white"
            />
          ) : (
            <div className="flex-1 min-h-[360px] flex items-center justify-center p-6 text-center text-xs text-slate-500">
              Create or select an HTML file (like index.html) to render a live preview.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
