import type { UILanguage } from '../types/nova';

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

export function hasArabicText(text: string): boolean {
  if (!text) return false;
  const sample = text.slice(0, 240);
  const arabicMatches = sample.match(/[\u0600-\u06FF]/g) || [];
  const latinMatches = sample.match(/[A-Za-z]/g) || [];
  return ARABIC_CHAR_REGEX.test(sample) && arabicMatches.length >= latinMatches.length * 0.4;
}

export const UI_COPY: Record<
  UILanguage,
  {
    nav: { home: string; chat: string; studio: string; admin: string; signIn: string; openChat: string; account: string };
    hero: {
      eyebrow: string;
      title: string;
      subtitle: string;
      installBtn: string;
      installedLabel: string;
      chatCta: string;
      studioCta: string;
    };
    home: {
      chatTitle: string;
      chatDesc: string;
      studioTitle: string;
      studioDesc: string;
      archTitle: string;
      archDesc: string;
      founderTitle: string;
      founderQuote: string;
      founderNote: string;
      tryPrompt: string;
    };
    chat: {
      newChat: string;
      searchPlaceholder: string;
      emptyTitle: string;
      emptySubtitle: string;
      inputPlaceholder: string;
      send: string;
      stop: string;
      copy: string;
      copied: string;
      regenerate: string;
      rename: string;
      delete: string;
      attach: string;
      noHistory: string;
      thinkingDepth: string;
      providerNotConfigured: string;
      guestSyncNote: string;
    };
    studio: {
      title: string;
      subtitle: string;
      modeGenerate: string;
      modeEdit: string;
      promptLabel: string;
      promptGenPlaceholder: string;
      promptEditPlaceholder: string;
      operationLabel: string;
      preserveIdentityLabel: string;
      preserveIdentityHint: string;
      uploadPrompt: string;
      loadSample: string;
      generateBtn: string;
      editBtn: string;
      processing: string;
      download: string;
      useAsInput: string;
      beforeLabel: string;
      afterLabel: string;
      historyTitle: string;
      historyEmpty: string;
    };
    offline: string;
  }
