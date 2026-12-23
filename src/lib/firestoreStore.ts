import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  ChatMessage,
  Conversation,
  ImageEditOperation,
  ImageHistoryItem,
  ProviderId,
  UILanguage,
  UserProfileRecord,
} from '../types/nova';

function toMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'number') return val;
  return Date.now();
}

function sanitizeDocId(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  return clean || `id_${Date.now()}`;
}

export async function ensureUserProfile(user: User, preferredLanguage: UILanguage): Promise<UserProfileRecord> {
  const uid = sanitizeDocId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfileRecord;
      return data;
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'NOVA User').slice(0, 80);
    const profilePayload: Record<string, unknown> = {
      uid,
      displayName,
      preferredLanguage,
      role: 'user',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.email) profilePayload.email = user.email.slice(0, 160);
    if (user.photoURL) profilePayload.photoURL = user.photoURL.slice(0, 500);

    await setDoc(ref, profilePayload);
    return {
      uid,
      displayName,
      email: user.email || undefined,
      photoURL: user.photoURL || undefined,
      preferredLanguage,
      role: 'user',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfilePrefs(
  uid: string,
  updates: { displayName?: string; preferredLanguage?: UILanguage }
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName) payload.displayName = updates.displayName.trim().slice(0, 80);
  if (updates.preferredLanguage) payload.preferredLanguage = updates.preferredLanguage;

  try {
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserMemoryNotes(uid: string): Promise<string | null> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return null;
    const raw = snap.data()?.memoryNotes;
    return typeof raw === 'string' ? raw : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserMemoryNotes(uid: string, serialized: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  const safeValue = serialized.slice(0, 3950);
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      memoryNotes: safeValue,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserConversations(uid: string): Promise<Conversation[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'conversations'),
      where('ownerId', '==', safeUid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'New Conversation'),
        provider: (data.provider as ProviderId) || 'gemini',
        model: String(data.model || 'gemini-helium'),
        messageCount: Number(data.messageCount || 0),
        messages: [],
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadConversationMessages(uid: string, conversationId: string): Promise<ChatMessage[]> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(conversationId);
  const path = `users/${safeUid}/conversations/${safeConvId}/messages`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', safeUid),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawAtt = typeof data.attachmentNames === 'string' && data.attachmentNames ? data.attachmentNames.split(' | ') : undefined;
      return {
        id: d.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: String(data.content || ''),
        provider: data.provider as ProviderId | undefined,
        model: data.model ? String(data.model) : undefined,
        attachmentNames: rawAtt,
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudConversation(
  uid: string,
  conv: { id: string; title: string; provider: ProviderId; model: string }
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(conv.id);
  const path = `users/${safeUid}/conversations/${safeConvId}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'conversations', safeConvId), {
      ownerId: safeUid,
      title: (conv.title.trim() || 'New Conversation').slice(0, 120),
      provider: conv.provider,
      model: conv.model.slice(0, 80),
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameCloudConversation(uid: string, convId: string, title: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(convId);
  const path = `users/${safeUid}/conversations/${safeConvId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'conversations', safeConvId), {
      title: (title.trim() || 'Untitled').slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudConversation(uid: string, convId: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(convId);
  const path = `users/${safeUid}/conversations/${safeConvId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'conversations', safeConvId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudMessage(
  uid: string,
  convId: string,
  message: ChatMessage
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(convId);
  const safeMsgId = sanitizeDocId(message.id);
  const path = `users/${safeUid}/conversations/${safeConvId}/messages/${safeMsgId}`;

  const payload: Record<string, unknown> = {
    ownerId: safeUid,
    role: message.role,
    content: message.content.slice(0, 32000),
    createdAt: serverTimestamp(),
  };
  if (message.provider) payload.provider = message.provider;
  if (message.model) payload.model = message.model.slice(0, 80);
  if (message.attachmentNames && message.attachmentNames.length > 0) {
    payload.attachmentNames = message.attachmentNames.join(' | ').slice(0, 400);
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'conversations', safeConvId, 'messages', safeMsgId), payload);
    await updateDoc(doc(db, 'users', safeUid, 'conversations', safeConvId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadImageHistoryMetadata(uid: string): Promise<ImageHistoryItem[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/imageHistory`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'imageHistory'),
      where('ownerId', '==', safeUid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        localCacheId: String(data.localCacheId || d.id),
        mode: data.mode === 'edit' ? 'edit' : 'generate',
        operation: (data.operation as ImageEditOperation) || 'custom',
        prompt: String(data.prompt || ''),
        model: String(data.model || 'gemini-3.1-flash-lite-image'),
        aspectRatio: String(data.aspectRatio || '1:1'),
        preserveIdentity: Boolean(data.preserveIdentity),
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveImageHistoryMetadata(
  uid: string,
  item: Omit<ImageHistoryItem, 'resultUrl' | 'originalUrl' | 'createdAt'>
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(item.id);
  const safeCacheId = sanitizeDocId(item.localCacheId);
  const path = `users/${safeUid}/imageHistory/${safeId}`;
  try {
    await setDoc(doc(db, 'users', safeUid, 'imageHistory', safeId), {
      ownerId: safeUid,
      localCacheId: safeCacheId,
      mode: item.mode,
      operation: item.operation,
      prompt: item.prompt.slice(0, 1200),
      model: item.model.slice(0, 80),
      aspectRatio: item.aspectRatio.slice(0, 20),
      preserveIdentity: item.preserveIdentity,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteImageHistoryMetadata(uid: string, id: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(id);
  const path = `users/${safeUid}/imageHistory/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'imageHistory', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAllUsersForAdmin(): Promise<UserProfileRecord[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfileRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
