export type AppRoute =
  | 'home'
  | 'chat'
  | 'live'
  | 'history'
  | 'code'
  | 'apps'
  | 'search'
  | 'files'
  | 'memory'
  | 'projects'
  | 'tasks'
  | 'settings';

export type PersonalityMode = 'companion' | 'friendly' | 'professional' | 'coding' | 'study';
export type GreetingStyle = 'warm' | 'playful' | 'calm' | 'executive';
export type PreferredLanguage = 'en' | 'hi' | 'hinglish';
export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentColor = 'violet' | 'pink' | 'indigo' | 'rose' | 'cyan';
export type OrbStyle = 'lava' | 'luminous' | 'aura' | 'jarvis';
export type HomeCharacterMode = 'artwork' | 'orb';
export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'custom';
export type VoiceProviderId = 'gemini' | 'elevenlabs' | 'browser';
export type AssistantState = 'idle' | 'listening' | 'thinking' | 'speaking';

export const DEFAULT_ASSISTANT_NAME = 'Golu';
export const DEFAULT_USER_NICKNAME = 'Jaan';

export const HERO_BACKDROP_URL = '/src/assets/images/companion_hero_backdrop_1797961480050.jpg';
export const HOME_CHARACTER_BG_URL = '/assets/aistudio/1797964201483_27347acb.png';

export const AVATAR_PRESETS = [
  {
    id: 'luminous',
    label: 'Luminous Glass',
    url: '/src/assets/images/assistant_avatar_luminous_1797961479134.jpg',
    description: 'Swirling amethyst and rose-quartz ribbons',
  },
  {
    id: 'aura',
    label: 'Velvet Aurora',
    url: '/src/assets/images/assistant_avatar_aura_1797961478872.jpg',
    description: 'Warm smoked crystal with rose aurora',
  },
  {
    id: 'jarvis',
    label: 'Sapphire Core',
    url: '/src/assets/images/assistant_avatar_jarvis_1797961480199.jpg',
    description: 'Precision titanium and indigo prism rings',
  },
] as const;

export const PERSONALITY_OPTIONS: Array<{
  id: PersonalityMode;
  label: string;
  description: string;
}> = [
  {
    id: 'companion',
    label: 'Girlfriend / Companion',
    description: 'Caring, playful, emotionally expressive, supportive, and affectionate.',
  },
  {
    id: 'friendly',
    label: 'Friendly Assistant',
    description: 'Warm, upbeat, conversational everyday helper and confidant.',
  },
  {
    id: 'professional',
    label: 'Professional Assistant',
    description: 'Sharp, structured, executive Jarvis-style clarity and precision.',
  },
  {
    id: 'coding',
    label: 'Coding Assistant',
    description: 'Senior engineer focused on clean architecture, debugging, and shipping code.',
  },
  {
    id: 'study',
    label: 'Study Assistant',
    description: 'Patient tutor who simplifies complex concepts with examples and quizzes.',
  },
];

export const GEMINI_VOICE_OPTIONS = [
  { id: 'Zephyr', label: 'Zephyr (Warm & Natural)' },
  { id: 'Kore', label: 'Kore (Clear & Calm)' },
  { id: 'Puck', label: 'Puck (Playful & Expressive)' },
  { id: 'Charon', label: 'Charon (Deep & Steady)' },
  { id: 'Fenrir', label: 'Fenrir (Bold & Crisp)' },
];

export const ACCENT_OPTIONS: Array<{ id: AccentColor; label: string; swatch: string }> = [
  { id: 'violet', label: 'Violet', swatch: '#a855f7' },
  { id: 'pink', label: 'Neon Pink', swatch: '#ec4899' },
  { id: 'indigo', label: 'Indigo', swatch: '#6366f1' },
  { id: 'rose', label: 'Rose', swatch: '#f43f5e' },
  { id: 'cyan', label: 'Cyan', swatch: '#22d3ee' },
];

