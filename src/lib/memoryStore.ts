import type { UserMemoryItem } from '../types/nova';

const LOCAL_MEMORY_KEY = 'nova_user_memory_v1';
const MAX_MEMORY_ITEMS = 25;

export function loadLocalMemory(): UserMemoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_MEMORY_KEY);
    if (!raw) return [];
    return parseSerializedMemory(raw);
  } catch {
    return [];
  }
}

export function saveLocalMemory(items: UserMemoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_MEMORY_KEY, serializeMemory(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function parseSerializedMemory(raw: string | null | undefined): UserMemoryItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is UserMemoryItem =>
          Boolean(x) &&
          typeof x === 'object' &&
          typeof (x as UserMemoryItem).id === 'string' &&
          typeof (x as UserMemoryItem).text === 'string' &&
          (x as UserMemoryItem).text.trim().length > 0
      )
      .slice(0, MAX_MEMORY_ITEMS)
      .map((x) => ({
        id: x.id.slice(0, 48),
        text: x.text.trim().slice(0, 200),
        category:
          x.category === 'name' ||
          x.category === 'profile' ||
          x.category === 'preference' ||
          x.category === 'fact'
            ? x.category
            : 'fact',
        updatedAt: typeof x.updatedAt === 'number' ? x.updatedAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

export function serializeMemory(items: UserMemoryItem[]): string {
  const compact = items.slice(0, MAX_MEMORY_ITEMS).map((item) => ({
    id: item.id,
    text: item.text.trim().slice(0, 140),
    category: item.category,
    updatedAt: item.updatedAt,
  }));
  let json = JSON.stringify(compact);
  while (json.length > 3850 && compact.length > 1) {
    compact.pop();
    json = JSON.stringify(compact);
  }
  return json;
}

export function mergeMemoryLists(
  localItems: UserMemoryItem[],
  cloudItems: UserMemoryItem[]
): UserMemoryItem[] {
  const map = new Map<string, UserMemoryItem>();
  for (const item of [...cloudItems, ...localItems]) {
    const key =
      item.category === 'name'
        ? '__user_name__'
        : item.text.toLowerCase().replace(/\s+/g, ' ').trim();
    const existing = map.get(key);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      map.set(key, item);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_MEMORY_ITEMS);
}

function makeMemoryId(prefix: string): string {
  return `mem_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function cleanCapture(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[.,!؟،؛:"'`()[\]{}]+$/g, '')
    .trim()
    .slice(0, 110);
}

/**
 * Automatically extracts personal details (name, age, city, role, preferences, explicit "remember")
 * from Arabic or English user messages without extra API latency.
 */
export function extractMemoryFromMessage(message: string): Array<Omit<UserMemoryItem, 'id' | 'updatedAt'>> {
  const text = message.trim();
  if (!text || text.length < 4 || text.length > 900) return [];
  // Ignore obvious questions about NOVA's own identity/founder
  if (/(who\s+(made|created|founded)|من\s+(هو\s+)?(مؤسس|صانع|مطور)|مؤسس\s+نوفا)/i.test(text)) {
    return [];
  }

  const found: Array<Omit<UserMemoryItem, 'id' | 'updatedAt'>> = [];

  // 1) User's Name (AR & EN)
  const arNameMatch = text.match(/(?:اسمي|أنا\s+اسمي|انا\s+اسمي|ناديني|كلمني\s+بـ?|ادعني)\s+([^\d.,!؟،؛\n]{2,32})/i);
  const enNameMatch = text.match(/(?:my\s+name\s+is|i\s+am\s+called|call\s+me)\s+([A-Za-z][A-Za-z\s'-]{1,32})/i);
  if (arNameMatch?.[1]) {
    const name = cleanCapture(arNameMatch[1].split(/\s+(?:و|من|عندي|عمري|وبحب|وأنا|وانا)\s+/)[0]);
    if (name.length >= 2 && name.length <= 28 && !/^(هو|هي|ايه|إيه|مين|نوفا)$/i.test(name)) {
      found.push({ category: 'name', text: `اسم المستخدم: ${name}` });
    }
  } else if (enNameMatch?.[1]) {
    const name = cleanCapture(enNameMatch[1].split(/\s+(?:and|from|i'm|im|who)\s+/i)[0]);
    if (name.length >= 2 && name.length <= 28 && !/^(nova|bot|ai|the|a|an)$/i.test(name)) {
      found.push({ category: 'name', text: `User's name is ${name}` });
    }
  }

  // 2) Age (AR & EN)
  const arAgeMatch = text.match(/(?:عمري|عندي|سني)\s+(\d{1,2})\s*(?:سنة|سنه|عاماً|عاما|عام|سنين)/i);
  const enAgeMatch = text.match(/(?:i\s*'?m|i\s+am)\s+(\d{1,2})\s*(?:years?\s+old|yo)\b/i);
  if (arAgeMatch?.[1]) {
    found.push({ category: 'profile', text: `عمر المستخدم: ${arAgeMatch[1]} سنة` });
  } else if (enAgeMatch?.[1]) {
    found.push({ category: 'profile', text: `User is ${enAgeMatch[1]} years old` });
  }

  // 3) Location / Country (AR & EN)
  const arLocMatch = text.match(/(?:أنا\s+من|انا\s+من|أعيش\s+في|اعيش\s+في|عايش\s+في|مقيم\s+في|ساكن\s+في)\s+([^\d.,!؟،؛\n]{2,36})/i);
  const enLocMatch = text.match(/(?:i\s+live\s+in|i\s+am\s+from|i\s*'?m\s+from|based\s+in)\s+([A-Za-z][A-Za-z\s,'-]{1,36})/i);
  if (arLocMatch?.[1]) {
    const loc = cleanCapture(arLocMatch[1].split(/\s+(?:و|وبحب|وأحب|وعندي|وعمري)\s+/)[0]);
    if (loc.length >= 2) {
      found.push({ category: 'profile', text: `مكان المستخدم: ${loc}` });
    }
  } else if (enLocMatch?.[1]) {
    const loc = cleanCapture(enLocMatch[1].split(/\s+(?:and|but|i\s+)\s*/i)[0]);
    if (loc.length >= 2) {
      found.push({ category: 'profile', text: `User is from / lives in ${loc}` });
    }
  }

  // 4) Preferences / Likes (AR & EN)
  const arPrefMatch = text.match(/(?:أحب|احب|أفضل|افضل|بحب|أعشق|هوايتي|لوني\s+المفضل)\s+([^.,!؟،؛\n]{3,65})/i);
  const enPrefMatch = text.match(/(?:i\s+(?:really\s+)?(?:like|love|prefer)|my\s+favorite\s+[a-z]+\s+is)\s+([^.,!?\n]{3,65})/i);
  if (arPrefMatch?.[1] && !/(?:أعرف|اعرف|أسأل|اسأل|تفهم|تساعد|تكتب|تصمم|تعمل)/i.test(arPrefMatch[1])) {
    const pref = cleanCapture(arPrefMatch[1]);
    if (pref.length >= 3) {
      found.push({ category: 'preference', text: `تفضيل المستخدم: ${pref}` });
    }
  } else if (enPrefMatch?.[1] && !/^(to\s+ask|to\s+know|you\s+to|if\s+you)/i.test(enPrefMatch[1])) {
    const pref = cleanCapture(enPrefMatch[1]);
    if (pref.length >= 3) {
      found.push({ category: 'preference', text: `User preference: ${pref}` });
    }
  }

  // 5) Explicit "Remember that..." (AR & EN)
  const arRememberMatch = text.match(/(?:تذكر\s+(?:أن|ان|إني|اني)?|احفظ\s+(?:أن|ان|عندي)?|لا\s+تنسى?\s+(?:أن|ان)?)\s+([^.!؟\n]{4,110})/i);
  const enRememberMatch = text.match(/(?:remember\s+(?:that)?|don'?t\s+forget\s+(?:that)?|keep\s+in\s+mind\s+(?:that)?)\s+([^.!?\n]{4,110})/i);
  if (arRememberMatch?.[1]) {
    const fact = cleanCapture(arRememberMatch[1]);
    if (fact.length >= 4) {
      found.push({ category: 'fact', text: fact });
    }
  } else if (enRememberMatch?.[1]) {
    const fact = cleanCapture(enRememberMatch[1]);
    if (fact.length >= 4) {
      found.push({ category: 'fact', text: fact });
    }
  }

  // 6) School Grade / Study Level / Education (AR & EN)
  const arGradeMatch = text.match(/(?:أنا\s+في\s+الصف|انا\s+في\s+الصف|في\s+الصف|أدرس\s+في\s+الصف|في\s+سنة|أنا\s+في\s+المرحلة|أدرس\s+في|طالب\s+في)\s+([^.,!؟،؛\n]{2,45})/i);
  const enGradeMatch = text.match(/(?:i\s*'?m\s+in\s+grade|i\s+am\s+in\s+grade|studying\s+in|in\s+my\s+(?:1st|2nd|3rd|4th)\s+year|student\s+at)\s+([A-Za-z0-9][A-Za-z0-9\s-]{1,40})/i);
  if (arGradeMatch?.[1]) {
    const grade = cleanCapture(arGradeMatch[1]);
    if (grade.length >= 2) {
      found.push({ category: 'profile', text: `المرحلة الدراسية: ${grade}` });
    }
  } else if (enGradeMatch?.[1]) {
    const grade = cleanCapture(enGradeMatch[1]);
    if (grade.length >= 2) {
      found.push({ category: 'profile', text: `Student Grade/Year: ${grade}` });
    }
  }

  // 7) Interests & Hobbies (AR & EN)
  const arInterestMatch = text.match(/(?:أهتم\s+بـ?|اهتمامي\s+(?:هو|في)?|مهتم\s+بـ?|هوايتي\s+(?:هي|في)?|شغوف\s+بـ?|بحب\s+أتعلم|بحب\s+اتعلم)\s+([^.,!؟،؛\n]{3,65})/i);
  const enInterestMatch = text.match(/(?:i\s*'?m\s+interested\s+in|my\s+interests?\s+(?:are|is)|my\s+hobby\s+is|passionate\s+about)\s+([^.,!?\n]{3,65})/i);
  if (arInterestMatch?.[1]) {
    const interest = cleanCapture(arInterestMatch[1]);
    if (interest.length >= 3) {
      found.push({ category: 'preference', text: `اهتمام المستخدم: ${interest}` });
    }
  } else if (enInterestMatch?.[1]) {
    const interest = cleanCapture(enInterestMatch[1]);
    if (interest.length >= 3) {
      found.push({ category: 'preference', text: `User interest: ${interest}` });
    }
  }

  // 8) Profession / Student (AR & EN)
  const arJobMatch = text.match(/(?:أعمل\s+كـ?|اعمل\s+كـ?|شغال|أنا\s+طالب|انا\s+طالب|أنا\s+مطور|انا\s+مطور|أنا\s+مبرمج|انا\s+مبرمج|أنا\s+مهندس|انا\s+مهندس|أنا\s+مصمم|انا\s+مصمم)\s*([^.,!؟،؛\n]{0,40})/i);
  if (arJobMatch) {
    const whole = cleanCapture(arJobMatch[0]);
    if (whole.length >= 5) {
      found.push({ category: 'profile', text: `خلفية المستخدم: ${whole}` });
    }
  }
  const enJobMatch = text.match(/(?:i\s+work\s+as\s+(?:a|an)?|i\s+am\s+(?:a|an)\s+(?:student|developer|engineer|designer|programmer|doctor|teacher|writer|artist))\s*([^.,!?\n]{0,40})/i);
  if (enJobMatch) {
    const whole = cleanCapture(enJobMatch[0]);
    if (whole.length >= 6) {
      found.push({ category: 'profile', text: `User background: ${whole}` });
    }
  }

  return found;
}

export function upsertMemoryItems(
  current: UserMemoryItem[],
  incoming: Array<Omit<UserMemoryItem, 'id' | 'updatedAt'>>
): { updated: UserMemoryItem[]; added: UserMemoryItem[] } {
  if (incoming.length === 0) return { updated: current, added: [] };
  const now = Date.now();
  let next = [...current];
  const added: UserMemoryItem[] = [];

  for (const candidate of incoming) {
    const normalized = candidate.text.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!normalized) continue;

    if (candidate.category === 'name') {
      const existingIdx = next.findIndex((i) => i.category === 'name');
      if (existingIdx >= 0 && next[existingIdx].text.toLowerCase() === normalized) {
        continue;
      }
      const newItem: UserMemoryItem = {
        id: existingIdx >= 0 ? next[existingIdx].id : makeMemoryId('name'),
        text: candidate.text,
        category: 'name',
        updatedAt: now,
      };
      if (existingIdx >= 0) {
        next[existingIdx] = newItem;
      } else {
        next = [newItem, ...next];
      }
      added.push(newItem);
      continue;
    }

    const dup = next.some((i) => i.text.toLowerCase().replace(/\s+/g, ' ').trim() === normalized);
    if (dup) continue;

    const newItem: UserMemoryItem = {
      id: makeMemoryId(candidate.category),
      text: candidate.text,
      category: candidate.category,
      updatedAt: now,
    };
    next = [newItem, ...next];
    added.push(newItem);
  }

  return {
    updated: next.slice(0, MAX_MEMORY_ITEMS),
    added,
  };
}

export function createManualMemoryItem(text: string): UserMemoryItem {
  return {
    id: makeMemoryId('fact'),
    text: text.trim().slice(0, 140),
    category: 'fact',
    updatedAt: Date.now(),
  };
}

export function getRememberedName(items: UserMemoryItem[]): string | null {
  const nameItem = items.find((i) => i.category === 'name');
  if (!nameItem) return null;
  const parts = nameItem.text.split(/[:]/);
  if (parts.length >= 2) return parts.slice(1).join(':').trim();
  const enParts = nameItem.text.match(/is\s+(.+)$/i);
  return enParts?.[1]?.trim() || null;
}
