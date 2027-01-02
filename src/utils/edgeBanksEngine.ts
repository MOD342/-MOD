import {
  buildAntiCheatBankKey,
  buildLocalAntiCheatQuestions,
  shuffleQuestionOptions,
  stripQuestionAnswer,
  type AntiCheatBankIndexItem,
  type AntiCheatBankRecord,
  type AntiCheatMediaType,
  type AntiCheatQuestion,
} from './antiCheatEngine';
import {
  DYNAMIC_QUOTES_KV_KEY,
  QUOTES_ROTATION_INTERVAL_MS,
  appendUniqueDynamicQuotes,
  type DynamicQuotesBank,
} from './quotesBankHelper';
import { LEGENDARY_ANIME_QUOTES } from '../data/animeQuotesBank';

export interface EdgeKvLike {
  get(key: string, type?: 'text' | 'json'): Promise<any>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list?(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<{
    keys: Array<{ name: string }>;
    list_complete: boolean;
    cursor?: string;
  }>;
}

const ANTI_CHEAT_KV_PREFIX = 'anticheat_bank:';
const ANTI_CHEAT_INDEX_KEY = 'anticheat_index:v1';
const BANK_TTL_SECONDS = 365 * 24 * 60 * 60; // 1 year persistent storage
const MAX_INDEX_ITEMS = 250;
const EDGE_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];

// L1 isolate memory cache (reduces KV reads under traffic bursts)
const l1Banks = new Map<string, AntiCheatBankRecord>();
let l1QuotesBank: { data: DynamicQuotesBank; expiresAt: number } | null = null;