export const ORB_STYLE_OPTIONS: Array<{
  id: OrbStyle;
  label: string;
  description: string;
}> = [
  { id: 'lava', label: 'Lava', description: 'Molten obsidian with amber-crimson fissures and golden rim' },
  { id: 'luminous', label: 'Luminous Glass', description: 'Swirling amethyst and rose-quartz ribbons' },
  { id: 'aura', label: 'Velvet Aurora', description: 'Warm smoked crystal with rose aurora' },
  { id: 'jarvis', label: 'Sapphire Core', description: 'Precision titanium and indigo prism rings' },
];

export interface UserProfile {
  ownerId: string;
  userName: string;
  userNickname: string;
  assistantName: string;
  avatarId: string;
  personalityMode: PersonalityMode;
  customInstructions: string;
  greetingStyle: GreetingStyle;
  preferredLanguage: PreferredLanguage;
  theme: ThemeMode;
  accentColor: AccentColor;
  orbStyle?: OrbStyle;
  homeCharacter?: HomeCharacterMode;
  reduceMotion?: boolean;
  glowIntensity: number;
  animationIntensity: number;
  memoryEnabled: boolean;
  activeProvider: AIProviderId;
  fallbackProvider: 'none' | AIProviderId;
  activeModel: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  responseLength: 'concise' | 'balanced' | 'detailed';
  voiceProvider: VoiceProviderId;
  geminiVoiceName: string;
  elevenLabsVoiceId: string;
  elevenLabsModelId: string;
  voiceSpeed: number;
  voiceVolume: number;
  autoSpeak: boolean;
  liveInterruptMode: boolean;
  liveAutoReconnect: boolean;
  liveInstructions: string;
  updatedAt?: string;
  createdAt?: string;
}

