export type AppView = 'home' | 'chat' | 'studio' | 'admin' | 'builder' | 'agent';
export type UILanguage = 'en' | 'ar';
export type ProviderId = 'gemini';

export type ImageEditOperation =
  | 'custom'
  | 'background_replace'
  | 'background_remove'
  | 'clothing_edit'
  | 'lighting_improve'
  | 'object_remove'
  | 'restoration'
  | 'cinematic'
  | 'artistic'
  | 'variation';

export interface ProviderModelInfo {
  id: string;
  label: string;
  description: string;
  tier: 'fast' | 'standard' | 'advanced';
  supportsThinking: boolean;
  supportsVision: boolean;
  defaultThinking?: 'minimal' | 'low' | 'medium' | 'high';
}

export interface ImageModelInfo {
  id: string;
  label: string;
  description: string;
  supportsResolution: boolean;
}

export interface ProviderStatusInfo {
  id: ProviderId;
  name: string;
  configured: boolean;
  statusLabel: string;
  models: ProviderModelInfo[];
  imageModels?: ImageModelInfo[];
}

export interface PlatformRuntimeSettings {
  defaultProvider: ProviderId;
  defaultChatModel: string;
  defaultImageModel: string;
  maintenanceMode: boolean;
  updatedAt: string;
}

export interface ChatAttachment {
  name: string;
  mimeType: string;
  data: string; // raw base64
  previewUrl?: string;
}

export interface SnapSolveResult {
  status: 'solved' | 'retake_needed';
  retake_message?: string;
  detected_question_label: string;
  extracted_text: string;
  instant_answer: string;
  step_by_step: string[];
  attempt_feedback?: string;
  imagePreviewUrl?: string; // Ephemeral in-memory preview
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: ProviderId;
  model?: string;
  attachmentNames?: string[];
  createdAt: number;
  isError?: boolean;
  liked?: boolean;
  snapSolve?: SnapSolveResult;
}

export interface UserMemoryItem {
  id: string;
  text: string;
  category: 'name' | 'profile' | 'preference' | 'fact';
  updatedAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  provider: ProviderId;
  model: string;
  messageCount: number;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface ImageHistoryItem {
  id: string;
  localCacheId: string;
  mode: 'generate' | 'edit';
  operation: ImageEditOperation;
  prompt: string;
  model: string;
  aspectRatio: string;
  preserveIdentity: boolean;
  createdAt: number;
  resultUrl?: string;
  originalUrl?: string;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  preferredLanguage: UILanguage;
  role: 'user' | 'admin';
  memoryNotes?: string;
  isSubscribed?: boolean;
  subscriptionExpiry?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  userEmail?: string;
  senderPhone: string;
  receiptImage?: string;
  amount: number;
  currency: 'EGP';
  status: 'active' | 'pending' | 'rejected' | 'revoked';
  createdAt: unknown;
}

export interface AIAgentRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  tone: string;
  enableSearch: boolean;
  systemInstruction: string;
  createdAt: unknown;
  updatedAt?: unknown;
  expiresAt?: number;
}

export interface ServerErrorLog {
  id: string;
  timestamp: string;
  category: string;
  provider?: string;
  statusCode?: number;
  message: string;
}

export interface AdminOverviewPayload {
  adminEmail: string | null;
  metrics: {
    chatRequests: number;
    chatErrors: number;
    imageGenerations: number;
    imageEdits: number;
    imageErrors: number;
    authChecks: number;
    lastActivityAt: string | null;
    startedAt: string;
  };
  providers: ProviderStatusInfo[];
  settings: PlatformRuntimeSettings;
  logs: ServerErrorLog[];
}
