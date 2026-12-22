import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  getDocs,
  serverTimestamp,
  orderBy,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, testConnection } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import {
  createDefaultProfile,
  DEFAULT_ASSISTANT_NAME,
  type ActivityLogItem,
  type ApiConfigItem,
  type AppRoute,
  type AssistantState,
  type Conversation,
  type MemoryItem,
  type NotificationItem,
  type ProjectItem,
  type SearchHistoryItem,
  type TaskItem,
  type UploadedFileItem,
  type UserProfile,
} from '../types/app';

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'error';
  text: string;
}

interface AppContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  profileLoading: boolean;
  assistantName: string;
  assistantState: AssistantState;
  setAssistantState: (state: AssistantState) => void;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  pendingChatPrompt: string | null;
  setPendingChatPrompt: (prompt: string | null) => void;
  settingsSubpage: string | null;
  setSettingsSubpage: (page: string | null) => void;
  autoStartLive: boolean;
  setAutoStartLive: (start: boolean) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  conversations: Conversation[];
  memories: MemoryItem[];
  projects: ProjectItem[];
  tasks: TaskItem[];
  apiConfigs: Record<string, ApiConfigItem>;
  uploadedFiles: UploadedFileItem[];
  searchHistory: SearchHistoryItem[];
  notifications: NotificationItem[];
  activityLogs: ActivityLogItem[];
  serverKeyStatus: Record<string, boolean>;
  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  saveProfile: (partial: Partial<UserProfile>) => Promise<void>;
  resetAssistantName: () => Promise<void>;
  refreshServiceStatus: () => Promise<void>;
  logActivity: (action: string, category: string, details?: string) => Promise<void>;
  pushNotification: (title: string, body: string) => Promise<void>;
  createConversation: (title?: string, projectId?: string) => Promise<string>;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  saveMemory: (item: Omit<MemoryItem, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;
  clearAllMemories: () => Promise<void>;
  createProject: (item: Omit<ProjectItem, 'id' | 'ownerId'>) => Promise<string>;
  updateProject: (id: string, partial: Partial<ProjectItem>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  saveTask: (item: Omit<TaskItem, 'id' | 'ownerId'> & { id?: string }) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  saveApiConfig: (serviceId: string, partial: Partial<ApiConfigItem>) => Promise<void>;
  saveUploadedFile: (item: Omit<UploadedFileItem, 'id' | 'ownerId'>) => Promise<string>;
  deleteUploadedFile: (id: string) => Promise<void>;
  saveSearchHistory: (q: string, summary: string, sources: Array<{ url: string; title?: string }>) => Promise<void>;
  deleteSearchHistory: (id: string) => Promise<void>;
  clearAllConversations: () => Promise<void>;
  exportAllData: () => Record<string, unknown>;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [route, setRoute] = useState<AppRoute>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [settingsSubpage, setSettingsSubpage] = useState<string | null>(null);
  const [autoStartLive, setAutoStartLive] = useState(false);
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [apiConfigs, setApiConfigs] = useState<Record<string, ApiConfigItem>>({});
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [serverKeyStatus, setServerKeyStatus] = useState<Record<string, boolean>>({});
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toastCounter = useRef(0);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `toast_${++toastCounter.current}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Boot Firestore connectivity check
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setConversations([]);
        setMemories([]);
        setProjects([]);
        setTasks([]);
        setApiConfigs({});
        setUploadedFiles([]);
        setSearchHistory([]);
        setNotifications([]);
        setActivityLogs([]);
        setActiveConversationId(null);
        setActiveProjectId(null);
      }
    });
    return unsub;
  }, []);

  // Apply theme, accent, glow, and animation intensity to DOM + document title
  const assistantName = profile?.assistantName?.trim() || DEFAULT_ASSISTANT_NAME;

  useEffect(() => {
    document.title = `${assistantName} AI — Companion & Personal Assistant`;
  }, [assistantName]);

  useEffect(() => {
    const root = document.documentElement;
    const theme = profile?.theme || 'dark';
    const isDark =
      theme === 'dark' ||
      (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', isDark);
    root.classList.toggle('reduce-motion', Boolean(profile?.reduceMotion));
    root.setAttribute('data-accent', profile?.accentColor || 'violet');
    root.style.setProperty('--glow-strength', String((profile?.glowIntensity ?? 75) / 100));
    root.style.setProperty('--anim-speed', String(Math.max(0.25, (profile?.animationIntensity ?? 75) / 75)));
  }, [profile?.theme, profile?.accentColor, profile?.glowIntensity, profile?.animationIntensity, profile?.reduceMotion]);

  const refreshServiceStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const data = await apiFetch<{ configured: Record<string, boolean> }>('/api/services/status');
      setServerKeyStatus(data.configured || {});
    } catch {
      // Soft fail — UI will display untested/unconfigured state cleanly
    }
  }, []);

  // Load or initialize profile and subscribe to user-scoped collections
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    let active = true;

    async function bootProfile() {
      setProfileLoading(true);
      const profilePath = `users/${uid}/profile`;
      const ref = doc(db, profilePath, 'main');
      try {
        const snap = await getDoc(ref);
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile({ ...createDefaultProfile(uid, user?.displayName || ''), ...data });
        } else {
          const initial = createDefaultProfile(uid, user?.displayName || '');
          const payload = {
            ...initial,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          await setDoc(ref, payload);
          if (active) setProfile(payload);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, profilePath);
      } finally {
        if (active) setProfileLoading(false);
      }
    }

    bootProfile();
    refreshServiceStatus();

    const unsubs: Array<() => void> = [];

    // Profile real-time sync (so custom name updates everywhere instantaneously)
    unsubs.push(
      onSnapshot(
        doc(db, `users/${uid}/profile`, 'main'),
        (snap) => {
          if (snap.exists()) {
            setProfile({
              ...createDefaultProfile(uid, user?.displayName || ''),
              ...(snap.data() as UserProfile),
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/profile/main`),
      ),
    );

    const watchCollection = <T,>(
      subPath: string,
      maxDocs: number,
      setter: (items: T[]) => void,
      orderField = 'updatedAt',
    ) => {
      const colPath = `users/${uid}/${subPath}`;
      const q = query(
        collection(db, colPath),
        where('ownerId', '==', uid),
        orderBy(orderField, 'desc'),
        limit(maxDocs),
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T));
          },
          (err) => {
            console.warn(`Listener error on ${colPath}:`, err);
            // Fallback without orderBy in case composite index is still initializing
            const fallbackQ = query(collection(db, colPath), where('ownerId', '==', uid), limit(maxDocs));
            onSnapshot(
              fallbackQ,
              (fsnap) => {
                setter(fsnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T));
              },
              (err2) => handleFirestoreError(err2, OperationType.LIST, colPath),
            );
          },
        ),
      );
    };

    watchCollection<Conversation>('conversations', 40, setConversations, 'updatedAt');
    watchCollection<MemoryItem>('memories', 80, setMemories, 'updatedAt');
    watchCollection<ProjectItem>('projects', 40, setProjects, 'updatedAt');
    watchCollection<TaskItem>('tasks', 80, setTasks, 'updatedAt');
    watchCollection<UploadedFileItem>('files', 40, setUploadedFiles, 'createdAt');
    watchCollection<SearchHistoryItem>('search_history', 30, setSearchHistory, 'createdAt');
    watchCollection<NotificationItem>('notifications', 30, setNotifications, 'createdAt');
    watchCollection<ActivityLogItem>('activity_logs', 40, setActivityLogs, 'createdAt');

    // API configs map
    const apiColPath = `users/${uid}/api_configs`;
    const apiQ = query(collection(db, apiColPath), where('ownerId', '==', uid), limit(30));
    unsubs.push(
      onSnapshot(
        apiQ,
        (snap) => {
          const map: Record<string, ApiConfigItem> = {};
          snap.docs.forEach((d) => {
            map[d.id] = d.data() as ApiConfigItem;
          });
          setApiConfigs(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, apiColPath),
      ),
    );

    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, user, refreshServiceStatus]);

  const logActivity = useCallback(
    async (action: string, category: string, details = '') => {
      if (!user) return;
      const logId = makeId('log');
      const colPath = `users/${user.uid}/activity_logs`;
      try {
        await setDoc(doc(db, colPath, logId), {
          ownerId: user.uid,
          action: action.slice(0, 100),
          category: category.slice(0, 40),
          details: details.slice(0, 500),
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Non-blocking audit log write
      }
    },
    [user],
  );

  const pushNotification = useCallback(
    async (title: string, body: string) => {
      if (!user) return;
      const id = makeId('notif');
      try {
        await setDoc(doc(db, `users/${user.uid}/notifications`, id), {
          ownerId: user.uid,
          title: title.slice(0, 120),
          body: body.slice(0, 500),
          read: false,
          createdAt: new Date().toISOString(),
        });
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`${assistantName} AI: ${title}`, { body });
        }
      } catch {
        // Non-blocking
      }
    },
    [user, assistantName],
  );

  const saveProfile = useCallback(
    async (partial: Partial<UserProfile>) => {
      if (!user) return;
      const current = profile || createDefaultProfile(user.uid, user.displayName || '');
      const next: UserProfile = {
        ...current,
        ...partial,
        ownerId: user.uid,
        assistantName: (partial.assistantName ?? current.assistantName).trim().slice(0, 40) || DEFAULT_ASSISTANT_NAME,
        userNickname: (partial.userNickname ?? current.userNickname).trim().slice(0, 40) || 'Jaan',
        updatedAt: new Date().toISOString(),
      };
      // Optimistic local state so name/theme change immediately everywhere
      setProfile(next);
      const path = `users/${user.uid}/profile/main`;
      try {
        await setDoc(doc(db, `users/${user.uid}/profile`, 'main'), next);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user, profile],
  );

  const resetAssistantName = useCallback(async () => {
    await saveProfile({ assistantName: DEFAULT_ASSISTANT_NAME });
    await logActivity('Reset assistant name', 'settings', `Restored default name: ${DEFAULT_ASSISTANT_NAME}`);
    notify(`Assistant name reset to ${DEFAULT_ASSISTANT_NAME}.`, 'success');
  }, [saveProfile, logActivity, notify]);

  const createConversation = useCallback(
    async (title = 'New conversation', projectId?: string) => {
      if (!user) throw new Error('Sign in required.');
      const id = makeId('conv');
      const now = new Date().toISOString();
      const payload: Record<string, unknown> = {
        ownerId: user.uid,
        title: title.slice(0, 120),
        provider: profile?.activeProvider || 'gemini',
        model: profile?.activeModel || 'gemini-helium',
        personalityMode: profile?.personalityMode || 'companion',
        lastMessagePreview: '',
        messageCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      if (projectId) payload.projectId = projectId;
      const path = `users/${user.uid}/conversations/${id}`;
      try {
        await setDoc(doc(db, `users/${user.uid}/conversations`, id), payload);
        setActiveConversationId(id);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, profile],
  );

  const renameConversation = useCallback(
    async (id: string, title: string) => {
      if (!user) return;
      const path = `users/${user.uid}/conversations/${id}`;
      try {
        await updateDoc(doc(db, `users/${user.uid}/conversations`, id), {
          title: title.trim().slice(0, 120) || 'Untitled',
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user],
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/conversations/${id}`;
      try {
        const msgsSnap = await getDocs(
          query(collection(db, `${path}/messages`), where('ownerId', '==', user.uid), limit(200)),
        );
        await Promise.all(msgsSnap.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(doc(db, `users/${user.uid}/conversations`, id));
        if (activeConversationId === id) setActiveConversationId(null);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, activeConversationId],
  );

  const saveMemory = useCallback(
    async (item: Omit<MemoryItem, 'id' | 'ownerId'> & { id?: string }) => {
      if (!user) return;
      const id = item.id || makeId('mem');
      const now = new Date().toISOString();
      const path = `users/${user.uid}/memories/${id}`;
      try {
        await setDoc(doc(db, `users/${user.uid}/memories`, id), {
          ownerId: user.uid,
          title: item.title.trim().slice(0, 100),
          content: item.content.trim().slice(0, 1000),
          category: item.category,
          enabled: item.enabled,
          createdAt: item.createdAt || now,
          updatedAt: now,
        });
        await logActivity(item.id ? 'Updated memory' : 'Saved memory', 'memory', item.title);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user, logActivity],
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/memories/${id}`;
      try {
        await deleteDoc(doc(db, `users/${user.uid}/memories`, id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user],
  );

  const clearAllMemories = useCallback(async () => {
    if (!user) return;
    await Promise.all(memories.map((m) => deleteDoc(doc(db, `users/${user.uid}/memories`, m.id))));
    await logActivity('Cleared all memory', 'memory', `Deleted ${memories.length} items`);
  }, [user, memories, logActivity]);

  const createProject = useCallback(
    async (item: Omit<ProjectItem, 'id' | 'ownerId'>) => {
      if (!user) throw new Error('Sign in required.');
      const id = makeId('proj');
      const now = new Date().toISOString();
      const path = `users/${user.uid}/projects/${id}`;
      try {
        await setDoc(doc(db, `users/${user.uid}/projects`, id), {
          ownerId: user.uid,
          name: item.name.trim().slice(0, 100),
          type: item.type,
          description: (item.description || '').slice(0, 500),
          instructions: (item.instructions || '').slice(0, 2000),
          notes: (item.notes || '').slice(0, 4000),
          createdAt: now,
          updatedAt: now,
        });
        await logActivity('Created project', 'projects', item.name);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, logActivity],
  );

  const updateProject = useCallback(
    async (id: string, partial: Partial<ProjectItem>) => {
      if (!user) return;
      const path = `users/${user.uid}/projects/${id}`;
      try {
        await updateDoc(doc(db, `users/${user.uid}/projects`, id), {
          ...partial,
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user],
  );

  const deleteProject = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/projects/${id}`;
      try {
        const filesSnap = await getDocs(
          query(collection(db, `${path}/files`), where('ownerId', '==', user.uid), limit(100)),
        );
        await Promise.all(filesSnap.docs.map((d) => deleteDoc(d.ref)));
        await deleteDoc(doc(db, `users/${user.uid}/projects`, id));
        if (activeProjectId === id) setActiveProjectId(null);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, activeProjectId],
  );

  const saveTask = useCallback(
    async (item: Omit<TaskItem, 'id' | 'ownerId'> & { id?: string }) => {
      if (!user) return;
      const id = item.id || makeId('task');
      const now = new Date().toISOString();
      const path = `users/${user.uid}/tasks/${id}`;
      try {
        await setDoc(doc(db, `users/${user.uid}/tasks`, id), {
          ownerId: user.uid,
          title: item.title.trim().slice(0, 160),
          notes: (item.notes || '').slice(0, 1000),
          projectId: item.projectId || '',
          dueDate: item.dueDate || '',
          recurring: item.recurring || 'none',
          completed: item.completed,
          createdAt: item.createdAt || now,
          updatedAt: now,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/tasks/${id}`;
      try {
        await deleteDoc(doc(db, `users/${user.uid}/tasks`, id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user],
  );

  const saveApiConfig = useCallback(
    async (serviceId: string, partial: Partial<ApiConfigItem>) => {
      if (!user) return;
      const existing = apiConfigs[serviceId];
      const payload: ApiConfigItem = {
        ownerId: user.uid,
        serviceId,
        enabled: partial.enabled ?? existing?.enabled ?? true,
        name: partial.name ?? existing?.name ?? serviceId,
        model: partial.model ?? existing?.model ?? '',
        baseUrl: partial.baseUrl ?? existing?.baseUrl ?? '',
        voiceId: partial.voiceId ?? existing?.voiceId ?? '',
        language: partial.language ?? existing?.language ?? 'en',
        stability: partial.stability ?? existing?.stability ?? 0.5,
        similarity: partial.similarity ?? existing?.similarity ?? 0.75,
        style: partial.style ?? existing?.style ?? 0.2,
        speed: partial.speed ?? existing?.speed ?? 1.0,
        lastTestStatus: partial.lastTestStatus ?? existing?.lastTestStatus ?? 'untested',
        lastTestMessage: (partial.lastTestMessage ?? existing?.lastTestMessage ?? '').slice(0, 300),
        updatedAt: new Date().toISOString(),
      };
      const path = `users/${user.uid}/api_configs/${serviceId}`;
      try {
        await setDoc(doc(db, `users/${user.uid}/api_configs`, serviceId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user, apiConfigs],
  );

  const saveUploadedFile = useCallback(
    async (item: Omit<UploadedFileItem, 'id' | 'ownerId'>) => {
      if (!user) throw new Error('Sign in required.');
      const id = makeId('file');
      const path = `users/${user.uid}/files/${id}`;
      try {
        await setDoc(doc(db, `users/${user.uid}/files`, id), {
          ownerId: user.uid,
          name: item.name.slice(0, 160),
          mimeType: item.mimeType.slice(0, 120),
          size: item.size ?? 0,
          summary: (item.summary || '').slice(0, 4000),
          extractedText: (item.extractedText || '').slice(0, 120000),
          createdAt: new Date().toISOString(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user],
  );

  const deleteUploadedFile = useCallback(
    async (id: string) => {
      if (!user) return;
      await deleteDoc(doc(db, `users/${user.uid}/files`, id));
    },
    [user],
  );

  const saveSearchHistory = useCallback(
    async (qText: string, summary: string, sources: Array<{ url: string; title?: string }>) => {
      if (!user) return;
      const id = makeId('srch');
      try {
        await setDoc(doc(db, `users/${user.uid}/search_history`, id), {
          ownerId: user.uid,
          query: qText.slice(0, 300),
          summary: summary.slice(0, 12000),
          sources: sources.slice(0, 20),
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Non-blocking
      }
    },
    [user],
  );

  const deleteSearchHistory = useCallback(
    async (id: string) => {
      if (!user) return;
      await deleteDoc(doc(db, `users/${user.uid}/search_history`, id));
    },
    [user],
  );

  const clearAllConversations = useCallback(async () => {
    if (!user) return;
    await Promise.all(conversations.map((c) => deleteConversation(c.id)));
    await logActivity('Cleared all chats', 'privacy', `Deleted ${conversations.length} conversations`);
  }, [user, conversations, deleteConversation, logActivity]);

  const exportAllData = useCallback(
    () => ({
      exportedAt: new Date().toISOString(),
      assistantName,
      profile,
      conversations,
      memories,
      projects,
      tasks,
      files: uploadedFiles.map(({ extractedText: _t, ...rest }) => rest),
      searchHistory,
      activityLogs,
    }),
    [assistantName, profile, conversations, memories, projects, tasks, uploadedFiles, searchHistory, activityLogs],
  );

  // Suppress unused import warning
  void serverTimestamp;

  return (
    <AppContext.Provider
      value={{
        user,
        authReady,
        profile,
        profileLoading,
        assistantName,
        assistantState,
        setAssistantState,
        route,
        setRoute,
        mobileMenuOpen,
        setMobileMenuOpen,
        pendingChatPrompt,
        setPendingChatPrompt,
        settingsSubpage,
        setSettingsSubpage,
        autoStartLive,
        setAutoStartLive,
        activeConversationId,
        setActiveConversationId,
        activeProjectId,
        setActiveProjectId,
        conversations,
        memories,
        projects,
        tasks,
        apiConfigs,
        uploadedFiles,
        searchHistory,
        notifications,
        activityLogs,
        serverKeyStatus,
        toasts,
        notify,
        dismissToast,
        saveProfile,
        resetAssistantName,
        refreshServiceStatus,
        logActivity,
        pushNotification,
        createConversation,
        renameConversation,
        deleteConversation,
        saveMemory,
        deleteMemory,
        clearAllMemories,
        createProject,
        updateProject,
        deleteProject,
        saveTask,
        deleteTask,
        saveApiConfig,
        saveUploadedFile,
        deleteUploadedFile,
        saveSearchHistory,
        deleteSearchHistory,
        clearAllConversations,
        exportAllData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