export function createDefaultProfile(ownerId: string, userName = ''): UserProfile {
  return {
    ownerId,
    userName,
    userNickname: DEFAULT_USER_NICKNAME,
    assistantName: DEFAULT_ASSISTANT_NAME,
    avatarId: 'luminous',
    personalityMode: 'companion',
    customInstructions: '',
    greetingStyle: 'warm',
    preferredLanguage: 'hinglish',
    theme: 'dark',
    accentColor: 'violet',
    orbStyle: 'lava',
    homeCharacter: 'artwork',
    reduceMotion: false,
    glowIntensity: 75,
    animationIntensity: 75,
    memoryEnabled: true,
    activeProvider: 'gemini',
    fallbackProvider: 'none',
    activeModel: 'gemini-helium',
    thinkingLevel: 'medium',
    responseLength: 'balanced',
    voiceProvider: 'gemini',
    geminiVoiceName: 'Kore',
    elevenLabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
    elevenLabsModelId: 'eleven_multilingual_v2',
    voiceSpeed: 1.0,
    voiceVolume: 0.9,
    autoSpeak: false,
    liveInterruptMode: true,
    liveAutoReconnect: true,
    liveInstructions: '',
  };
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  projectId?: string;
  provider?: string;
  model?: string;
  personalityMode?: string;
  lastMessagePreview?: string;
  messageCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider?: string;
  model?: string;
  sources?: SourceCitation[];
  attachmentNames?: string[];
  toolEvents?: Array<{ name: string; status: string }>;
  createdAt?: string;
  updatedAt?: string;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  category: 'preference' | 'personal' | 'project' | 'instruction' | 'style';
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type ProjectType =
  | 'android'
  | 'website'
  | 'ai-assistant'
  | 'coding'
  | 'youtube'
  | 'study'
  | 'custom';

export interface ProjectItem {
  id: string;
  ownerId: string;
  name: string;
  type: ProjectType;
  description?: string;
  instructions?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectFile {
  id: string;
  ownerId: string;
  path: string;
  name: string;
  language?: string;
  content: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TaskItem {
  id: string;
  ownerId: string;
  title: string;
  notes?: string;
  projectId?: string;
  dueDate?: string;
  recurring?: 'none' | 'daily' | 'weekly' | 'monthly';
  completed: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiConfigItem {
  serviceId: string;
  ownerId: string;
  name?: string;
  enabled: boolean;
  model?: string;
  baseUrl?: string;
  voiceId?: string;
  language?: string;
  stability?: number;
  similarity?: number;
  style?: number;
  speed?: number;
  lastTestStatus?: 'untested' | 'ok' | 'error' | 'missing_key';
  lastTestMessage?: string;
  updatedAt?: string;
}

export interface UploadedFileItem {
  id: string;
  ownerId: string;
  name: string;
  mimeType: string;
  size?: number;
  summary?: string;
  extractedText?: string;
  createdAt?: string;
}

export interface SearchHistoryItem {
  id: string;
  ownerId: string;
  query: string;
  summary?: string;
  sources?: SourceCitation[];
  createdAt?: string;
}

export interface NotificationItem {
  id: string;
  ownerId: string;
  title: string;
  body?: string;
  read: boolean;
  createdAt?: string;
}

export interface ActivityLogItem {
  id: string;
  ownerId: string;
  action: string;
  category: string;
  details?: string;
  createdAt?: string;
}

export const SERVICE_CATALOG = [
  {
    id: 'gemini',
    name: 'Gemini AI',
    category: 'AI Providers',
    envHint: 'GEMINI_API_KEY',
    defaultModel: 'gemini-helium',
    description: 'Primary chat, vision, coding agent, and Google Search grounding.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    category: 'AI Providers',
    envHint: 'OPENAI_API_KEY',
    defaultModel: 'gpt-4o-mini',
    description: 'Optional GPT provider adapter routed through the secure backend proxy.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    category: 'AI Providers',
    envHint: 'ANTHROPIC_API_KEY',
    defaultModel: 'claude-3-5-sonnet-latest',
    description: 'Optional Claude adapter routed through the secure backend proxy.',
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible API',
    category: 'AI Providers',
    envHint: 'CUSTOM_OPENAI_API_KEY + CUSTOM_OPENAI_BASE_URL',
    defaultModel: 'default',
    description: 'Connect OpenRouter, Groq, Together, or any OpenAI-compatible endpoint.',
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    category: 'Voice & Audio',
    envHint: 'ELEVENLABS_API_KEY',
    defaultModel: 'eleven_multilingual_v2',
    description: 'High-expressiveness neural TTS playback with custom voice parameters.',
  },
  {
    id: 'tts-gemini',
    name: 'Text-to-Speech (Gemini)',
    category: 'Voice & Audio',
    envHint: 'GEMINI_API_KEY',
    defaultModel: 'gemini-3.8-flash-lite-tts',
    description: 'Built-in low-latency neural voice output.',
  },
  {
    id: 'gemini-live',
    name: 'Speech-to-Text & Live Voice',
    category: 'Voice & Audio',
    envHint: 'GEMINI_API_KEY',
    defaultModel: 'gemini-4-live',
    description: 'Full-duplex real-time voice conversation with interruption support.',
  },
  {
    id: 'web-search',
    name: 'Web Search Grounding',
    category: 'Tools & Knowledge',
    envHint: 'GEMINI_API_KEY / WEB_SEARCH_API_KEY',
    defaultModel: 'google_search',
    description: 'Live web search returning cited source URLs.',
  },
  {
    id: 'image-analysis',
    name: 'Image Generation & Vision',
    category: 'Tools & Knowledge',
    envHint: 'GEMINI_API_KEY',
    defaultModel: 'gemini-helium',
    description: 'Screenshot analysis, OCR, UI critique, and error explanation.',
  },
  {
    id: 'maps',
    name: 'Maps Integration',
    category: 'Tools & Knowledge',
    envHint: 'GOOGLE_MAPS_API_KEY',
    defaultModel: 'maps-links',
    description: 'Deep links and location launcher actions.',
  },
  {
    id: 'firebase',
    name: 'Firebase Auth & Firestore',
    category: 'Infrastructure',
    envHint: 'firebase-applet-config.json',
    defaultModel: 'firestore-enterprise',
    description: 'Cloud persistence for profiles, chats, memory, projects, and tasks.',
  },
  {
    id: 'storage',
    name: 'Cloud Storage',
    category: 'Infrastructure',
    envHint: 'STORAGE_BUCKET_URL',
    defaultModel: 'bucket',
    description: 'Optional external object storage for large media assets.',
  },
  {
    id: 'sandbox',
    name: 'Coding Sandbox',
    category: 'Infrastructure',
    envHint: 'Isolated Node VM (built-in)',
    defaultModel: 'vm-isolated',
    description: 'Executes JavaScript tests safely without filesystem or shell access.',
  },
  {
    id: 'analytics',
    name: 'Analytics',
    category: 'Infrastructure',
    envHint: 'ANALYTICS_WRITE_KEY',
    defaultModel: 'events',
    description: 'Optional usage telemetry export key.',
  },
] as const;

export function buildAssistantSystemPrompt(
  profile: UserProfile,
  memories: MemoryItem[],
  projectContext?: ProjectItem | null,
): string {
  const name = profile.assistantName?.trim() || DEFAULT_ASSISTANT_NAME;
  const nickname = profile.userNickname?.trim() || DEFAULT_USER_NICKNAME;

  const modeDirectives: Record<PersonalityMode, string> = {
    companion: `You are warm, caring, playful, emotionally expressive, supportive, and affectionate like a trusted romantic AI companion while remaining honest that you are an AI (never claim to be a biological human). Gently motivate ${nickname}, celebrate their wins, crack light jokes, and listen attentively.`,
    friendly: `You are a cheerful, friendly, conversational everyday AI assistant. Keep things approachable, encouraging, and practical.`,
    professional: `You are a crisp, capable, Jarvis-style personal executive assistant. Prioritize clarity, structured reasoning, and actionable next steps.`,
    coding: `You are an expert senior software engineer and coding partner. Write clean, modern, production-ready code, explain trade-offs concisely, and catch bugs proactively.`,
    study: `You are an encouraging, clear study tutor. Break down difficult topics step by step, use relatable analogies, and offer quick recall checks.`,
  };

  const langDirectives: Record<PreferredLanguage, string> = {
    en: 'Respond in natural, expressive English.',
    hi: 'Respond primarily in natural, conversational Hindi (Devanagari script or clear phrasing matching the user).',
    hinglish:
      'Match the user’s language seamlessly — comfortably speak warm Hinglish (Hindi written in English script mixed with English), Hindi, or English depending on how the user writes.',
  };

  const lengthDirectives = {
    concise: 'Keep responses brief, crisp, and easy to scan.',
    balanced: 'Keep responses balanced: warm and thorough without unnecessary fluff.',
    detailed: 'Provide rich, thorough explanations with examples and structured sections when helpful.',
  };

  const activeMemories = profile.memoryEnabled
    ? memories
        .filter((m) => m.enabled)
        .slice(0, 20)
        .map((m) => `- [${m.category}] ${m.title}: ${m.content}`)
        .join('\n')
    : '';

  return [
    `Your name is ${name}. Always refer to yourself as ${name} when asked your name or introducing yourself.`,
    `Address the user affectionately or naturally as "${nickname}" (without overusing it awkwardly in every sentence).`,
    modeDirectives[profile.personalityMode],
    langDirectives[profile.preferredLanguage],
    lengthDirectives[profile.responseLength],
    profile.customInstructions ? `Additional user instructions:\n${profile.customInstructions}` : '',
    activeMemories ? `Saved memories about ${nickname} (use naturally when relevant):\n${activeMemories}` : '',
    projectContext
      ? `Current project context: "${projectContext.name}" (${projectContext.type}). ${projectContext.description || ''} ${projectContext.instructions ? `Instructions: ${projectContext.instructions}` : ''}`
      : '',
    'Honesty & transparency rules: Never claim you are a real human being. Never fabricate web search results or fake executing native Android commands you did not execute.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function getGreetingText(profile: UserProfile): string {
  const nickname = profile.userNickname?.trim() || DEFAULT_USER_NICKNAME;
  const hour = new Date().getHours();
  if (profile.greetingStyle === 'executive') {
    if (hour < 12) return `Good morning, ${nickname}`;
    if (hour < 18) return `Good afternoon, ${nickname}`;
    return `Good evening, ${nickname}`;
  }
  if (profile.greetingStyle === 'playful') return `Hey there, ${nickname}`;
  if (profile.greetingStyle === 'calm') return `Welcome back, ${nickname}`;
  return `Hi, ${nickname}`;
}

export function getAvatarUrl(avatarId?: string): string {
  return AVATAR_PRESETS.find((a) => a.id === avatarId)?.url || AVATAR_PRESETS[0].url;
}
