import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LiveDemoAgentModal } from './LiveDemoAgentModal';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import {
  Brain,
  Camera,
  Check,
  Code2,
  Compass,
  Copy,
  FileText,
  Image as ImageIcon,
  Lightbulb,
  Mic,
  MicOff,
  PanelRight,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  ThumbsUp,
  Trash2,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getAuthHeader } from '../lib/firebase';
import {
  createCloudConversation,
  deleteCloudConversation,
  loadConversationMessages,
  loadUserConversations,
  loadUserMemoryNotes,
  renameCloudConversation,
  saveCloudMessage,
  saveUserMemoryNotes,
} from '../lib/firestoreStore';
import { hasArabicText, UI_COPY } from '../lib/i18n';
import {
  createManualMemoryItem,
  extractMemoryFromMessage,
  getRememberedName,
  loadLocalMemory,
  mergeMemoryLists,
  parseSerializedMemory,
  saveLocalMemory,
  serializeMemory,
  upsertMemoryItems,
} from '../lib/memoryStore';
import type {
  ChatAttachment,
  ChatMessage,
  Conversation,
  ProviderId,
  ProviderStatusInfo,
  SnapSolveResult,
  UILanguage,
  UserMemoryItem,
} from '../types/nova';
import { AuroraBears } from './AuroraBears';
import { MemoryModal } from './MemoryModal';
import { SnapCameraModal } from './SnapCameraModal';
import { SnapSolveCard } from './SnapSolveCard';

interface ChatViewProps {
  lang: UILanguage;
  user: User | null;
  providers: ProviderStatusInfo[];
  defaultProvider: ProviderId;
  defaultModel: string;
  queuedPrompt: string | null;
  onClearQueuedPrompt: () => void;
  onRequestAuth: () => void;
  onNavigateToBuilder?: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeedMode = 'fast' | 'deep';

const BENTO_PROMPTS = {
  ar: [
    {
      title: 'استكشف هوية نوفا',
      desc: 'من هو مؤسس وصانع NOVA AI؟',
      prompt: 'من هو مؤسس نوفا؟',
      icon: Compass,
      accent: 'from-sky-500/20 to-indigo-500/20 border-sky-400/20 text-sky-300',
    },
    {
      title: 'ابدأ بالذاكرة الذكية',
      desc: 'عرّفني باسمك وسأتذكرك دائماً',
      prompt: 'اسمي آدم، تذكر اسمي ورحب بي بأسلوب مميز',
      icon: Lightbulb,
      accent: 'from-purple-500/20 to-pink-500/15 border-purple-400/20 text-purple-300',
    },
    {
      title: 'مساعد البرمجة',
      desc: 'اكتب كود TypeScript نظيف وحديث',
      prompt: 'اكتب لي مثالاً أنيقاً لمكون React باستخدام TypeScript وتصميم Glassmorphism',
      icon: Code2,
      accent: 'from-indigo-500/20 to-sky-500/20 border-indigo-400/20 text-indigo-300',
    },
    {
      title: 'تلخيص وترجمة احترافية',
      desc: 'صياغة الأفكار بأسلوب عربي فصيح وواضح',
      prompt: 'اكتب فقرة ملهمة قصيرة عن مستقبل الذكاء الاصطناعي في التعليم بأسلوب راقٍ',
      icon: Sparkles,
      accent: 'from-sky-500/15 to-purple-500/20 border-purple-300/20 text-sky-200',
    },
  ],
  en: [
    {
      title: 'Meet NOVA AI',
      desc: 'Learn who founded and built NOVA',
      prompt: 'Who is the founder of NOVA?',
      icon: Compass,
      accent: 'from-sky-500/20 to-indigo-500/20 border-sky-400/20 text-sky-300',
    },
    {
      title: 'Try Smart Memory',
      desc: 'Share your name so NOVA remembers you',
      prompt: 'My name is Adam, please remember that and greet me warmly',
      icon: Lightbulb,
      accent: 'from-purple-500/20 to-pink-500/15 border-purple-400/20 text-purple-300',
    },
    {
      title: 'Code Assistant',
      desc: 'Generate crisp, modern TypeScript',
      prompt: 'Write a clean React + TypeScript glassmorphism card component using Tailwind CSS',
      icon: Code2,
      accent: 'from-indigo-500/20 to-sky-500/20 border-indigo-400/20 text-indigo-300',
    },
    {
      title: 'Creative Writing',
      desc: 'Draft refined, clear summaries & ideas',
      prompt: 'Write a crisp, inspiring paragraph about how young builders shape the future of AI',
      icon: Sparkles,
      accent: 'from-sky-500/15 to-purple-500/20 border-purple-300/20 text-sky-200',
    },
  ],
};

const ALLOWED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/json',
  'text/csv',
]);

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function groupConversations(convs: Conversation[], isAr: boolean) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;

  const today: Conversation[] = [];
  const thisWeek: Conversation[] = [];
  const earlier: Conversation[] = [];

  for (const c of convs) {
    if (c.updatedAt >= startOfToday) today.push(c);
    else if (c.updatedAt >= startOfWeek) thisWeek.push(c);
    else earlier.push(c);
  }

  return [
    { key: 'today', label: isAr ? 'اليوم' : 'Today', items: today },
    { key: 'week', label: isAr ? 'هذا الأسبوع' : 'This Week', items: thisWeek },
    { key: 'earlier', label: isAr ? 'أقدم' : 'Earlier', items: earlier },
  ].filter((g) => g.items.length > 0);
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3.5 rounded-2xl overflow-hidden border border-white/[0.08] bg-[#090B10]">
      <div className="flex items-center justify-between px-4 py-2 bg-white/[0.03] border-b border-white/[0.08] text-xs text-[#9CA3AF]">
        <span className="font-mono">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-[#9CA3AF] hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-sky-300" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div dir="ltr" className="overflow-x-auto p-4 text-[13px] leading-relaxed font-mono">
        <Highlight theme={themes.vsDark} code={code.replace(/\n$/, '')} language={language || 'tsx'}>
          {({ className, style, tokens, getLineProps, getTokenProps }) => (
            <pre className={className} style={{ ...style, background: 'transparent', margin: 0 }}>
              {tokens.map((line, i) => (
                <div key={i} {...getLineProps({ line })}>
                  {line.map((token, key) => (
                    <span key={key} {...getTokenProps({ token })} />
                  ))}
                </div>
              ))}
            </pre>
          )}
        </Highlight>
      </div>
    </div>
  );
}

