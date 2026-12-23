export type ProviderId = 'gemini';

export interface PlatformRuntimeSettings {
  defaultProvider: ProviderId;
  defaultChatModel: string;
  defaultImageModel: string;
  maintenanceMode: boolean;
  updatedAt: string;
}

const DEFAULT_BOOTSTRAP_ADMINS = ['adam776432@gmail.com'];

export function getAdminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_BOOTSTRAP_ADMINS, ...fromEnv]));
}

export function getFirebaseProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0047071511';
}

export const runtimeSettings: PlatformRuntimeSettings = {
  defaultProvider: 'gemini',
  defaultChatModel: 'gemini-3.5-flash-lite',
  defaultImageModel: 'gemini-3.1-flash-lite-image',
  maintenanceMode: false,
  updatedAt: new Date().toISOString(),
};

export function isProviderConfigured(provider: ProviderId): boolean {
  return provider === 'gemini' && Boolean(process.env.GEMINI_API_KEY?.trim());
}

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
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

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const MAX_UPLOAD_BASE64_BYTES = 10 * 1024 * 1024; // ~7.5MB raw binary
export const MAX_IMAGE_BASE64_BYTES = 12 * 1024 * 1024; // ~9MB raw binary