function normOptionText(s: string): string {
  return String(s || '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function shuffleInPlace<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function readBankRecord(kv: EdgeKvLike | undefined, bankKey: string): Promise<AntiCheatBankRecord | null> {
  const mem = l1Banks.get(bankKey);
  if (mem && Array.isArray(mem.questions) && mem.questions.length > 0) return mem;
  if (!kv) return null;
  try {
    const stored = await kv.get(ANTI_CHEAT_KV_PREFIX + bankKey, 'json');
    if (stored && Array.isArray(stored.questions) && stored.questions.length > 0) {
      l1Banks.set(bankKey, stored as AntiCheatBankRecord);
      return stored as AntiCheatBankRecord;
    }
  } catch {}
  return null;
}

async function saveBankRecord(kv: EdgeKvLike | undefined, record: AntiCheatBankRecord): Promise<void> {
  l1Banks.set(record.bankKey, record);
  if (l1Banks.size > 400) {
    const firstKey = l1Banks.keys().next().value;
    if (firstKey) l1Banks.delete(firstKey);
  }
  if (!kv) return;
  try {
    await kv.put(ANTI_CHEAT_KV_PREFIX + record.bankKey, JSON.stringify(record), {
      expirationTtl: BANK_TTL_SECONDS,
    });
    const rawIdx = await kv.get(ANTI_CHEAT_INDEX_KEY, 'json').catch(() => null);
    const items: AntiCheatBankIndexItem[] = Array.isArray(rawIdx?.items) ? rawIdx.items : [];
    const nextItem: AntiCheatBankIndexItem = {
      bankKey: record.bankKey,
      mediaType: record.mediaType,
      title: record.title,
      season: record.season,
      source: record.source,
      questionCount: record.questions.length,
      updatedAt: record.updatedAt,
    };
    const filtered = [nextItem, ...items.filter((i) => i.bankKey !== record.bankKey)].slice(0, MAX_INDEX_ITEMS);
    await kv.put(ANTI_CHEAT_INDEX_KEY, JSON.stringify({ items: filtered, updatedAt: Date.now() }));
  } catch {}
}

async function callGeminiJson(apiKey: string, prompt: string, maxOutputTokens = 2048): Promise<any | null> {
  for (const model of EDGE_GEMINI_MODELS) {
    try {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const gemRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(14_000),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.5,
            maxOutputTokens,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!gemRes.ok) continue;
      const gemJson: any = await gemRes.json();
      const rawText = String(gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      if (!rawText) continue;
      const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      return JSON.parse(cleanedJson);
    } catch {
      continue;
    }
  }
  return null;
}

export interface AntiCheatBankResponse {
  bankKey: string;
  source: string;
  cached: boolean;
  questions: AntiCheatQuestion[];
}

export async function getOrCreateEdgeAntiCheatBank(params: {
  title: string;
  englishTitle?: string;
  mediaType: AntiCheatMediaType;
  season: number;
  totalCount: number;
  synopsis?: string;
  characters: string[];
  genres: string[];
  kv?: EdgeKvLike;
  apiKey?: string;
}): Promise<AntiCheatBankResponse> {
  const bankKey = buildAntiCheatBankKey(params.mediaType, params.title, params.englishTitle, params.season);

  const presentBankToClient = (record: AntiCheatBankRecord, cached: boolean): AntiCheatBankResponse => {
    const shuffledPool = shuffleInPlace(record.questions).map((q) => {
      const shuffled = shuffleQuestionOptions({
        id: q.id,
        question: q.question,
        options: [...q.options],
        correct: Math.max(0, Math.min(q.options.length - 1, Number(q.correct) || 0)),
        difficulty: q.difficulty || 'hard',
      });
      return stripQuestionAnswer(shuffled, record.bankKey);
    });
    return {
      bankKey: record.bankKey,
      source: record.source,
      cached,
      questions: shuffledPool,
    };
  };

  // 1. Always check persistent bank FIRST (L1 -> KV)
  const existing = await readBankRecord(params.kv, bankKey);
  if (existing) {
    return presentBankToClient(existing, true);
  }

  // 2. Check curated spoiler bank
  const localPool = buildLocalAntiCheatQuestions({
    title: params.title,
    englishTitle: params.englishTitle,
    mediaType: params.mediaType,
    season: params.season,
    totalCount: params.totalCount,
    synopsis: params.synopsis,
    characters: params.characters,
    genres: params.genres,
  });

  if (localPool.some((q) => String(q.id || '').startsWith('cur_')) && localPool.length >= 2) {
    const record: AntiCheatBankRecord = {
      bankKey,
      mediaType: params.mediaType,
      title: params.title,
      englishTitle: params.englishTitle,
      season: params.season,
      source: 'curated',
      questions: localPool.map((q, idx) => ({
        id: q.id || `${bankKey}_c${idx}`,
        question: q.question,
        options: [...q.options],
        correct: Math.max(0, Number(q.correct) || 0),
        difficulty: 'hard',
      })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveBankRecord(params.kv, record);
    return presentBankToClient(record, false);
  }

  // 3. Call Gemini ONCE to build a permanent 6-question deep spoiler bank
  const apiKey = (params.apiKey || '').trim();
  if (apiKey) {
    const isManga = params.mediaType === 'manga';
    const seasonText =
      !isManga && params.season > 1
        ? `الموسم ${params.season}`
        : isManga
        ? 'الفصول المتأخرة / الذروة / الخاتمة'
        : 'الموسم الأول / الكامل';
    const unitLabel = isManga ? 'فصل' : 'حلقة';
    const contextParts = [
      `اسم ${isManga ? 'المانجا / المانهوا' : 'الأنمي'}: "${params.title}"${params.englishTitle ? ` (${params.englishTitle})` : ''}`,
      `النطاق: ${seasonText} (${params.totalCount} ${unitLabel})`,
    ];
    if (params.genres.length > 0) contextParts.push(`التصنيفات: ${params.genres.join('، ')}`);
    if (params.characters.length > 0) contextParts.push(`الشخصيات: ${params.characters.join('، ')}`);
    if (params.synopsis) contextParts.push(`النبذة: ${params.synopsis}`);

    const prompt = `أنت نظام منع غش صارم في تطبيق أنمي ومانجا عربي. سيتم حفظ هذه الأسئلة بشكل دائم لاستخدام آلاف المستخدمين.
${contextParts.join('\n')}

المطلوب: أرجع JSON فقط بالشكل التالي يحتوي على 6 أسئلة صعبة ومختلفة تماماً من أحداث ${seasonText} (خصوصاً النصف الثاني أو الذروة أو الخاتمة).
شروط صارمة:
- يُمنع أي خيار هزلي أو واضح أو من خارج عالم العمل.
- كل الخيارات الأربعة منطقية ومتقاربة.
- لا تكرر نفس الفكرة بين الأسئلة الستة.
{"questions":[{"question":"...","options":["...","...","...","..."],"correct":0}]}`;

    const parsed = await callGeminiJson(apiKey, prompt, 2200);
    const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    const cleaned = rawQuestions
      .filter(
        (q: any) =>
          q &&
          typeof q.question === 'string' &&
          q.question.trim().length > 8 &&
          Array.isArray(q.options) &&
          q.options.length >= 2,
      )
      .slice(0, 8)
      .map((q: any, idx: number) => {
        const opts = q.options.slice(0, 4).map((o: any) => String(o || '').trim()).filter(Boolean);
        return {
          id: `${bankKey}_g${idx}`,
          question: String(q.question).replace(/<[^>]*>/g, '').trim(),
          options: opts,
          correct: Math.max(0, Math.min(opts.length - 1, Number(q.correct) || 0)),
          difficulty: 'hard' as const,
        };
      })
      .filter((q: any) => q.options.length >= 2);

    if (cleaned.length >= 2) {
      const record: AntiCheatBankRecord = {
        bankKey,
        mediaType: params.mediaType,
        title: params.title,
        englishTitle: params.englishTitle,
        season: params.season,
        source: 'gemini',
        questions: cleaned,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await saveBankRecord(params.kv, record);
      return presentBankToClient(record, false);
    }
  }

  // 4. Fallback without poisoning KV permanently with local metadata questions (keep in L1 short-term only)
  const fallbackRecord: AntiCheatBankRecord = {
    bankKey,
    mediaType: params.mediaType,
    title: params.title,
    englishTitle: params.englishTitle,
    season: params.season,
    source: 'local',
    questions: localPool.map((q, idx) => ({
      id: q.id || `${bankKey}_l${idx}`,
      question: q.question,
      options: [...q.options],
      correct: Math.max(0, Number(q.correct) || 0),
      difficulty: 'medium',
    })),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  l1Banks.set(bankKey, fallbackRecord);
  return presentBankToClient(fallbackRecord, false);
}

export async function verifyEdgeAntiCheatAnswer(params: {
  kv?: EdgeKvLike;
  bankKey: string;
  questionId: string;
  selectedOption: string;
}): Promise<{ found: boolean; correct: boolean }> {
  const record = await readBankRecord(params.kv, params.bankKey);
  if (!record) return { found: false, correct: false };
  const target = record.questions.find((q) => q.id === params.questionId);
  if (!target) return { found: false, correct: false };
  const correctText = target.options[Math.max(0, Math.min(target.options.length - 1, Number(target.correct) || 0))];
  const isMatch = normOptionText(params.selectedOption) === normOptionText(correctText);
  return { found: true, correct: isMatch };
}

export async function getEdgeAntiCheatHint(params: {
  kv?: EdgeKvLike;
  bankKey: string;
  questionId: string;
  currentOptions: string[];
}): Promise<{ found: boolean; removeIndices: number[] }> {
  const record = await readBankRecord(params.kv, params.bankKey);
  if (!record) return { found: false, removeIndices: [] };
  const target = record.questions.find((q) => q.id === params.questionId);
  if (!target) return { found: false, removeIndices: [] };
  const correctNorm = normOptionText(
    target.options[Math.max(0, Math.min(target.options.length - 1, Number(target.correct) || 0))],
  );
  const wrongIndices = params.currentOptions
    .map((opt, idx) => ({ idx, norm: normOptionText(opt) }))
    .filter((item) => item.norm !== correctNorm)
    .map((item) => item.idx);
  const picked = shuffleInPlace(wrongIndices).slice(0, Math.min(2, Math.max(0, wrongIndices.length - 1)));
  return { found: true, removeIndices: picked };
}

export async function listEdgeAntiCheatBanks(kv?: EdgeKvLike): Promise<{
  totalBanks: number;
  banks: AntiCheatBankIndexItem[];
}> {
  if (!kv) {
    const memItems: AntiCheatBankIndexItem[] = Array.from(l1Banks.values()).map((r) => ({
      bankKey: r.bankKey,
      mediaType: r.mediaType,
      title: r.title,
      season: r.season,
      source: r.source,
      questionCount: r.questions.length,
      updatedAt: r.updatedAt,
    }));
    return { totalBanks: memItems.length, banks: memItems.slice(0, 60) };
  }
  try {
    const rawIdx = await kv.get(ANTI_CHEAT_INDEX_KEY, 'json');
    const items: AntiCheatBankIndexItem[] = Array.isArray(rawIdx?.items) ? rawIdx.items : [];
    return { totalBanks: items.length, banks: items.slice(0, 100) };
  } catch {
    return { totalBanks: 0, banks: [] };
  }
}

export async function deleteEdgeAntiCheatBank(
  kv: EdgeKvLike | undefined,
  bankKey?: string,
): Promise<{ deleted: number }> {
  if (bankKey) {
    const cleanKey = String(bankKey).replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128);
    if (!cleanKey) return { deleted: 0 };
    l1Banks.delete(cleanKey);
    if (!kv) return { deleted: 1 };
    await kv.delete(ANTI_CHEAT_KV_PREFIX + cleanKey).catch(() => {});
    const rawIdx = await kv.get(ANTI_CHEAT_INDEX_KEY, 'json').catch(() => null);
    const items: AntiCheatBankIndexItem[] = Array.isArray(rawIdx?.items) ? rawIdx.items : [];
    const next = items.filter((i) => i.bankKey !== cleanKey);
    await kv.put(ANTI_CHEAT_INDEX_KEY, JSON.stringify({ items: next, updatedAt: Date.now() })).catch(() => {});
    return { deleted: 1 };
  }
  return { deleted: 0 };
}

// ============================================================================
// Persistent & Quarterly Auto-Growing Quotes Bank (50 new quotes every 90 days)
// ============================================================================

export function createEmptyDynamicQuotesBank(): DynamicQuotesBank {
  return {
    version: 1,
    lastGeneratedAt: 0,
    nextGenerationAt: 0,
    totalAddedLastRun: 0,
    quotes: [],
  };
}

export async function getEdgeQuotesBank(kv?: EdgeKvLike): Promise<DynamicQuotesBank> {
  if (l1QuotesBank && l1QuotesBank.expiresAt > Date.now()) {
    return l1QuotesBank.data;
  }
  if (!kv) return createEmptyDynamicQuotesBank();
  try {
    const stored = await kv.get(DYNAMIC_QUOTES_KV_KEY, 'json');
    if (stored && Array.isArray(stored.quotes)) {
      const bank: DynamicQuotesBank = {
        version: Number(stored.version || 1),
        lastGeneratedAt: Number(stored.lastGeneratedAt || 0),
        nextGenerationAt: Number(stored.nextGenerationAt || 0),
        totalAddedLastRun: Number(stored.totalAddedLastRun || 0),
        quotes: stored.quotes,
      };
      l1QuotesBank = { data: bank, expiresAt: Date.now() + 10 * 60 * 1000 };
      return bank;
    }
  } catch {}
  return createEmptyDynamicQuotesBank();
}

async function generateQuotesBatch(
  apiKey: string,
  count: number,
  batchLabel: string,
  avoidSamples: string[],
): Promise<any[]> {
  const sampleHint = avoidSamples.length > 0 ? `\nتجنّب تكرار هذه الاقتباسات أو معانيها الحرفية:\n- ${avoidSamples.slice(0, 14).join('\n- ')}` : '';
  const prompt = `أنت محرر أدبي خبير بالأنمي والمانجا والمانهوا.
ولّد ${count} اقتباساً أسطورياً ومؤثراً باللغة العربية الفصحى الرفيعة (${batchLabel}) من أعمال أنمي ومانجا ومانهوا متنوعة (كلاسيكية وحديثة، شونين وسينين ودراما).
الشروط:
- كل اقتباس عميق وملهم وحقيقي أو شديد الوفاء لروح الشخصية والعمل.
- التصنيف (category) يجب أن يكون واحداً فقط من: حكمة، حماس، فلسفة، تحدي، صداقة، مأساة، ظلام، حب
- النوع (mediaType) يجب أن يكون anime أو manga (نوّع بينهما، خصوصاً 6 إلى 8 من المانجا/المانهوا في كل دفعة).
- أضف سياقاً موجزاً للمشهد في momentAr.${sampleHint}
أرجع JSON فقط بالشكل التالي:
{"quotes":[{"quoteAr":"...","characterAr":"...","animeTitle":"...","mediaType":"anime","category":"حكمة","momentAr":"..."}]}`;

  const parsed = await callGeminiJson(apiKey, prompt, 3800);
  return Array.isArray(parsed?.quotes) ? parsed.quotes : [];
}

export async function maybeRunQuarterlyQuotesRotation(params: {
  kv?: EdgeKvLike;
  apiKey?: string;
  force?: boolean;
}): Promise<{
  ran: boolean;
  addedCount: number;
  bank: DynamicQuotesBank;
  skippedReason?: string;
}> {
  const current = await getEdgeQuotesBank(params.kv);
  const now = Date.now();
  const isDue = current.lastGeneratedAt <= 0 || now - current.lastGeneratedAt >= QUOTES_ROTATION_INTERVAL_MS;

  if (!params.force && !isDue) {
    return {
      ran: false,
      addedCount: 0,
      bank: current,
      skippedReason: 'not_due_yet',
    };
  }

  const apiKey = (params.apiKey || '').trim();
  if (!apiKey) {
    return {
      ran: false,
      addedCount: 0,
      bank: current,
      skippedReason: 'missing_gemini_api_key',
    };
  }

  const avoidList = shuffleInPlace([
    ...LEGENDARY_ANIME_QUOTES.map((q) => q.quoteAr.slice(0, 55)),
    ...current.quotes.map((q) => q.quoteAr.slice(0, 55)),
  ]).slice(0, 28);

  const [batchA, batchB] = await Promise.all([
    generateQuotesBatch(apiKey, 25, 'الدفعة الأولى: الحكمة والفلسفة والتحدي والمأساة', avoidList.slice(0, 14)),
    generateQuotesBatch(apiKey, 25, 'الدفعة الثانية: الحماس والصداقة والظلام والحب والمانجا', avoidList.slice(14, 28)),
  ]);

  const rawCombined = [...batchA, ...batchB];
  if (rawCombined.length === 0) {
    return {
      ran: false,
      addedCount: 0,
      bank: current,
      skippedReason: 'gemini_empty_response',
    };
  }

  const { merged, addedCount } = appendUniqueDynamicQuotes(current.quotes, rawCombined);
  const nextBank: DynamicQuotesBank = {
    version: current.version + 1,
    lastGeneratedAt: now,
    nextGenerationAt: now + QUOTES_ROTATION_INTERVAL_MS,
    totalAddedLastRun: addedCount,
    quotes: merged,
  };

  l1QuotesBank = { data: nextBank, expiresAt: now + 10 * 60 * 1000 };
  if (params.kv) {
    await params.kv.put(DYNAMIC_QUOTES_KV_KEY, JSON.stringify(nextBank)).catch(() => {});
  }

  return {
    ran: true,
    addedCount,
    bank: nextBank,
  };
}