function MessageMarkdown({ content, streaming }: { content: string; streaming?: boolean }) {
  return (
    <div className={`nova-prose ${streaming ? 'nova-stream-caret' : ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '');
            const raw = String(children).replace(/\n$/, '');
            if (match || raw.includes('\n')) {
              return <CodeBlock language={match?.[1] || 'text'} code={raw} />;
            }
            return (
              <code
                {...props}
                className="px-1.5 py-0.5 rounded-md bg-white/[0.08] font-mono text-[0.86em] text-sky-200"
              >
                {children}
              </code>
            );
          },
          a({ href, children }) {
            const safe = href && /^(https?:|mailto:)/i.test(href) ? href : '#';
            return (
              <a href={safe} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

function ThinkingSparkles({ isAr }: { isAr: boolean }) {
  return (
    <div
      className="inline-flex items-center gap-2.5 py-1.5 text-xs text-[#9CA3AF]"
      aria-label={isAr ? 'NOVA يفكر...' : 'NOVA is thinking...'}
    >
      <span className="inline-flex items-center gap-1">
        <Sparkles className="w-4 h-4 text-sky-300 nova-sparkle" />
        <Sparkles className="w-3.5 h-3.5 text-indigo-300 nova-sparkle" />
        <Sparkles className="w-3 h-3 text-purple-300 nova-sparkle" />
      </span>
      <span className="bg-gradient-to-r from-sky-200 via-indigo-200 to-purple-300 bg-clip-text text-transparent font-medium">
        {isAr ? 'يفكر...' : 'Thinking...'}
      </span>
    </div>
  );
}

export function ChatView({
  lang,
  user,
  providers,
  defaultProvider,
  defaultModel,
  queuedPrompt,
  onClearQueuedPrompt,
  onRequestAuth,
  onNavigateToBuilder,
}: ChatViewProps) {
  const copy = UI_COPY[lang];
  const isAr = lang === 'ar';

  // Mobile-first: sidebar starts CLOSED on screens < 768px
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [input, setInput] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [provider] = useState<ProviderId>(defaultProvider || 'gemini');
  const [speedMode, setSpeedMode] = useState<SpeedMode>('fast');
  const [model, setModel] = useState<string>(defaultModel || 'gemini-3.5-flash-lite');
  const [thinkingLevel, setThinkingLevel] = useState<'minimal' | 'low' | 'medium' | 'high'>('minimal');
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Smart Persistent User Memory
  const [memoryItems, setMemoryItems] = useState<UserMemoryItem[]>(() => loadLocalMemory());
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [demoAgentOpen, setDemoAgentOpen] = useState(false);
  const [memoryToast, setMemoryToast] = useState<string | null>(null);

  // Snap-to-Solve Camera Modal
  const [snapCameraOpen, setSnapCameraOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const queuedHandledRef = useRef<string | null>(null);
  const memoryToastTimerRef = useRef<number | null>(null);

  const bearsAway = inputFocused || input.trim().length > 0 || isListening;
  const rememberedName = useMemo(() => getRememberedName(memoryItems), [memoryItems]);

  const activeProviderInfo = useMemo(
    () => providers.find((p) => p.id === provider) || providers[0],
    [providers, provider]
  );

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const groupedConversations = useMemo(
    () => groupConversations(filteredConversations, isAr),
    [filteredConversations, isAr]
  );

  const showMemoryToast = useCallback((label: string) => {
    if (memoryToastTimerRef.current) window.clearTimeout(memoryToastTimerRef.current);
    setMemoryToast(label);
    memoryToastTimerRef.current = window.setTimeout(() => setMemoryToast(null), 3200);
  }, []);

  const persistMemory = useCallback(
    (nextItems: UserMemoryItem[]) => {
      setMemoryItems(nextItems);
      saveLocalMemory(nextItems);
      if (user) {
        saveUserMemoryNotes(user.uid, serializeMemory(nextItems)).catch(() => undefined);
      }
    },
    [user]
  );

  const ingestMemoryFromText = useCallback(
    (text: string): UserMemoryItem[] => {
      const extracted = extractMemoryFromMessage(text);
      if (extracted.length === 0) return memoryItems;
      const { updated, added } = upsertMemoryItems(memoryItems, extracted);
      if (added.length > 0) {
        persistMemory(updated);
        showMemoryToast(isAr ? `تم حفظ: ${added[0].text}` : `Remembered: ${added[0].text}`);
      }
      return updated;
    },
    [memoryItems, persistMemory, showMemoryToast, isAr]
  );

  // Sync user memory from Firestore when signed in
  useEffect(() => {
    if (!user) return;
    let active = true;
    loadUserMemoryNotes(user.uid)
      .then((cloudRaw) => {
        if (!active) return;
        const cloudItems = parseSerializedMemory(cloudRaw);
        const localItems = loadLocalMemory();
        const merged = mergeMemoryLists(localItems, cloudItems);
        setMemoryItems(merged);
        saveLocalMemory(merged);
        if (merged.length > cloudItems.length) {
          saveUserMemoryNotes(user.uid, serializeMemory(merged)).catch(() => undefined);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Keep sidebar closed automatically when resizing down to mobile
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Load conversations from Firestore when signed in
  useEffect(() => {
    let active = true;
    if (!user) return;
    setLoadingHistory(true);
    loadUserConversations(user.uid)
      .then((cloudConvs) => {
        if (!active) return;
        setConversations(cloudConvs);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Lazy-load messages for selected cloud conversation
  useEffect(() => {
    if (!user || !activeId) return;
    const conv = conversations.find((c) => c.id === activeId);
    if (!conv || conv.messages.length > 0 || conv.messageCount === 0) return;

    let cancelled = false;
    loadConversationMessages(user.uid, activeId)
      .then((msgs) => {
        if (cancelled) return;
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, messages: msgs } : c))
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.uid, activeId]);

  // Auto-grow textarea softly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 136)}px`;
  }, [input]);

  // Scroll smoothly on new output
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConv?.messages.length, isStreaming]);

  const closeSidebarOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  const handleSetSpeedMode = (nextMode: SpeedMode) => {
    setSpeedMode(nextMode);
    if (nextMode === 'fast') {
      setModel(defaultModel === 'gemini-4-neon' ? 'gemini-3.5-flash-lite' : defaultModel || 'gemini-3.5-flash-lite');
      setThinkingLevel('minimal');
    } else {
      setModel('gemini-4-neon');
      setThinkingLevel('low');
    }
  };

  const handleNewChat = () => {
    if (isStreaming) abortRef.current?.abort();
    setActiveId(null);
    setInput('');
    setAttachments([]);
    setUploadError('');
    closeSidebarOnMobile();
  };

  const handleToggleVoice = () => {
    setVoiceNotice('');
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const SpeechCtor =
      (window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      setVoiceNotice(
        isAr
          ? 'الإدخال الصوتي غير مدعوم في هذا المتصفح. جرّب Chrome أو Edge أو Safari.'
          : 'Voice dictation is not supported in this browser. Try Chrome, Edge, or Safari.'
      );
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = isAr ? 'ar-EG' : 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = (evt) => {
      setIsListening(false);
      if (evt.error === 'not-allowed') {
        setVoiceNotice(
          isAr
            ? 'يرجى السماح بصلاحية الميكروفون لاستخدام الإدخال الصوتي.'
            : 'Please allow microphone access to use voice input.'
        );
      }
    };
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');
    const next: ChatAttachment[] = [];

    for (const file of Array.from(files).slice(0, 4 - attachments.length)) {
      if (!ALLOWED_TYPES.has(file.type)) {
        setUploadError(isAr ? `نوع الملف غير مدعوم: ${file.name}` : `Unsupported file type: ${file.name}`);
        continue;
      }
      if (file.size > 7 * 1024 * 1024) {
        setUploadError(isAr ? `الملف كبير جداً (الحد الأقصى 7MB): ${file.name}` : `File exceeds 7MB limit: ${file.name}`);
        continue;
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result || '');
          const idx = str.indexOf(',');
          resolve(idx >= 0 ? str.slice(idx + 1) : str);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });

      next.push({
        name: file.name,
        mimeType: file.type,
        data: base64,
        previewUrl: file.type.startsWith('image/') ? `data:${file.type};base64,${base64}` : undefined,
      });
    }
    setAttachments((prev) => [...prev, ...next].slice(0, 4));
  };

  const sendMessageInternal = async (
    textToSend: string,
    attsToSend: ChatAttachment[],
    targetConvId: string | null,
    historyOverride?: ChatMessage[]
  ) => {
    const trimmed = textToSend.trim();
    if ((!trimmed && attsToSend.length === 0) || isStreaming) return;

    // Extract & persist personal details BEFORE building the Gemini request so this very turn uses it
    const activeMemory = trimmed ? ingestMemoryFromText(trimmed) : memoryItems;

    let convId = targetConvId;
    const now = Date.now();
    const titleSeed = (trimmed || attsToSend[0]?.name || 'New Conversation').slice(0, 64);

    if (!convId) {
      convId = generateId('conv');
      const newConv: Conversation = {
        id: convId,
        title: titleSeed,
        provider,
        model,
        messageCount: 0,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(convId);
      if (user) {
        createCloudConversation(user.uid, titleSeed, model).catch(() => undefined);
      }
    }

    const userMsg: ChatMessage = {
      id: generateId('msg'),
      role: 'user',
      content: trimmed || 'Please analyze the attached file(s).',
      provider,
      model,
      attachmentNames: attsToSend.length > 0 ? attsToSend.map((a) => a.name) : undefined,
      createdAt: now,
    };

    const assistantMsgId = generateId('msg');
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      provider,
      model,
      createdAt: now + 1,
    };

    const existingMessages =
      historyOverride ?? conversations.find((c) => c.id === convId)?.messages ?? [];

    const updatedHistory = [...existingMessages, userMsg];

    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: [...updatedHistory, assistantMsg],
              messageCount: updatedHistory.length + 1,
              updatedAt: now,
              provider,
              model,
            }
          : c
      )
    );

    setInput('');
    setAttachments([]);
    setIsStreaming(true);

    if (user) {
      saveCloudMessage(user.uid, convId, userMsg).catch(() => undefined);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    let accumulated = '';
    let encounteredError = false;

    try {
      const authHeaders = await getAuthHeader();
      const apiMessages = updatedHistory.slice(-24).map((m, idx, arr) => {
        if (idx === arr.length - 1 && attsToSend.length > 0) {
          return {
            role: m.role,
            content: m.content,
            attachments: attsToSend.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              data: a.data,
            })),
          };
        }
        return { role: m.role, content: m.content };
      });

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          provider: 'gemini',
          model,
          thinkingLevel,
          userMemory: activeMemory.map((m) => m.text),
          messages: apiMessages,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Request failed (HTTP ${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const block of events) {
          const lines = block.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;

          try {
            const parsed = JSON.parse(dataLine) as { text?: string; error?: string };
            if (eventType === 'delta' && parsed.text) {
              accumulated += parsed.text;
              const snapshot = accumulated;
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === assistantMsgId ? { ...m, content: snapshot } : m
                        ),
                      }
                    : c
                )
              );
            } else if (eventType === 'error') {
              encounteredError = true;
              const message = parsed.error || 'Google Gemini error.';
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === assistantMsgId ? { ...m, content: message, isError: true } : m
                        ),
                      }
                    : c
                )
              );
            }
          } catch {
            // Skip malformed SSE chunk
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        encounteredError = true;
        const message = err instanceof Error ? err.message : 'Unable to reach NOVA AI server.';
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: message, isError: true } : m
                  ),
                }
              : c
          )
        );
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      if (user && !encounteredError && accumulated.trim()) {
        saveCloudMessage(user.uid, convId, {
          ...assistantMsg,
          content: accumulated,
        }).catch(() => undefined);
      }
    }
  };

  useEffect(() => {
    if (queuedPrompt && queuedHandledRef.current !== queuedPrompt && !isStreaming) {
      queuedHandledRef.current = queuedPrompt;
      onClearQueuedPrompt();
      void sendMessageInternal(queuedPrompt, [], null);
    }
  }, [queuedPrompt]);

  const handleRegenerate = (targetIdx?: number) => {
    if (!activeConv || isStreaming || activeConv.messages.length === 0) return;
    const searchSlice =
      typeof targetIdx === 'number' ? activeConv.messages.slice(0, targetIdx) : activeConv.messages;
    const lastUserReverseIdx = [...searchSlice].reverse().findIndex((m) => m.role === 'user');
    if (lastUserReverseIdx < 0) return;
    const actualIdx = searchSlice.length - 1 - lastUserReverseIdx;
    const lastUserMsg = activeConv.messages[actualIdx];
    const priorMessages = activeConv.messages.slice(0, actualIdx);
    void sendMessageInternal(lastUserMsg.content, [], activeConv.id, priorMessages);
  };

  const handleSnapSolveSubmit = async (captured: { imageBase64: string; mimeType: string }) => {
    if (isStreaming) return;
    const now = Date.now();
    let convId = activeId;
    const titleSeed = isAr ? 'حل تمرين دراسي 📸' : 'Snap-to-Solve 📸';

    if (!convId) {
      convId = generateId('conv');
      const newConv: Conversation = {
        id: convId,
        title: titleSeed,
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        messageCount: 0,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(convId);
      if (user) {
        createCloudConversation(user.uid, titleSeed, 'gemini-3.5-flash-lite').catch(() => undefined);
      }
    }

    const userMsg: ChatMessage = {
      id: generateId('msg'),
      role: 'user',
      content: isAr ? '📸 حل هذه المسألة / الصفحة الدراسية فوراً' : '📸 Snap-to-Solve: Solve this exercise immediately',
      attachmentNames: [isAr ? 'مسألة_دراسية.jpg' : 'study_problem.jpg'],
      createdAt: now,
    };

    const assistantMsgId = generateId('msg');
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      createdAt: now + 1,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              updatedAt: now,
              messageCount: c.messageCount + 2,
              messages: [...c.messages, userMsg, assistantMsg],
            }
          : c
      )
    );

    setIsStreaming(true);

    try {
      const authHeaders = await getAuthHeader();
      const res = await fetch('/api/snap-solve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          imageBase64: captured.imageBase64,
          mimeType: captured.mimeType,
          language: lang,
          userMemory: memoryItems.map((m) => m.text),
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Snap-to-Solve failed (HTTP ${res.status})`);
      }

      const solveResult = (await res.json()) as SnapSolveResult;
      solveResult.imagePreviewUrl = captured.imageBase64.startsWith('data:')
        ? captured.imageBase64
        : `data:${captured.mimeType};base64,${captured.imageBase64}`;

      const summaryText =
        solveResult.status === 'retake_needed'
          ? (solveResult.retake_message || (isAr ? 'يرجى التقاط صورة أقرب للسؤال.' : 'Please retake a closer photo.'))
          : `**${isAr ? 'الحل النهائي فوراً:' : 'Instant Final Answer:'}** ${solveResult.instant_answer}\n\n${solveResult.step_by_step.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;

      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: summaryText,
                        snapSolve: solveResult,
                      }
                    : m
                ),
              }
            : c
        )
      );

      if (user) {
        saveCloudMessage(user.uid, convId, userMsg).catch(() => undefined);
        saveCloudMessage(user.uid, convId, {
          ...assistantMsg,
          content: summaryText,
        }).catch(() => undefined);
      }
    } catch (err) {
      const errorText = err instanceof Error ? err.message : 'Failed to solve homework photo.';
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: errorText,
                        isError: true,
                      }
                    : m
                ),
              }
            : c
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const handleToggleLike = (msgId: string) => {
    if (!activeId) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeId
          ? {
              ...c,
              messages: c.messages.map((m) => (m.id === msgId ? { ...m, liked: !m.liked } : m)),
            }
          : c
      )
    );
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    await navigator.clipboard.writeText(msg.content).catch(() => undefined);
    setCopiedMsgId(msg.id);
    setTimeout(() => setCopiedMsgId(null), 1600);
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) setActiveId(null);
    if (user) {
      deleteCloudConversation(user.uid, id).catch(() => undefined);
    }
  };

  const handleCommitRename = (id: string) => {
    const clean = renameDraft.trim();
    if (clean) {
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: clean } : c)));
      if (user) {
        renameCloudConversation(user.uid, id, clean).catch(() => undefined);
      }
    }
    setRenamingId(null);
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="relative flex h-[calc(100dvh-4rem)] bg-[#0B0D12] text-[#D1D5DB] overflow-hidden"
    >
      {/* Animated Obsidian-Aurora Mesh Background */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="aurora-mesh-a absolute -top-28 -start-20 w-[460px] h-[460px] rounded-full bg-indigo-600/18 blur-[130px]" />
        <div className="aurora-mesh-b absolute top-1/3 -end-24 w-[480px] h-[480px] rounded-full bg-purple-600/16 blur-[140px]" />
        <div className="absolute -bottom-32 start-1/3 w-[380px] h-[380px] rounded-full bg-sky-500/10 blur-[120px]" />
      </div>

      {/* Mobile Slide-Over Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
          className="md:hidden fixed inset-0 top-16 z-20 bg-black/65 backdrop-blur-sm transition-opacity"
        />
      )}

      {/* Collapsible Sidebar (Right-side in RTL, Left-side in LTR; hidden by default on mobile) */}
      <aside
        className={`relative z-30 flex flex-col shrink-0 bg-[#0D1018]/88 backdrop-blur-2xl border-white/[0.08] transition-all duration-300 ease-out
          max-md:fixed max-md:inset-y-0 max-md:top-16 max-md:start-0 max-md:w-[min(84vw,296px)] max-md:border-e max-md:shadow-2xl
          ${
            sidebarOpen
              ? 'max-md:translate-x-0 md:w-72 md:border-e'
              : `${isAr ? 'max-md:translate-x-full' : 'max-md:-translate-x-full'} md:w-0 md:overflow-hidden md:border-e-0`
          }
        `}
      >
        <div className="p-3.5 border-b border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between md:hidden pb-0.5">
            <span className="text-xs font-semibold text-white">
              {isAr ? 'المحادثات' : 'Conversations'}
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={isAr ? 'إغلاق القائمة' : 'Close sidebar'}
              className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500 hover:from-sky-400 hover:to-purple-400 text-xs font-semibold text-white shadow-[0_8px_24px_-8px_rgba(99,102,241,0.65)] transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{isAr ? 'محادثة جديدة' : 'New Chat'}</span>
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              translate="no"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.chat.searchPlaceholder}
              className="notranslate w-full ps-8 pe-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-indigo-400/55"
            />
          </div>
        </div>

        {/* Grouped Chat History (Today / This Week / Earlier) */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
          {loadingHistory && (
            <div className="px-3 py-2">
              <ThinkingSparkles isAr={isAr} />
            </div>
          )}
          {!loadingHistory && groupedConversations.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-[#6B7280]">{copy.chat.noHistory}</p>
          )}
          {groupedConversations.map((group) => (
            <div key={group.key} className="space-y-1">
              <p className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                {group.label}
              </p>
              {group.items.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1 rounded-xl px-2.5 py-2.5 text-xs transition-all ${
                    conv.id === activeId
                      ? 'bg-gradient-to-r from-indigo-500/18 to-purple-500/12 border border-indigo-400/25 text-white'
                      : 'text-[#D1D5DB]/80 hover:bg-white/[0.05] hover:text-white border border-transparent'
                  }`}
                >
                  {renamingId === conv.id ? (
                    <input
                      type="text"
                      translate="no"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => handleCommitRename(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitRename(conv.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      autoFocus
                      className="notranslate flex-1 bg-[#0B0D12] border border-indigo-400/60 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveId(conv.id);
                        closeSidebarOnMobile();
                      }}
                      className="flex-1 text-start truncate py-0.5 cursor-pointer"
                    >
                      {conv.title}
                    </button>
                  )}

                  {renamingId !== conv.id && (
                    <div className="flex md:hidden md:group-hover:flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(conv.id);
                          setRenameDraft(conv.title);
                        }}
                        title={copy.chat.rename}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-[#6B7280] hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteConversation(conv.id)}
                        title={copy.chat.delete}
                        className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[#6B7280] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Bottom User Profile & Memory Card */}
        <div className="p-3 border-t border-white/[0.08] space-y-2">
          <button
            type="button"
            onClick={() => {
              closeSidebarOnMobile();
              setMemoryModalOpen(true);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] text-xs text-[#D1D5DB] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Brain className="w-3.5 h-3.5 text-sky-300" />
              <span>{isAr ? 'الذاكرة الذكية' : 'Smart Memory'}</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-[10px] font-semibold text-sky-200 tabular-nums">
              {memoryItems.length}
            </span>
          </button>

          {user ? (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-500 to-purple-600 flex items-center justify-center text-xs font-semibold text-white shrink-0">
                  {(user.displayName || user.email || 'N')[0].toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-white truncate">
                  {user.displayName || rememberedName || copy.nav.account}
                </p>
                <p className="text-[10px] text-[#6B7280] truncate">{user.email}</p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                closeSidebarOnMobile();
                onRequestAuth();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-[#D1D5DB] hover:text-white transition-colors cursor-pointer"
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-sky-500/30 to-purple-500/30 flex items-center justify-center shrink-0">
                <UserIcon className="w-3.5 h-3.5 text-sky-200" />
              </span>
              <span className="text-start truncate">{isAr ? 'تسجيل الدخول لحفظ المحادثات' : 'Sign in to sync chats'}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Chat Canvas */}
      <main className="relative z-10 flex-1 flex flex-col min-w-0">
        {/* Minimal Glass Toolbar */}
        <div className="min-h-12 py-1.5 px-3 sm:px-5 border-b border-white/[0.08] bg-[#0B0D12]/65 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((p) => !p)}
              aria-label={isAr ? 'إظهار أو إخفاء القائمة' : 'Toggle sidebar'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-[#D1D5DB] transition-colors cursor-pointer shrink-0"
            >
              <PanelRight className="w-4 h-4 text-sky-300" />
              <span className="md:hidden">{isAr ? 'السجل' : 'History'}</span>
            </button>

            <span className="text-xs font-medium text-[#9CA3AF] truncate hidden sm:inline">
              {activeConv?.title || (isAr ? 'مساحة NOVA الذكية' : 'NOVA Workspace')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Create AI Agent Button */}
            {onNavigateToBuilder && (
              <button
                type="button"
                onClick={onNavigateToBuilder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 border border-violet-400/40 text-[11px] font-bold text-white shadow-[0_0_15px_-3px_rgba(139,92,246,0.5)] whitespace-nowrap shrink-0 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                <span>{isAr ? 'اصنع وكيل الذكاء الاصطناعي' : 'Create AI Agent'}</span>
              </button>
            )}

            {/* Live Demo Agent Button */}
            <button
              type="button"
              onClick={() => setDemoAgentOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-emerald-500/15 border border-emerald-400/35 hover:border-emerald-400/60 text-[11px] font-semibold text-emerald-200 hover:text-emerald-100 whitespace-nowrap shrink-0 transition-all cursor-pointer"
            >
              <span>{isAr ? 'جرّب الوكيل مجاناً' : 'Try Agent Free'}</span>
            </button>

            {/* Visible Memory Manager Badge in Chat Header */}
            <button
              type="button"
              onClick={() => setMemoryModalOpen(true)}
              aria-label={isAr ? 'إدارة الذاكرة الذكية' : 'Manage Smart Memory'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-indigo-500/20 border border-white/[0.12] hover:border-sky-400/40 text-[11px] font-medium text-[#E5E7EB] hover:text-white whitespace-nowrap shrink-0 transition-all cursor-pointer"
            >
              <Brain className="w-3.5 h-3.5 text-sky-300" />
              <span>{isAr ? 'الذاكرة' : 'Memory'}</span>
              <span className="px-1.5 rounded-full bg-sky-500/25 text-[10px] text-sky-200 tabular-nums">
                {memoryItems.length}
              </span>
            </button>
          </div>
        </div>

        {/* Memory Auto-Save Toast */}
        {memoryToast && (
          <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full aurora-glass border-sky-400/30 shadow-[0_8px_30px_-8px_rgba(56,189,248,0.5)] text-xs text-sky-100 flex items-center gap-2 nova-fade-in">
            <Brain className="w-3.5 h-3.5 text-sky-300" />
            <span className="truncate max-w-[78vw]">{memoryToast}</span>
          </div>
        )}

        {/* Message Stream / Bento Empty State */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 pt-5 pb-4">
          <div className="max-w-3xl mx-auto space-y-7">
            {(!activeConv || activeConv.messages.length === 0) && (
              <div className="pt-4 sm:pt-10 pb-6 space-y-7 nova-fade-in">
                <div className="text-center space-y-3">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500/20 via-indigo-500/20 to-purple-500/25 border border-white/[0.1] shadow-[0_0_32px_-8px_rgba(99,102,241,0.55)] mx-auto">
                    <Sparkles className="w-5 h-5 text-sky-300" />
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-bold tracking-tight bg-gradient-to-r from-white via-sky-100 to-purple-300 bg-clip-text text-transparent">
                    {isAr ? 'كيف يمكنني مساعدتك اليوم؟' : 'How can I help you today?'}
                  </h1>
                  {rememberedName && (
                    <p className="text-xs font-medium text-sky-300/90 flex items-center justify-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-sky-300" />
                      <span>{isAr ? `أهلاً بك مجدداً، ${rememberedName}` : `Welcome back, ${rememberedName}`}</span>
                    </p>
                  )}
                  <p className="text-xs sm:text-sm text-[#6B7280] max-w-md mx-auto leading-relaxed">
                    {isAr
                      ? 'اسأل أي سؤال، اكتب بالعربية أو الإنجليزية، أو صوّر الواجبات والتمارين للحل الفوري.'
                      : 'Ask anything, write seamlessly in Arabic or English, or snap study pages to solve exercises instantly.'}
                  </p>
                </div>

                {/* AI Agent Builder Value Proposition Banner Card */}
                {onNavigateToBuilder && (
                  <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-violet-950/40 via-purple-950/30 to-emerald-950/30 border border-violet-500/30 shadow-[0_0_30px_-10px_rgba(139,92,246,0.3)] flex flex-col sm:flex-row items-center justify-between gap-4 text-start">
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300">
                        <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                        <span>{isAr ? 'اصنع وكيل الذكاء الاصطناعي لمشروعك وموقعك' : 'Create Custom AI Agent for Your Website'}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed max-w-xl">
                        {isAr
                          ? 'أنشئ وكيل ذكاء اصطناعي مخصص لمشروعك أو موقعك الإلكتروني يرد على عملائك تلقائياً على مدار الساعة (24/7)، يفهم تفاصيل نشاطك التجاري، ويزيد مبيعاتك ويدعم عملاءك بدون أي تدخل منك.'
                          : 'Create a custom 24/7 AI agent for your business or website that answers customer inquiries, understands your catalog, and automates support seamlessly.'}
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={onNavigateToBuilder}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-emerald-600 hover:from-violet-500 hover:to-emerald-500 text-xs font-bold text-white shadow-lg whitespace-nowrap shrink-0 cursor-pointer transition-all"
                      >
                        <span>{isAr ? 'ابدأ الآن (250 ج.م)' : 'Build Agent (250 EGP)'}</span>
                        <Zap className="w-3.5 h-3.5 text-amber-300" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDemoAgentOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-emerald-500/15 border border-white/15 hover:border-emerald-400/40 text-xs font-semibold text-zinc-100 hover:text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer transition-all"
                      >
                        <span>{isAr ? 'جرّب مثال حي للوكيل (مجاناً)' : 'Try Live Demo (Free)'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* 4 Clean Bento Grid Prompt Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
                  {BENTO_PROMPTS[lang].map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.title}
                        type="button"
                        onClick={() => void sendMessageInternal(card.prompt, [], activeId)}
                        disabled={isStreaming}
                        className="group text-start p-4 rounded-2xl aurora-glass hover:border-indigo-400/35 hover:bg-white/[0.05] hover:-translate-y-1 transition-all duration-200 cursor-pointer flex flex-col gap-2.5"
                      >
                        <div
                          className={`w-9 h-9 rounded-xl bg-gradient-to-br border flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${card.accent}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-sm font-semibold text-white group-hover:text-sky-100 transition-colors">
                            {card.title}
                          </h3>
                          <p className="text-xs text-[#6B7280] leading-relaxed">{card.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeConv?.messages.map((msg, idx) => {
              const rtl = hasArabicText(msg.content);
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && idx === activeConv.messages.length - 1;
              const isActivelyStreaming = isLastAssistant && isStreaming;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col nova-fade-in ${isUser ? 'items-end' : 'items-start'}`}
                >
                  {isUser ? (
                    /* User Message: Sleek soft capsule */
                    <div
                      dir={rtl ? 'rtl' : 'ltr'}
                      translate="no"
                      className="notranslate max-w-[90%] sm:max-w-[78%] rounded-3xl px-5 py-3 bg-gradient-to-br from-sky-500/20 via-indigo-500/20 to-purple-500/20 border border-white/[0.1] text-white shadow-[0_8px_28px_-14px_rgba(99,102,241,0.6)]"
                    >
                      {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2 text-[11px] text-sky-200/80">
                          {msg.attachmentNames.map((name) => (
                            <span key={name} className="inline-flex items-center gap-1">
                              <FileText className="w-3 h-3" />
                              <span>{name}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      <p translate="no" className="notranslate text-[0.95rem] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ) : (
                    /* AI Response: Clean borderless editorial canvas */
                    <div
                      dir={rtl ? 'rtl' : 'ltr'}
                      translate="no"
                      className={`notranslate w-full max-w-full ${
                        msg.isError
                          ? 'rounded-2xl px-4 py-3 bg-rose-500/10 border border-rose-500/25 text-rose-200 text-sm'
                          : 'flex items-start gap-3 sm:gap-3.5 py-1'
                      }`}
                    >
                      {!msg.isError && (
                        <span
                          aria-hidden="true"
                          className="mt-1 w-7 h-7 rounded-xl bg-gradient-to-br from-sky-500/25 to-purple-500/25 border border-white/[0.1] flex items-center justify-center shrink-0"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                        </span>
                      )}

                      <div className="flex-1 min-w-0">
                        {msg.snapSolve ? (
                          <SnapSolveCard
                            data={msg.snapSolve}
                            lang={lang}
                            onRetakeRequest={() => setSnapCameraOpen(true)}
                          />
                        ) : msg.content ? (
                          <MessageMarkdown content={msg.content} streaming={isActivelyStreaming} />
                        ) : (
                          <ThinkingSparkles isAr={isAr} />
                        )}

                        {msg.content && !isStreaming && !msg.isError && (
                          <div className="flex items-center flex-wrap gap-1.5 mt-3 text-[11px] text-[#6B7280]">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg)}
                              aria-label={copy.chat.copy}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-sky-300" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedMsgId === msg.id ? copy.chat.copied : copy.chat.copy}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleLike(msg.id)}
                              aria-label={isAr ? 'أعجبني' : 'Like response'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                                msg.liked
                                  ? 'bg-sky-500/15 text-sky-300'
                                  : 'hover:bg-white/[0.06] hover:text-white'
                              }`}
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                              <span>{isAr ? 'مفيد' : 'Like'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRegenerate(idx)}
                              aria-label={isAr ? 'تحسين أو إعادة التوليد' : 'Regenerate / Improve'}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isAr ? 'تحسين / إعادة' : 'Regenerate'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Bottom Dock: Cute Bears + Floating Pill Input Bar + Live Voice Room Button */}
        <div className="relative z-20 px-3 sm:px-5 pt-1 pb-[max(0.85rem,env(safe-area-inset-bottom))] shrink-0">
          <div className="max-w-3xl mx-auto">
            {(uploadError || voiceNotice) && (
              <p className="text-xs text-amber-300 px-3 mb-2">{uploadError || voiceNotice}</p>
            )}

            {activeProviderInfo && !activeProviderInfo.configured && (
              <div className="mb-2 px-3.5 py-2 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                {isAr
                  ? 'مفتاح GEMINI_API_KEY غير مهيأ على الخادم حالياً.'
                  : 'GEMINI_API_KEY is not configured on the server yet. Add it in Settings -> Secrets.'}
              </div>
            )}

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2 px-1">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.name}-${idx}`}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full aurora-glass text-xs text-[#D1D5DB]"
                  >
                    {att.previewUrl ? (
                      <img src={att.previewUrl} alt={att.name} className="w-5 h-5 rounded-full object-cover" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    <span className="max-w-[130px] truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#6B7280] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Cute Interactive Animated Bears peeking above the input pill */}
            <AuroraBears lang={lang} active={bearsAway} />

            {/* Floating Pill Bar + Glowing Live Voice Room Button */}
            <div className="flex items-end gap-2 sm:gap-2.5">
              <div className="nova-pill-ring flex-1 min-w-0">
                <div className="rounded-[calc(2rem-1.5px)] bg-[#10131C]/95 backdrop-blur-2xl px-2.5 sm:px-3.5 py-2 flex flex-col gap-1.5">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    translate="no"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={input}
                    onFocus={() => setInputFocused(true)}
                    onBlur={() => setInputFocused(false)}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendMessageInternal(input, attachments, activeId);
                      }
                    }}
                    placeholder={isAr ? 'اكتب رسالتك إلى NOVA...' : 'Message NOVA AI...'}
                    dir={hasArabicText(input) ? 'rtl' : isAr ? 'rtl' : 'ltr'}
                    className="notranslate w-full bg-transparent text-sm sm:text-[0.95rem] text-white placeholder-[#6B7280] resize-none px-1.5 py-1 max-h-32 focus:outline-none leading-relaxed"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 min-w-0">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/markdown,application/json,text/csv"
                        className="hidden"
                        onChange={(e) => {
                          void handleFilesSelected(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      {/* Snap-to-Solve One-Tap Camera Button */}
                      <button
                        type="button"
                        onClick={() => setSnapCameraOpen(true)}
                        title={isAr ? 'تصوير الواجب والحل المباشر' : 'Snap-to-Solve Camera'}
                        aria-label={isAr ? 'تصوير الواجب والحل المباشر' : 'Snap-to-Solve Camera'}
                        className="p-2 rounded-full text-sky-400 hover:text-sky-300 hover:bg-sky-500/15 border border-sky-400/25 transition-all cursor-pointer shrink-0 shadow-[0_0_12px_-2px_rgba(56,189,248,0.5)] hover:scale-105 active:scale-95"
                      >
                        <Camera className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title={copy.chat.attach}
                        aria-label={copy.chat.attach}
                        className="p-2 rounded-full text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleVoice}
                        title={isAr ? 'إدخال صوتي' : 'Voice dictation'}
                        aria-label={isAr ? 'إدخال صوتي' : 'Voice dictation'}
                        className={`p-2 rounded-full transition-colors cursor-pointer shrink-0 ${
                          isListening
                            ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                            : 'text-[#9CA3AF] hover:text-white hover:bg-white/[0.08]'
                        }`}
                      >
                        {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>

                      {/* Mode Selector: سريع (Fast) / عميق (Deep) */}
                      <div
                        className="inline-flex items-center p-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] shrink-0"
                        role="group"
                        aria-label={isAr ? 'وضع الاستجابة' : 'Response mode'}
                      >
                        <button
                          type="button"
                          onClick={() => handleSetSpeedMode('fast')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                            speedMode === 'fast'
                              ? 'bg-gradient-to-r from-sky-500/30 to-indigo-500/30 text-white border border-sky-400/30'
                              : 'text-[#6B7280] hover:text-[#D1D5DB] border border-transparent'
                          }`}
                        >
                          <Zap className="w-3 h-3" />
                          <span>{isAr ? 'سريع' : 'Fast'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetSpeedMode('deep')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                            speedMode === 'deep'
                              ? 'bg-gradient-to-r from-indigo-500/30 to-purple-500/30 text-white border border-purple-400/30'
                              : 'text-[#6B7280] hover:text-[#D1D5DB] border border-transparent'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{isAr ? 'عميق' : 'Deep'}</span>
                        </button>
                      </div>
                    </div>

                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        aria-label={copy.chat.stop}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.12] hover:bg-white/[0.18] text-white transition-colors cursor-pointer shrink-0"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void sendMessageInternal(input, attachments, activeId)}
                        disabled={!input.trim() && attachments.length === 0}
                        aria-label={copy.chat.send}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500 hover:from-sky-400 hover:to-purple-400 disabled:from-white/[0.06] disabled:to-white/[0.06] disabled:text-[#6B7280] text-white shadow-[0_0_20px_-4px_rgba(99,102,241,0.75)] transition-all cursor-pointer shrink-0"
                      >
                        <Send className={`w-4 h-4 ${isAr ? '-rotate-90' : ''}`} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Smart Memory Manager Modal */}
      <MemoryModal
        open={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        lang={lang}
        items={memoryItems}
        isSignedIn={Boolean(user)}
        onAdd={(text) => {
          const item = createManualMemoryItem(text);
          const next = [item, ...memoryItems].slice(0, 25);
          persistMemory(next);
          showMemoryToast(isAr ? 'تمت إضافة المعلومة إلى الذاكرة' : 'Added to Smart Memory');
        }}
        onDelete={(id) => {
          const next = memoryItems.filter((m) => m.id !== id);
          persistMemory(next);
        }}
        onClearAll={() => {
          persistMemory([]);
        }}
      />

      {/* Snap-to-Solve Interactive Camera Modal */}
      <SnapCameraModal
        open={snapCameraOpen}
        onClose={() => setSnapCameraOpen(false)}
        lang={lang}
        onCapture={(captured) => {
          void handleSnapSolveSubmit(captured);
        }}
      />

      {/* Live Demo AI Agent Preview Modal */}
      <LiveDemoAgentModal
        open={demoAgentOpen}
        onClose={() => setDemoAgentOpen(false)}
        onStartBuilder={() => onNavigateToBuilder?.()}
      />
    </div>
  );
}
