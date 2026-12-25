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
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AIAgentRecord,
  ChatMessage,
  Conversation,
  ImageEditOperation,
  ImageHistoryItem,
  ProviderId,
  SubscriptionRecord,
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

// Session-based unique visitor counter
export async function trackUniqueVisitorSession(): Promise<void> {
  if (typeof window === 'undefined') return;
  const sessionKey = 'nova_visitor_tracked_2026';
  if (sessionStorage.getItem(sessionKey)) return;

  try {
    sessionStorage.setItem(sessionKey, '1');
    const statsRef = doc(db, 'analytics', 'site_stats');
    const snap = await getDoc(statsRef);
    if (!snap.exists()) {
      await setDoc(statsRef, { totalVisits: 1, updatedAt: serverTimestamp() });
    } else {
      await updateDoc(statsRef, { totalVisits: increment(1), updatedAt: serverTimestamp() });
    }
  } catch (err) {
    sessionStorage.removeItem(sessionKey);
    console.warn('Failed to track visitor session:', err);
  }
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
      isSubscribed: false,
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
      isSubscribed: false,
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
      return {
        id: d.id,
        role: data.role === 'assistant' ? 'assistant' : 'user',
        content: String(data.content || ''),
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudConversation(uid: string, title: string, model: string): Promise<Conversation> {
  const safeUid = sanitizeDocId(uid);
  const convId = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${safeUid}/conversations/${convId}`;
  const now = Date.now();

  try {
    await setDoc(doc(db, 'users', safeUid, 'conversations', convId), {
      ownerId: safeUid,
      title: title.slice(0, 100),
      provider: 'gemini',
      model,
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: convId,
      title,
      provider: 'gemini',
      model,
      messageCount: 0,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCloudMessage(
  uid: string,
  conversationId: string,
  msg: { id: string; role: 'user' | 'assistant'; content: string; model?: string }
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(conversationId);
  const msgId = sanitizeDocId(msg.id);
  const path = `users/${safeUid}/conversations/${safeConvId}/messages/${msgId}`;

  try {
    await setDoc(doc(db, 'users', safeUid, 'conversations', safeConvId, 'messages', msgId), {
      ownerId: safeUid,
      role: msg.role,
      content: msg.content.slice(0, 32000),
      model: msg.model || 'gemini-3.5-flash-lite',
      createdAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'users', safeUid, 'conversations', safeConvId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renameCloudConversation(uid: string, conversationId: string, title: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(conversationId);
  const path = `users/${safeUid}/conversations/${safeConvId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'conversations', safeConvId), {
      title: title.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudConversation(uid: string, conversationId: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeConvId = sanitizeDocId(conversationId);
  const path = `users/${safeUid}/conversations/${safeConvId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'conversations', safeConvId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveImageHistoryMetadata(
  uid: string,
  item: ImageHistoryItem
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

export async function loadImageHistoryMetadata(uid: string): Promise<ImageHistoryItem[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/imageHistory`;
  try {
    const q = query(collection(db, 'users', safeUid, 'imageHistory'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        localCacheId: data.localCacheId || d.id,
        mode: data.mode || 'generate',
        operation: data.operation || 'custom',
        prompt: data.prompt || '',
        model: data.model || '',
        aspectRatio: data.aspectRatio || '1:1',
        preserveIdentity: Boolean(data.preserveIdentity),
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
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

export async function getUserSubscriptionStatus(uid: string): Promise<{ isSubscribed: boolean; expiryDate?: Date }> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return { isSubscribed: false };
    const data = snap.data();
    if (!data?.isSubscribed) return { isSubscribed: false };

    if (data.subscriptionExpiry) {
      const ms = toMillis(data.subscriptionExpiry);
      if (ms < Date.now()) {
        return { isSubscribed: false, expiryDate: new Date(ms) };
      }
      return { isSubscribed: true, expiryDate: new Date(ms) };
    }
    return { isSubscribed: true };
  } catch (error) {
    console.warn('Failed to check subscription status:', error);
    return { isSubscribed: false };
  }
}

export async function getUserLatestSubscription(uid: string): Promise<SubscriptionRecord | null> {
  const safeUid = sanitizeDocId(uid);
  try {
    const q = query(collection(db, 'subscriptions'), where('userId', '==', safeUid), limit(20));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const list: SubscriptionRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: data.userId,
        userEmail: data.userEmail,
        senderPhone: data.senderPhone,
        receiptImage: data.receiptImage,
        amount: data.amount,
        currency: data.currency,
        status: data.status,
        createdAt: toMillis(data.createdAt),
      };
    });
    list.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    return list[0] || null;
  } catch (error) {
    console.warn('Failed to load user latest subscription:', error);
    return null;
  }
}

export async function activateVodafoneSubscription(params: {
  userId: string;
  userEmail?: string;
  senderPhone: string;
  receiptImageBase64?: string;
}): Promise<SubscriptionRecord> {
  const safeUid = sanitizeDocId(params.userId);
  const cleanPhone = params.senderPhone.trim().replace(/[^0-9]/g, '');
  if (!/^(010|011|012|015)[0-9]{8}$/.test(cleanPhone)) {
    throw new Error('رقم الهاتف المصري غير صحيح. يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ومكون من 11 رقماً.');
  }
  if (params.receiptImageBase64 && params.receiptImageBase64.length > 900000) {
    throw new Error('حجم صورة الإيصال كبير جداً بعد الضغط. يرجى رفع صورة أصغر حجماً.');
  }

  // Anti-duplicate guard: block sending a second request while one is already pending review
  const latest = await getUserLatestSubscription(safeUid);
  if (latest && latest.status === 'pending') {
    throw new Error('لديك طلب اشتراك قيد المراجعة بالفعل. يرجى انتظار تأكيد الإدارة قبل إرسال طلب جديد.');
  }

  const subId = `sub_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const path = `subscriptions/${subId}`;

  const subPayload: Record<string, unknown> = {
    id: subId,
    userId: safeUid,
    senderPhone: cleanPhone,
    amount: 250,
    currency: 'EGP',
    status: 'pending',
    createdAt: serverTimestamp(),
  };

  if (params.userEmail) {
    subPayload.userEmail = params.userEmail.slice(0, 160);
  }
  if (params.receiptImageBase64) {
    subPayload.receiptImage = params.receiptImageBase64;
  }

  try {
    await setDoc(doc(db, 'subscriptions', subId), subPayload);

    return {
      id: subId,
      userId: safeUid,
      userEmail: params.userEmail,
      senderPhone: cleanPhone,
      receiptImage: params.receiptImageBase64,
      amount: 250,
      currency: 'EGP',
      status: 'pending',
      createdAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function parseOptionalMillis(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return undefined;
}

export async function loadUserAgents(ownerId: string): Promise<AIAgentRecord[]> {
  const safeOwnerId = sanitizeDocId(ownerId);
  const path = 'agents';
  try {
    const q = query(
      collection(db, 'agents'),
      where('ownerId', '==', safeOwnerId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name,
        description: data.description,
        tone: data.tone,
        enableSearch: Boolean(data.enableSearch),
        systemInstruction: data.systemInstruction,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
        expiresAt: parseOptionalMillis(data.expiresAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllAgentsForAdmin(): Promise<AIAgentRecord[]> {
  const path = 'agents';
  try {
    const q = query(collection(db, 'agents'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name,
        description: data.description,
        tone: data.tone,
        enableSearch: Boolean(data.enableSearch),
        systemInstruction: data.systemInstruction,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
        expiresAt: parseOptionalMillis(data.expiresAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getAIAgentById(agentId: string): Promise<AIAgentRecord | null> {
  const safeId = sanitizeDocId(agentId);
  const path = `agents/${safeId}`;
  try {
    const snap = await getDoc(doc(db, 'agents', safeId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      ownerId: data.ownerId,
      name: data.name,
      description: data.description,
      tone: data.tone,
      enableSearch: Boolean(data.enableSearch),
      systemInstruction: data.systemInstruction,
      createdAt: toMillis(data.createdAt),
      updatedAt: toMillis(data.updatedAt),
      expiresAt: parseOptionalMillis(data.expiresAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAIAgent(agent: {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  tone: string;
  enableSearch: boolean;
  systemInstruction: string;
  expiresAt?: number;
}): Promise<void> {
  const safeId = sanitizeDocId(agent.id);
  const safeOwnerId = sanitizeDocId(agent.ownerId);
  const path = `agents/${safeId}`;

  try {
    const docRef = doc(db, 'agents', safeId);
    const existing = await getDoc(docRef);

    const payload: Record<string, unknown> = {
      id: safeId,
      ownerId: safeOwnerId,
      name: agent.name.trim().slice(0, 100),
      description: agent.description.trim().slice(0, 2000),
      tone: agent.tone.trim().slice(0, 50),
      enableSearch: Boolean(agent.enableSearch),
      systemInstruction: agent.systemInstruction.trim().slice(0, 10000),
      createdAt: existing.exists() ? (existing.data().createdAt || serverTimestamp()) : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (typeof agent.expiresAt === 'number' && Number.isFinite(agent.expiresAt) && agent.expiresAt > 0) {
      payload.expiresAt = Math.floor(agent.expiresAt);
    }

    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAIAgent(agentId: string): Promise<void> {
  const safeId = sanitizeDocId(agentId);
  const path = `agents/${safeId}`;
  try {
    await deleteDoc(doc(db, 'agents', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAllSubscriptions(): Promise<SubscriptionRecord[]> {
  const path = 'subscriptions';
  try {
    const q = query(collection(db, 'subscriptions'), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: data.userId,
        userEmail: data.userEmail,
        senderPhone: data.senderPhone,
        receiptImage: data.receiptImage,
        amount: data.amount,
        currency: data.currency,
        status: data.status,
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllSupportMessages(): Promise<Array<{ id: string; userId: string; name: string; contactInfo: string; message: string; status: string; createdAt: number }>> {
  const path = 'support_messages';
  try {
    const q = query(collection(db, 'support_messages'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: data.userId,
        name: data.name,
        contactInfo: data.contactInfo,
        message: data.message,
        status: data.status || 'unread',
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    return [];
  }
}

export async function markSupportMessageResolved(msgId: string): Promise<void> {
  const safeId = sanitizeDocId(msgId);
  try {
    await updateDoc(doc(db, 'support_messages', safeId), {
      status: 'resolved',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Failed to mark support message resolved:', error);
  }
}

export async function loadSiteStats(): Promise<{ totalVisits: number }> {
  try {
    const snap = await getDoc(doc(db, 'analytics', 'site_stats'));
    if (!snap.exists()) return { totalVisits: 1 };
    return { totalVisits: Number(snap.data()?.totalVisits || 1) };
  } catch {
    return { totalVisits: 1 };
  }
}

export async function updateSubscriptionStatus(
  subId: string,
  userId: string,
  status: 'active' | 'pending' | 'rejected' | 'revoked'
): Promise<void> {
  const safeSubId = sanitizeDocId(subId);
  const safeUid = sanitizeDocId(userId);
  try {
    const subUpdatePayload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'subscriptions', safeSubId), subUpdatePayload);

    const userUpdatePayload: Record<string, unknown> = {
      isSubscribed: status === 'active',
      updatedAt: serverTimestamp(),
    };
    const newExpiryMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
    if (status === 'active') {
      userUpdatePayload.subscriptionExpiry = Timestamp.fromMillis(newExpiryMs);
    }
    await updateDoc(doc(db, 'users', safeUid), userUpdatePayload);

    // Sync expiresAt (+30 days) on ALL existing agents owned by this user immediately on renewal
    if (status === 'active') {
      try {
        const agentsQuery = query(collection(db, 'agents'), where('ownerId', '==', safeUid));
        const agentsSnap = await getDocs(agentsQuery);
        await Promise.all(
          agentsSnap.docs.map((agentDoc) =>
            updateDoc(doc(db, 'agents', agentDoc.id), {
              expiresAt: newExpiryMs,
              updatedAt: serverTimestamp(),
            })
          )
        );
      } catch (agentSyncError) {
        console.warn('Failed to sync expiresAt on user agents:', agentSyncError);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `subscriptions/${safeSubId}`);
  }
}
