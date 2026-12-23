import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import {
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  PanelLeft,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { getAuthHeader } from '../lib/firebase';
import {
  createCloudConversation,
  deleteCloudConversation,
  loadConversationMessages,
  loadUserConversations,
  renameCloudConversation,
  saveCloudMessage,
} from '../lib/firestoreStore';
import { hasArabicText, UI_COPY } from '../lib/i18n';
import type {
  ChatAttachment,
  ChatMessage,
  Conversation,
  ProviderId,
  ProviderStatusInfo,
  UILanguage,
} from '../types/nova';

interface ChatViewProps {
  lang: UILanguage;
  user: User | null;
  providers: ProviderStatusInfo[];
  defaultProvider: ProviderId;
  defaultModel: string;
  queuedPrompt: string | null;
  onClearQueuedPrompt: () => void;
  onRequestAuth: () => void;
}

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

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-white/10 bg-[#0b0b0e]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-white/[0.03] border-b border-white/[0.08] text-xs text-zinc-400">
        <span className="font-mono">{language || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-violet-300" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div dir="ltr" className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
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

function MessageMarkdown({ content }: { content: string }) {
  return (
    <div className="nova-prose">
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
                className="px-1.5 py-0.5 rounded bg-white/[0.08] font-mono text-[0.86em] text-violet-200"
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

export function ChatView({
  lang,
  user,
  providers,
  defaultProvider,
  defaultModel,
  queuedPrompt,
  onClearQueuedPrompt,
  onRequestAuth,
}: ChatViewProps) {
  const copy = UI_COPY[lang];
  const isAr = lang === 'ar';

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [provider] = useState<ProviderId>(defaultProvider || 'gemini');
  const [model, setModel] = useState<string>(defaultModel || 'gemini-3.5-flash-lite');
  const [thinkingLevel, setThinkingLevel] = useState<'minimal' | 'low' | 'medium' | 'high'>('minimal');
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queuedHandledRef = useRef<string | null>(null);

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

  // Load conversations from Firestore when signed in
  useEffect(() => {
    let active = true;
    if (!user) {
      return;
    }
    setLoadingHistory(true);
    loadUserConversations(user.uid)
      .then((cloudConvs) => {
        if (!active) return;
        setConversations(cloudConvs);
        if (cloudConvs.length > 0 && !activeId) {
          setActiveId(cloudConvs[0].id);
        }
      })
      .catch(() => {
        // Error surfaced by handler; stay usable
      })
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

  // Keep model valid when switching providers
  useEffect(() => {
    if (!activeProviderInfo || activeProviderInfo.models.length === 0) return;
    const exists = activeProviderInfo.models.some((m) => m.id === model);
    if (!exists) {
      setModel(activeProviderInfo.models[0].id);
    }
  }, [activeProviderInfo, model]);

  // Scroll smoothly on new output
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConv?.messages.length, isStreaming]);

  const handleNewChat = () => {
    if (isStreaming) abortRef.current?.abort();
    setActiveId(null);
    setInput('');
    setAttachments([]);
    setUploadError('');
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
        createCloudConversation(user.uid, {
          id: convId,
          title: titleSeed,
          provider,
          model,
        }).catch(() => undefined);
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
      historyOverride ??
      conversations.find((c) => c.id === convId)?.messages ??
      [];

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
          provider,
          model,
          thinkingLevel: provider === 'gemini' ? thinkingLevel : undefined,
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
              const message = parsed.error || 'Upstream AI provider error.';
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
            // Skip malformed SSE event
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        // User stopped streaming intentionally
      } else {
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

  // Handle prompt queued from HomeView
  useEffect(() => {
    if (queuedPrompt && queuedHandledRef.current !== queuedPrompt && !isStreaming) {
      queuedHandledRef.current = queuedPrompt;
      onClearQueuedPrompt();
      void sendMessageInternal(queuedPrompt, [], null);
    }
  }, [queuedPrompt]);

  const handleRegenerate = () => {
    if (!activeConv || isStreaming || activeConv.messages.length === 0) return;
    const lastUserIdx = [...activeConv.messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx < 0) return;
    const actualIdx = activeConv.messages.length - 1 - lastUserIdx;
    const lastUserMsg = activeConv.messages[actualIdx];
    const priorMessages = activeConv.messages.slice(0, actualIdx);
    void sendMessageInternal(lastUserMsg.content, [], activeConv.id, priorMessages);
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
    <div dir={isAr ? 'rtl' : 'ltr'} className="flex h-[calc(100vh-4rem)] bg-[#09090b] text-zinc-100 overflow-hidden">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'w-72 border-e' : 'w-0'
        } shrink-0 border-white/[0.08] bg-[#0c0c0f] flex flex-col transition-all duration-200 overflow-hidden max-md:fixed max-md:inset-y-16 max-md:start-0 max-md:z-30`}
      >
        <div className="p-3 border-b border-white/[0.08] space-y-2.5">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{copy.chat.newChat}</span>
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.chat.searchPlaceholder}
              className="w-full ps-8 pe-3 py-2 rounded-lg bg-[#141418] border border-white/[0.08] text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-violet-500/60"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingHistory && (
            <p className="px-3 py-2 text-xs text-zinc-500">
              {isAr ? 'جارٍ تحميل المحادثات...' : 'Loading conversations...'}
            </p>
          )}
          {!loadingHistory && filteredConversations.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-zinc-500">{copy.chat.noHistory}</p>
          )}
          {filteredConversations.map((conv) => (
            <div
              key={conv.id}
              className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                conv.id === activeId
                  ? 'bg-white/[0.09] text-white'
                  : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
              }`}
            >
              {renamingId === conv.id ? (
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => handleCommitRename(conv.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCommitRename(conv.id);
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  autoFocus
                  className="flex-1 bg-[#09090b] border border-violet-500/60 rounded px-2 py-1 text-xs text-white focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveId(conv.id)}
                  className="flex-1 text-start truncate py-0.5 cursor-pointer"
                >
                  {conv.title}
                </button>
              )}

              {renamingId !== conv.id && (
                <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(conv.id);
                      setRenameDraft(conv.title);
                    }}
                    title={copy.chat.rename}
                    className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConversation(conv.id)}
                    title={copy.chat.delete}
                    className="p-1 rounded hover:bg-red-500/15 text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {!user && (
          <div className="p-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onRequestAuth}
              className="w-full text-start text-[11px] leading-relaxed text-zinc-400 hover:text-violet-300 transition-colors cursor-pointer"
            >
              {copy.chat.guestSyncNote}
            </button>
          </div>
        )}
      </aside>

      {/* Main Conversation Pane */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#09090b]">
        {/* Compact Workspace Toolbar */}
        <div className="h-12 px-3 sm:px-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((p) => !p)}
              aria-label="Toggle sidebar"
              className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <span className="hidden sm:inline text-xs font-medium text-zinc-400 px-1 whitespace-nowrap">
              Google Gemini
            </span>
            <select
              value={model}
              onChange={(e) => {
                const nextModel = e.target.value;
                setModel(nextModel);
                if (nextModel === 'gemini-4-neon' && thinkingLevel === 'minimal') {
                  setThinkingLevel('low');
                } else if (nextModel !== 'gemini-4-neon') {
                  setThinkingLevel('minimal');
                }
              }}
              aria-label="Gemini Model"
              className="bg-[#141418] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-violet-500/60 max-w-[190px]"
            >
              {(activeProviderInfo?.models || [
                { id: 'gemini-helium', label: 'Gemini Helium' },
                { id: 'gemini-3.5-flash-lite', label: 'Gemini Flash Lite' },
                { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
              ]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-zinc-400 shrink-0">
            <span>{copy.chat.thinkingDepth}</span>
            <select
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as 'minimal' | 'low' | 'medium' | 'high')}
              className="bg-[#141418] border border-white/10 rounded-lg px-2 py-1 text-xs text-zinc-200 focus:outline-none"
            >
              {model !== 'gemini-4-neon' && <option value="minimal">Minimal (Fast)</option>}
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {(!activeConv || activeConv.messages.length === 0) && (
              <div className="py-16 sm:py-24 text-center space-y-4">
                <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                  {copy.chat.emptyTitle}
                </h1>
                <p className="text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                  {copy.chat.emptySubtitle}
                </p>
                <div className="pt-4 flex flex-wrap justify-center gap-2">
                  {(isAr
                    ? ['من هو مؤسس نوفا؟', 'اكتب دالة TypeScript لفرز البيانات', 'لخص أساسيات أمن تطبيقات الويب']
                    : ['Who is the founder of NOVA?', 'Write a clean React debounce hook', 'Explain how HTTPS encryption works']
                  ).map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void sendMessageInternal(sample, [], activeId)}
                      className="px-3.5 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-zinc-300 transition-colors cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeConv?.messages.map((msg, idx) => {
              const rtl = hasArabicText(msg.content);
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && idx === activeConv.messages.length - 1;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    dir={rtl ? 'rtl' : 'ltr'}
                    className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-[#1a1a22] border border-white/[0.08] text-zinc-100'
                        : msg.isError
                          ? 'bg-red-500/10 border border-red-500/25 text-red-200'
                          : 'bg-transparent text-zinc-100 px-1'
                    }`}
                  >
                    {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2 text-[11px] text-zinc-400">
                        {msg.attachmentNames.map((name) => (
                          <span key={name} className="inline-flex items-center gap-1">
                            <FileText className="w-3 h-3" />
                            <span>{name}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {isUser ? (
                      <p className="text-[0.9375rem] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                    ) : msg.content ? (
                      <MessageMarkdown content={msg.content} />
                    ) : (
                      <span className="text-xs text-zinc-500">
                        {isAr ? 'جارٍ التفكير...' : 'Thinking...'}
                      </span>
                    )}
                  </div>

                  {!isUser && msg.content && !isStreaming && (
                    <div className="flex items-center gap-3 mt-1.5 px-1 text-xs text-zinc-500">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        className="inline-flex items-center gap-1 hover:text-zinc-200 transition-colors cursor-pointer"
                      >
                        {copiedMsgId === msg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedMsgId === msg.id ? copy.chat.copied : copy.chat.copy}</span>
                      </button>
                      {isLastAssistant && (
                        <button
                          type="button"
                          onClick={handleRegenerate}
                          className="inline-flex items-center gap-1 hover:text-zinc-200 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{copy.chat.regenerate}</span>
                        </button>
                      )}
                      {msg.model && (
                        <span className="text-[11px] text-zinc-600">{msg.model}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-white/[0.08] bg-[#0c0c0f] p-3 sm:p-4 shrink-0">
          <div className="max-w-3xl mx-auto">
            {uploadError && (
              <p className="mb-2 text-xs text-red-400">{uploadError}</p>
            )}

            {activeProviderInfo && !activeProviderInfo.configured && (
              <div className="mb-2.5 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                {isAr
                  ? 'مفتاح GEMINI_API_KEY غير مهيأ على الخادم حالياً.'
                  : 'GEMINI_API_KEY is not configured on the server yet. Add it in Settings -> Secrets.'}
              </div>
            )}

            {attachments.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-2">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.name}-${idx}`}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#16161b] border border-white/10 text-xs text-zinc-300"
                  >
                    {att.previewUrl ? (
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        className="w-6 h-6 rounded object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-zinc-400" />
                    )}
                    <span className="max-w-[140px] truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-zinc-500 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2 bg-[#141418] border border-white/10 rounded-2xl p-2 focus-within:border-violet-500/60 transition-colors">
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
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={copy.chat.attach}
                className="p-2.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessageInternal(input, attachments, activeId);
                  }
                }}
                placeholder={copy.chat.inputPlaceholder}
                dir={hasArabicText(input) ? 'rtl' : isAr ? 'rtl' : 'ltr'}
                className="flex-1 bg-transparent text-sm text-zinc-100 placeholder-zinc-500 resize-none py-2.5 px-1 max-h-40 focus:outline-none"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors cursor-pointer shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{copy.chat.stop}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendMessageInternal(input, attachments, activeId)}
                  disabled={!input.trim() && attachments.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:bg-white/[0.06] disabled:text-zinc-500 text-xs font-medium text-white transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{copy.chat.send}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