> = {
  en: {
    nav: {
      home: 'Overview',
      chat: 'Chat',
      studio: 'Image Studio',
      admin: 'Admin',
      signIn: 'Sign In',
      openChat: 'Open Chat',
      account: 'Account',
    },
    hero: {
      eyebrow: 'Independent Artificial Intelligence Platform',
      title: 'Intelligence designed for clarity, precision, and visual craft.',
      subtitle:
        'NOVA AI brings together advanced bilingual reasoning, multimodal understanding, and identity-preserving image editing in one installable workspace founded by Adam Mohamed Ibrahim.',
      installBtn: 'حمّل الآن',
      installedLabel: 'App Installed',
      chatCta: 'Start Conversation',
      studioCta: 'Open Image Studio',
    },
    home: {
      chatTitle: 'NOVA Chat',
      chatDesc:
        'Stream fast, context-aware conversations in fluent English and Arabic with automatic RTL typography, syntax-highlighted code, document analysis, and vision uploads.',
      studioTitle: 'NOVA Image Studio',
      studioDesc:
        'Generate original imagery and perform genuine AI photo edits — background replacement, clothing updates, relighting, object removal, and restoration — conditioned to preserve facial identity.',
      archTitle: 'Powered Exclusively by Google Gemini',
      archDesc:
        'Direct server-side streaming integration with the latest Google Gemini models — optimized for near-zero delay across Arabic, English, code, vision, and image synthesis.',
      founderTitle: 'Founded by Adam Mohamed Ibrahim',
      founderQuote:
        'My creator and founder is Adam Mohamed Ibrahim, a 13-year-old Egyptian developer who created NOVA AI.',
      founderNote:
        'NOVA AI is an independent software platform powered by the official Google Gemini API rather than custom-trained base models.',
      tryPrompt: 'Try in Chat',
    },
    chat: {
      newChat: 'New Chat',
      searchPlaceholder: 'Search conversations...',
      emptyTitle: 'How can NOVA assist you today?',
      emptySubtitle: 'Ask a complex technical question, write in Arabic or English, or attach an image or document.',
      inputPlaceholder: 'Message NOVA AI... (Shift+Enter for new line)',
      send: 'Send',
      stop: 'Stop',
      copy: 'Copy',
      copied: 'Copied',
      regenerate: 'Regenerate',
      rename: 'Rename',
      delete: 'Delete',
      attach: 'Attach file',
      noHistory: 'No matching conversations.',
      thinkingDepth: 'Reasoning',
      providerNotConfigured: 'Not configured on server',
      guestSyncNote: 'Sign in with Google to save history privately across devices.',
    },
    studio: {
      title: 'NOVA Image Studio',
      subtitle: 'Genuine AI image generation and localized editing powered by Gemini image models.',
      modeGenerate: 'Generate',
      modeEdit: 'Edit Photo',
      promptLabel: 'Creative Direction',
      promptGenPlaceholder: 'Describe the scene, lighting, composition, and mood you want to create...',
      promptEditPlaceholder: 'Describe exactly what to change (e.g., replace the backdrop with a sunset Cairo rooftop)...',
      operationLabel: 'Edit Operation',
      preserveIdentityLabel: 'Preserve facial identity',
      preserveIdentityHint:
        'Adds localized reference conditioning to maintain recognizable facial proportions and features. AI models cannot guarantee identical pixel reproduction.',
      uploadPrompt: 'Upload PNG, JPEG, or WebP image',
      loadSample: 'Use Sample Portrait',
      generateBtn: 'Generate Image',
      editBtn: 'Apply AI Edit',
      processing: 'Rendering with Gemini...',
      download: 'Download PNG',
      useAsInput: 'Edit Result',
      beforeLabel: 'Before',
      afterLabel: 'After',
      historyTitle: 'Studio History',
      historyEmpty: 'Your generated and edited artwork will appear here.',
    },
    offline: 'Offline mode — application shell is cached. Reconnect to use AI services.',
  },
  ar: {
    nav: {
      home: 'الرئيسية',
      chat: 'المحادثة',
      studio: 'استوديو الصور',
      admin: 'الإدارة',
      signIn: 'تسجيل الدخول',
      openChat: 'افتح المحادثة',
      account: 'الحساب',
    },
    hero: {
      eyebrow: 'منصة ذكاء اصطناعي مستقلة',
      title: 'ذكاء اصطناعي صُمم للوضوح والدقة والإبداع البصري.',
      subtitle:
        'تجمع منصة NOVA AI بين المحادثة المتقدمة باللغتين العربية والإنجليزية، وتحليل الصور والملفات، وتعديل الصور الاحترافي مع الحفاظ على ملامح الوجه، بتأسيس آدم محمد إبراهيم.',
      installBtn: 'حمّل الآن',
      installedLabel: 'التطبيق مثبت',
      chatCta: 'ابدأ المحادثة',
      studioCta: 'استوديو الصور',
    },
    home: {
      chatTitle: 'محادثة NOVA',
      chatDesc:
        'استمتع بإجابات فورية متدفقة باللغتين العربية والإنجليزية مع تنسيق RTL تلقائي، وتلوين الأكواد البرمجية، وتحليل المستندات والصور.',
      studioTitle: 'استوديو الصور بالذكاء الاصطناعي',
      studioDesc:
        'توليد صور أصلية وتعديل احترافي حقيقي للصور — تغيير الخلفية أو إزالتها، تعديل الملابس، تحسين الإضاءة، إزالة العناصر، وترميم الصور مع أولوية الحفاظ على الهوية البصرية للوجه.',
      archTitle: 'مدعوم حصرياً بنماذج Google Gemini',
      archDesc:
        'تكامل مباشر مع أحدث نماذج Google Gemini عبر الخادم مع بث فوري للردود بأقل تأخير ممكن في العربية والإنجليزية والبرمجة وتحليل الصور.',
      founderTitle: 'تأسيس آدم محمد إبراهيم',
      founderQuote: 'صانعي ومؤسس NOVA AI هو آدم محمد إبراهيم، مطور مصري عمره 13 سنة.',
      founderNote:
        'NOVA AI منصة برمجية مستقلة تعمل عبر واجهة Google Gemini API الرسمية.',
      tryPrompt: 'جرّب في المحادثة',
    },
    chat: {
      newChat: 'محادثة جديدة',
      searchPlaceholder: 'ابحث في المحادثات...',
      emptyTitle: 'كيف يمكن لـ NOVA مساعدتك اليوم؟',
      emptySubtitle: 'اطرح سؤالاً تقنياً أو إبداعياً بالعربية أو الإنجليزية، أو أرفق صورة أو مستنداً.',
      inputPlaceholder: 'اكتب رسالتك إلى NOVA AI...',
      send: 'إرسال',
      stop: 'إيقاف',
      copy: 'نسخ',
      copied: 'تم النسخ',
      regenerate: 'إعادة التوليد',
      rename: 'إعادة التسمية',
      delete: 'حذف',
      attach: 'إرفاق ملف',
      noHistory: 'لا توجد محادثات مطابقة.',
      thinkingDepth: 'عمق التفكير',
      providerNotConfigured: 'غير مهيأ على الخادم',
      guestSyncNote: 'سجّل الدخول بحساب Google لحفظ سجل محادثاتك بشكل خاص عبر أجهزتك.',
    },
    studio: {
      title: 'استوديو صور NOVA',
      subtitle: 'توليد وتعديل حقيقي للصور بالذكاء الاصطناعي عبر نماذج Gemini للصور.',
      modeGenerate: 'توليد صورة',
      modeEdit: 'تعديل صورة',
      promptLabel: 'الوصف الإبداعي',
      promptGenPlaceholder: 'صف المشهد، الإضاءة، التكوين، والأجواء التي تريد إنشاءها...',
      promptEditPlaceholder: 'صف التعديل المطلوب بدقة (مثال: استبدل الخلفية بمنظر الغروب في القاهرة)...',
      operationLabel: 'نوع التعديل',
      preserveIdentityLabel: 'الحفاظ على ملامح الوجه',
      preserveIdentityHint:
        'يوجّه النموذج للحفاظ على نسب الوجه وملامحه المميزة وتعديل المطلوب فقط. لا يمكن للنماذج ضمان تطابق بنسبة 100%.',
      uploadPrompt: 'ارفع صورة بصيغة PNG أو JPEG أو WebP',
      loadSample: 'تجربة صورة نموذجية',
      generateBtn: 'توليد الصورة',
      editBtn: 'تطبيق التعديل',
      processing: 'جارٍ المعالجة عبر Gemini...',
      download: 'تحميل PNG',
      useAsInput: 'تعديل النتيجة',
      beforeLabel: 'قبل',
      afterLabel: 'بعد',
      historyTitle: 'سجل الاستوديو',
      historyEmpty: 'ستظهر الصور التي تقوم بتوليدها أو تعديلها هنا.',
    },
    offline: 'وضع عدم الاتصال — هيكل التطبيق محفوظ محلياً. أعد الاتصال لاستخدام خدمات الذكاء الاصطناعي.',
  },
};
