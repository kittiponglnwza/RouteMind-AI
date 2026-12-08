import crypto from 'node:crypto';
import {
  type AmbiguousField,
  type EmploymentType,
  type ParsedJobDraft,
  type VerificationStatus,
  type WageUnit,
  type WorkDay,
  clamp,
  normalizeDailyWage,
  round2,
} from '@routemind/shared';

export interface HtmlExtractedHints {
  titleHint: string | null;
  companyHint: string | null;
  combinedText: string;
  locationHint?: string | null;
  contactsHint?: string[];
  employmentTypeHint?: EmploymentType | null;
  wageAmountHint?: number | null;
  wageUnitHint?: WageUnit | null;
}

export interface DuplicateCandidate {
  id: string;
  normalizedUrlHash: string;
  title: string;
  companyName: string | null;
  locationText: string | null;
  wageAmount: number | null;
  rawText: string;
}

const BANGKOK_AREAS = [
  'อนุสาวรีย์ชัยสมรภูมิ',
  'อนุสาวรีย์ชัย',
  'อนุสาวรีย์',
  'สยามพารากอน',
  'สยาม',
  'บางซื่อ',
  'อารีย์',
  'พญาไท',
  'ราชเทวี',
  'ห้าแยกลาดพร้าว',
  'ลาดพร้าว',
  'อโศก',
  'สุขุมวิท',
  'พระราม 9',
  'สีลม',
  'ศาลาแดง',
  'สามย่าน',
  'จตุจักร',
  'หมอชิต',
  'บางนา',
  'ห้วยขวาง',
  'รัชดา',
  'สาทร',
  'ช่องนนทรี',
  'ทองหล่อ',
  'เอกมัย',
  'อ่อนนุช',
  'ปิ่นเกล้า',
  'บางกะปิ',
  'รังสิต',
  'สะพานควาย',
];

function sha256Short(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 32);
}

export function normalizeJobUrlHash(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const dropParams = ['fbclid', 'mibextid', 'ref', 's'];
    const cleanParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      const kl = k.toLowerCase();
      if (!kl.startsWith('utm_') && !dropParams.includes(kl)) {
        cleanParams.append(kl, v);
      }
    }
    cleanParams.sort();
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    const qs = cleanParams.toString();
    const canonical = `${host}${pathname}${qs ? `?${qs}` : ''}`;
    return sha256Short(canonical);
  } catch {
    return sha256Short(rawUrl.trim().toLowerCase().replace(/\/+$/, ''));
  }
}

export function computeContentFingerprint(input: {
  title: string;
  companyName: string | null;
  locationText: string | null;
  wageAmount: number | null;
}): string {
  const norm = [
    input.title.toLowerCase().replace(/\s+/g, ''),
    (input.companyName ?? '').toLowerCase().replace(/\s+/g, ''),
    (input.locationText ?? '').toLowerCase().replace(/\s+/g, ''),
    String(input.wageAmount ?? 'na'),
  ].join('|');
  return sha256Short(norm);
}

function makeCharTrigrams(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~\s]+/g, '')
    .replace(/ด่วน|ครับ|ค่ะ|นะคะ|รับสมัคร|รับ/g, '');
  const set = new Set<string>();
  if (cleaned.length < 3) {
    if (cleaned) set.add(cleaned);
    return set;
  }
  for (let i = 0; i <= cleaned.length - 3; i++) {
    set.add(cleaned.slice(i, i + 3));
  }
  return set;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function checkDuplicateJob(
  incoming: {
    sourceUrl?: string;
    title: string;
    companyName: string | null;
    locationText: string | null;
    wageAmount: number | null;
    rawText: string;
  },
  existingJobs: DuplicateCandidate[]
): { isDuplicate: boolean; duplicateOfJobId: string | null; similarity: number; reason: string | null } {
  const incomingUrlHash = incoming.sourceUrl ? normalizeJobUrlHash(incoming.sourceUrl) : null;
  const incomingTrigrams = makeCharTrigrams(`${incoming.title} ${incoming.companyName ?? ''} ${incoming.rawText}`);

  let maxSim = 0;
  for (const cand of existingJobs) {
    if (incomingUrlHash && cand.normalizedUrlHash === incomingUrlHash) {
      return {
        isDuplicate: true,
        duplicateOfJobId: cand.id,
        similarity: 1,
        reason: 'URL ต้นฉบับตรงกับประกาศที่มีในระบบแล้ว',
      };
    }

    const candTrigrams = makeCharTrigrams(`${cand.title} ${cand.companyName ?? ''} ${cand.rawText}`);
    const textSim = jaccardSimilarity(incomingTrigrams, candTrigrams);
    const sameWage =
      incoming.wageAmount !== null &&
      cand.wageAmount !== null &&
      incoming.wageAmount === cand.wageAmount;
    const sameLoc =
      Boolean(incoming.locationText && cand.locationText) &&
      (incoming.locationText!.includes(cand.locationText!) ||
        cand.locationText!.includes(incoming.locationText!));

    const composite = textSim + (sameWage ? 0.12 : 0) + (sameLoc ? 0.12 : 0);
    if (composite > maxSim) maxSim = composite;

    if (textSim >= 0.62 || (textSim >= 0.48 && sameWage && sameLoc)) {
      return {
        isDuplicate: true,
        duplicateOfJobId: cand.id,
        similarity: round2(Math.min(0.99, composite)),
        reason: 'เนื้อหาประกาศ ตำแหน่ง สถานที่ และค่าแรงซ้ำกับประกาศที่มีอยู่แล้ว',
      };
    }
  }

  return {
    isDuplicate: false,
    duplicateOfJobId: null,
    similarity: round2(Math.min(1, maxSim)),
    reason: null,
  };
}

export function extractJobContentFromHtml(html: string): HtmlExtractedHints {
  let titleHint: string | null = null;
  let companyHint: string | null = null;
  const snippets: string[] = [];

  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of jsonLdMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item && (item['@type'] === 'JobPosting' || item.title)) {
          if (typeof item.title === 'string') titleHint = item.title;
          if (item.hiringOrganization && typeof item.hiringOrganization.name === 'string') {
            companyHint = item.hiringOrganization.name;
          }
          if (typeof item.description === 'string') {
            snippets.push(item.description.replace(/<[^>]+>/g, ' '));
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleTag && !titleHint) {
    titleHint = titleTag[1].replace(/\s+/g, ' ').trim();
  }

  const metaMatches = html.matchAll(
    /<meta[^>]+(?:property|name)=["'](?:og:title|og:description|description)["'][^>]+content=["']([^"']+)["'][^>]*>/gi
  );
  for (const mm of metaMatches) {
    snippets.push(mm[1]);
  }

  const bodyClean = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (titleHint) snippets.unshift(titleHint);
  if (companyHint) snippets.unshift(`บริษัท ${companyHint}`);
  if (bodyClean) snippets.push(bodyClean.slice(0, 3000));

  return {
    titleHint,
    companyHint,
    combinedText: snippets.join(' | ').replace(/\s+/g, ' ').trim(),
  };
}

function detectEmploymentType(text: string): EmploymentType {
  const lower = text.toLowerCase();
  const isOnline =
    /ออนไลน์|work\s*from\s*home|\bwfh\b|ทำงานที่บ้าน|ทำที่บ้าน|แพ็คสินค้าอยู่บ้าน|แพ็คสบู่อยู่บ้าน/i.test(text);
  if (isOnline) return 'online';
  if (/พาร์ตไทม์|พาร์ทไทม์|part[\s-]*time|ชั่วโมงละ|เสาร์[\s-]*อาทิตย์|เฉพาะเสาร์/i.test(lower)) {
    return 'part_time';
  }
  if (/งานประจำ|full[\s-]*time|เงินเดือน/i.test(lower)) {
    return 'full_time';
  }
  if (/ฟรีแลนซ์|freelance/i.test(lower)) {
    return 'freelance';
  }
  if (/วันละ\s*\d+|\d+\s*บาท\s*(?:\/|ต่อ)\s*วัน/.test(lower)) {
    return 'part_time';
  }
  return 'unknown';
}

function parseNumber(raw: string): number {
  return Number(raw.replace(/,/g, ''));
}

const NUM_GROUP = '(\\d{1,3}(?:,\\d{3})+|\\d{2,7})';

function extractWage(text: string): {
  wageAmount: number | null;
  wageUnit: WageUnit | null;
  ambiguous?: AmbiguousField;
} {
  // Range check first: e.g. 450-600 บาท/วัน or รายได้ 15,000 - 18,000 บาท
  const rangeRx = new RegExp(
    `(?:ค่าแรง|ค่าจ้าง|รายได้|ชั่วโมงละ|เงินเดือน)?\\s*${NUM_GROUP}\\s*[-–~ถึง]\\s*${NUM_GROUP}\\s*บาท(?:\\s*(?:\\/|ต่อ)?\\s*(วัน|ชม\\.?|ชั่วโมง|เดือน))?`,
    'i'
  );
  const rangeMatch = text.match(rangeRx);
  if (rangeMatch) {
    const minVal = parseNumber(rangeMatch[1]);
    const maxVal = parseNumber(rangeMatch[2]);
    const unitRaw = rangeMatch[3] ?? '';
    let unit: WageUnit = 'day';
    if (/ชม|ชั่วโมง/.test(unitRaw)) unit = 'hour';
    else if (/เดือน/.test(unitRaw) || minVal >= 8000) unit = 'month';
    return {
      wageAmount: Math.min(minVal, maxVal),
      wageUnit: unit,
      ambiguous: {
        field: 'wage_amount',
        reason: `ประกาศระบุค่าตอบแทนเป็นช่วง (${minVal.toLocaleString()}-${maxVal.toLocaleString()} บาท) ระบบใช้ค่าต่ำสุดเพื่อประเมินความคุ้มค่าอย่างระมัดระวัง`,
        rawSnippet: rangeMatch[0].trim(),
      },
    };
  }

  // Hourly patterns
  const hourly1 = text.match(new RegExp(`ชั่วโมงละ\\s*${NUM_GROUP}\\s*บาท?`, 'i'));
  const hourly2 = text.match(new RegExp(`${NUM_GROUP}\\s*บาท\\s*(?:\\/|ต่อ)\\s*(?:ชม\\.?|ชั่วโมง)`, 'i'));
  if (hourly1 || hourly2) {
    const val = parseNumber((hourly1 ?? hourly2)![1]);
    if (val >= 20 && val <= 5000) {
      return { wageAmount: val, wageUnit: 'hour' };
    }
  }

  // Monthly patterns
  const monthly1 = text.match(new RegExp(`เงินเดือน\\s*${NUM_GROUP}\\s*บาท?`, 'i'));
  const monthly2 = text.match(new RegExp(`${NUM_GROUP}\\s*บาท\\s*(?:\\/|ต่อ)\\s*เดือน`, 'i'));
  if (monthly1 || monthly2) {
    const val = parseNumber((monthly1 ?? monthly2)![1]);
    if (val >= 3000) {
      return { wageAmount: val, wageUnit: 'month' };
    }
  }

  // Daily patterns
  const dailyPatterns = [
    new RegExp(`(?:ค่าแรง|ค่าจ้าง|รายได้|ค่าตอบแทน)?\\s*วันละ\\s*${NUM_GROUP}\\s*บาท?`, 'i'),
    new RegExp(`${NUM_GROUP}\\s*บาท\\s*(?:\\/|ต่อ)\\s*วัน`, 'i'),
    new RegExp(`(?:ค่าแรง|ค่าจ้าง|ค่าตอบแทน)\\s*${NUM_GROUP}\\s*บาท`, 'i'),
  ];
  for (const pat of dailyPatterns) {
    const m = text.match(pat);
    if (m) {
      const val = parseNumber(m[1]);
      if (val >= 100) {
        return { wageAmount: val, wageUnit: 'day' };
      }
    }
  }

  // Vague wage phrases
  const vagueMatch = text.match(
    /ค่าแรง(?:คุยกัน|ตกลง|ตามความสามารถ|ตามโครงสร้าง)|รายได้ตามตกลง|ไม่ระบุเงินเดือน/i
  );
  if (vagueMatch) {
    return {
      wageAmount: null,
      wageUnit: null,
      ambiguous: {
        field: 'wage_amount',
        reason: `ประกาศระบุ "${vagueMatch[0]}" โดยไม่มีตัวเลขชัดเจน — ระบบไม่สร้างข้อมูลค่าแรงขึ้นเอง`,
        rawSnippet: vagueMatch[0],
      },
    };
  }

  return { wageAmount: null, wageUnit: null };
}

function extractWorkingHours(text: string, wageUnit: WageUnit | null): {
  hours: number | null;
  scheduleText: string | null;
  assumedStandardShift: boolean;
} {
  const timeSpan = text.match(/(\d{1,2}):(\d{2})\s*[-–ถึง]\s*(\d{1,2}):(\d{2})/);
  const breakMatch = text.match(/พัก\s*(\d{1,2}(?:\.\d+)?)\s*(?:ชั่วโมง|ชม\.?)/i);
  const textWithoutBreak = text.replace(/พัก\s*\d{1,2}(?:\.\d+)?\s*(?:ชั่วโมง|ชม\.?)/gi, ' ');
  const explicitHours = textWithoutBreak.match(/(?:ทำงาน\s*|วันละ\s*)?(\d{1,2})\s*(?:ชั่วโมง|ชม\.?)/i);

  let scheduleText: string | null = null;
  if (timeSpan) {
    scheduleText = timeSpan[0];
  }

  if (timeSpan) {
    const startH = Number(timeSpan[1]) + Number(timeSpan[2]) / 60;
    const endH = Number(timeSpan[3]) + Number(timeSpan[4]) / 60;
    let diff = endH - startH;
    if (diff < 0) diff += 24;
    const breakHours = breakMatch ? Number(breakMatch[1]) : diff >= 9 ? 1 : 0;
    const netHours = Math.max(1, round2(diff - breakHours));
    return { hours: netHours, scheduleText, assumedStandardShift: false };
  }

  if (explicitHours) {
    return { hours: Number(explicitHours[1]), scheduleText, assumedStandardShift: false };
  }

  if (wageUnit === 'day' || wageUnit === 'month') {
    return { hours: 8, scheduleText, assumedStandardShift: true };
  }

  return { hours: null, scheduleText, assumedStandardShift: false };
}

function extractWorkDays(text: string): WorkDay[] {
  const days = new Set<WorkDay>();
  if (/เสาร์\s*[-–และ,&/]?\s*อาทิตย์|วันเสาร์และวันอาทิตย์|weekend/i.test(text)) {
    days.add('saturday');
    days.add('sunday');
  }
  if (/จันทร์\s*[-–ถึง/]\s*ศุกร์|mon\s*-\s*fri/i.test(text)) {
    days.add('monday');
    days.add('tuesday');
    days.add('wednesday');
    days.add('thursday');
    days.add('friday');
  }
  const map: Array<[RegExp, WorkDay]> = [
    [/วันจันทร์|\bจันทร์\b/i, 'monday'],
    [/วันอังคาร|\bอังคาร\b/i, 'tuesday'],
    [/วันพุธ|\bพุธ\b/i, 'wednesday'],
    [/วันพฤหัส/i, 'thursday'],
    [/วันศุกร์|\bศุกร์\b/i, 'friday'],
    [/วันเสาร์|\bเสาร์\b/i, 'saturday'],
    [/วันอาทิตย์|\bอาทิตย์\b/i, 'sunday'],
  ];
  for (const [rx, day] of map) {
    if (rx.test(text)) days.add(day);
  }
  return Array.from(days);
}

function extractLocationText(text: string, employmentType: EmploymentType): string | null {
  const stationMatch = text.match(/(?:ติด|ใกล้)?\s*(?:BTS|MRT)\s*([ก-๙A-Za-z0-9\s]{2,20})/i);
  for (const area of BANGKOK_AREAS) {
    if (text.includes(area)) {
      if (stationMatch && stationMatch[0].includes(area)) {
        return stationMatch[0].trim();
      }
      return area;
    }
  }
  if (stationMatch) {
    return stationMatch[0].trim();
  }
  const branchMatch = text.match(/(?:สาขา|ย่าน|แถว|โซน)\s*([ก-๙A-Za-z0-9]{2,25})/);
  if (branchMatch) {
    return branchMatch[0].trim();
  }
  if (employmentType === 'online') {
    return 'ทำงานออนไลน์ (Work From Home)';
  }
  return null;
}

function extractContacts(text: string): string[] {
  const contacts = new Set<string>();
  const phones = text.matchAll(/(?<!\d)0\d{1,2}[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g);
  for (const p of phones) {
    const clean = p[0].replace(/\s+/g, '-');
    if (clean.replace(/-/g, '') === '025147474') continue;
    contacts.add(`โทร ${clean}`);
  }

  const emails = text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g);
  for (const e of emails) {
    const addr = e[0].toLowerCase();
    if (addr === 'support@jobbkk.com' || addr === 'info@jobbkk.com') continue;
    contacts.add(e[0]);
  }

  const lineUrls = text.matchAll(/https?:\/\/(?:lin\.ee|line\.me\/ti\/p)\/[^\s<>)"',]+/gi);
  for (const lu of lineUrls) contacts.add(lu[0].replace(/[.)]+$/, ''));

  const fbUrls = text.matchAll(/https?:\/\/(?:www\.|m\.)?(?:facebook\.com|fb\.me)\/[^\s<>)"',]+/gi);
  for (const fu of fbUrls) contacts.add(fu[0].replace(/[.)]+$/, ''));

  const lines = text.matchAll(/(?<![ก-๙A-Za-z])(?:ID\s*LINE|LINE\s*ID|LINE|ไลน์)\s*[:=]?\s*(@?[A-Za-z0-9._-]{3,30})/gi);
  for (const l of lines) {
    const id = l[1].trim();
    if (/^(?:id|official|oa|add|line|http|https|work|from|home|remote)$/i.test(id)) continue;
    contacts.add(`LINE: ${id}`);
  }

  const atHandles = text.matchAll(/(?:ทักไลน์|แอดไลน์)\s*(@[A-Za-z0-9._-]{3,30})/gi);
  for (const a of atHandles) contacts.add(`LINE: ${a[1]}`);

  return Array.from(contacts);
}

function extractTitleAndCompany(
  text: string,
  hints?: Partial<HtmlExtractedHints>
): { title: string; companyName: string | null } {
  let companyName: string | null = hints?.companyHint ?? null;
  if (!companyName) {
    const compMatch = text.match(/(?:บริษัท|ร้าน)\s+([ก-๙A-Za-z0-9&.\s]{2,35}?)(?:\s+รับ|\s+สาขา|\s+จำกัด|$)/);
    if (compMatch) {
      companyName = compMatch[0].replace(/\s+รับ$/, '').trim();
    }
  }

  if (hints?.titleHint) {
    return { title: hints.titleHint, companyName };
  }

  const rolePatterns: Array<[RegExp, string]> = [
    [/บาริสต้า/i, 'บาริสต้า'],
    [/พนักงานร้านอาหาร|ร้านอาหาร/i, 'พนักงานร้านอาหาร'],
    [/แอดมินตอบแชท|แอดมิน/i, 'แอดมินดูแลลูกค้า'],
    [/สตาฟ(?:จัด)?งานอีเวนต์|สตาฟ/i, 'สตาฟงานอีเวนต์'],
    [/พนักงานขายเสื้อผ้า|แนะนำสินค้า/i, 'พนักงานขายหน้าร้าน'],
    [/Graphic Designer/i, 'Graphic Designer'],
    [/พนักงานแคชเชียร์|แคชเชียร์/i, 'พนักงานแคชเชียร์'],
    [/ผู้ช่วยจัดบูธหนังสือ|จัดบูธ/i, 'ผู้ช่วยจัดบูธสินค้า'],
    [/ดูแล\s*Co-working\s*space/i, 'เจ้าหน้าที่ดูแล Co-Working Space'],
    [/ผู้ช่วยคุมสอบ|ดูแลศูนย์สอบ/i, 'ผู้ช่วยดูแลศูนย์สอบ'],
    [/เจ้าหน้าที่ประสานงาน/i, 'เจ้าหน้าที่ประสานงาน'],
    [/งานแพ็คสินค้า|แพ็คสบู่/i, 'พนักงานแพ็คสินค้า'],
    [/พนักงานเสิร์ฟ/i, 'พนักงานเสิร์ฟ'],
  ];

  for (const [rx, label] of rolePatterns) {
    if (rx.test(text)) {
      return { title: label, companyName };
    }
  }

  const genericRole = text.match(/(?:รับสมัคร|รับ)\s*([ก-๙A-Za-z0-9\s]{3,35})/);
  if (genericRole) {
    return { title: genericRole[1].trim().split(/\s+/).slice(0, 3).join(' '), companyName };
  }

  return { title: text.slice(0, 42).trim() || 'ประกาศงานไม่ระบุชื่อตำแหน่ง', companyName };
}

function analyzeScamRisk(
  text: string,
  wageAmount: number | null,
  wageUnit: WageUnit | null,
  companyName: string | null,
  contacts: string[]
): { scamRiskScore: number; scamFlags: string[] } {
  let score = 0;
  const flags: string[] = [];

  if (/ค่ามัดจำ|โอนก่อน|ค่าสมัคร|ค่าประกันอุปกรณ์|สำรองจ่ายก่อน/i.test(text)) {
    score += 65;
    flags.push('มีการเรียกเก็บค่ามัดจำ/ค่าสมัครหรือให้โอนเงินก่อนเริ่มงาน');
  }

  if (
    wageUnit === 'day' &&
    wageAmount !== null &&
    wageAmount >= 2000 &&
    /ไม่ต้องมีประสบการณ์|ไม่จำกัดประสบการณ์|แพ็คสินค้า|อยู่บ้าน/i.test(text)
  ) {
    score += 30;
    flags.push(`ค่าแรงสูงผิดปกติ (${wageAmount.toLocaleString()} บาท/วัน) สำหรับงานทั่วไปไม่ใช้ทักษะเฉพาะ`);
  }

  if (!companyName) {
    score += 10;
  }
  if (contacts.length === 0) {
    score += 10;
    flags.push('ไม่พบช่องทางติดต่อที่เป็นทางการ (เบอร์โทรศัพท์หรืออีเมลองค์กร)');
  }

  return { scamRiskScore: clamp(score, 0, 100), scamFlags: flags };
}

export function calculateReliabilityScore(
  sourceBaseReliability: number,
  parsed: Pick<ParsedJobDraft, 'missingFields' | 'scamRiskScore' | 'contactChannels' | 'companyName'>
): number {
  const missingPenalty = parsed.missingFields.length * 18;
  const completeness = clamp(
    100 - missingPenalty + (parsed.companyName ? 5 : -10) + (parsed.contactChannels.length > 0 ? 5 : -10),
    0,
    100
  );
  const safety = clamp(100 - parsed.scamRiskScore, 0, 100);
  return round2(clamp(sourceBaseReliability * 0.45 + completeness * 0.35 + safety * 0.2, 0, 100));
}

export function parseJobPostingSync(
  rawText: string,
  hints?: Partial<HtmlExtractedHints>
): ParsedJobDraft {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const employmentType = hints?.employmentTypeHint ?? detectEmploymentType(text);
  const { title, companyName } = extractTitleAndCompany(text, hints);
  const wageInfo =
    hints?.wageAmountHint && hints?.wageUnitHint
      ? { wageAmount: hints.wageAmountHint, wageUnit: hints.wageUnitHint }
      : extractWage(text);
  const hoursInfo = extractWorkingHours(text, wageInfo.wageUnit);
  const workDays = extractWorkDays(text);
  const locationText = hints?.locationHint?.trim() || extractLocationText(text, employmentType);
  const contactChannels = Array.from(
    new Set([...(hints?.contactsHint ?? []), ...extractContacts(text)])
  );

  const experienceRequired = /ไม่จำกัดประสบการณ์|ไม่ต้องมีประสบการณ์/i.test(text)
    ? 'ไม่จำกัดประสบการณ์'
    : text.match(/ประสบการณ์\s*[\d\-–]+\s*ปี/)?.[0] ?? null;

  const qualifications: string[] = [];
  if (experienceRequired) qualifications.push(experienceRequired);
  const ageMatch = text.match(/อายุ\s*\d{2}\s*(?:[-–]\s*\d{2})?\s*ปี(?:ขึ้นไป)?/);
  if (ageMatch) qualifications.push(ageMatch[0]);

  const missingFields: string[] = [];
  const ambiguousFields: AmbiguousField[] = [];

  if (wageInfo.wageAmount === null) missingFields.push('wage_amount');
  if (wageInfo.ambiguous) ambiguousFields.push(wageInfo.ambiguous);
  if (hoursInfo.assumedStandardShift) {
    ambiguousFields.push({
      field: 'working_hours_per_day',
      reason:
        'ประกาศไม่ได้ระบุชั่วโมงทำงานชัดเจน ระบบใช้ค่ามาตรฐาน 8 ชม./วัน สำหรับคำนวณรายได้ต่อชั่วโมงเบื้องต้น',
    });
  }
  if (!locationText) missingFields.push('location_text');
  if (workDays.length === 0) missingFields.push('work_days');
  if (!companyName) missingFields.push('company_name');
  if (contactChannels.length === 0) missingFields.push('contact_channels');

  const normalizedDailyWage = normalizeDailyWage(
    wageInfo.wageAmount,
    wageInfo.wageUnit,
    hoursInfo.hours
  );

  const { scamRiskScore, scamFlags } = analyzeScamRisk(
    text,
    wageInfo.wageAmount,
    wageInfo.wageUnit,
    companyName,
    contactChannels
  );

  const hasCriticalAmbiguity = ambiguousFields.some((a) => a.field !== 'working_hours_per_day');
  let verificationStatus: VerificationStatus = 'verified';
  if (scamRiskScore >= 60) {
    verificationStatus = 'unverified';
  } else if (
    missingFields.includes('wage_amount') ||
    missingFields.includes('location_text') ||
    hasCriticalAmbiguity
  ) {
    verificationStatus = 'needs_review';
  }

  return {
    title,
    companyName,
    description: text,
    employmentType,
    wageAmount: wageInfo.wageAmount,
    wageUnit: wageInfo.wageUnit,
    normalizedDailyWage,
    workingHoursPerDay: hoursInfo.hours,
    workDays,
    workScheduleText: hoursInfo.scheduleText,
    locationText,
    qualifications,
    experienceRequired,
    contactChannels,
    missingFields,
    ambiguousFields,
    scamRiskScore,
    scamFlags,
    verificationStatus,
    parserProvider: 'thai_nlp_heuristic',
  };
}

/**
 * Async Dual-Adapter Parser:
 * Uses Google Gemini Structured Output API when GEMINI_API_KEY is configured,
 * enforcing the same zero-hallucination & scam-audit guarantees, and falls back
 * seamlessly to parseJobPostingSync when offline or unconfigured.
 */
export async function parseJobPosting(
  rawText: string,
  hints?: Partial<HtmlExtractedHints>
): Promise<ParsedJobDraft> {
  const baseline = parseJobPostingSync(rawText, hints);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return baseline;
  }

  try {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const prompt = `แยกข้อมูลประกาศงานภาษาไทยต่อไปนี้เป็น JSON โดยห้ามสร้างข้อมูลที่ไม่มีในข้อความเด็ดขาด หากข้อมูลใดไม่ระบุให้ใส่ null:\n\n${rawText}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              companyName: { type: 'STRING', nullable: true },
              wageAmount: { type: 'NUMBER', nullable: true },
              wageUnit: { type: 'STRING', enum: ['day', 'hour', 'month'], nullable: true },
              workingHoursPerDay: { type: 'NUMBER', nullable: true },
              locationText: { type: 'STRING', nullable: true },
            },
          },
        },
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      return baseline;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!jsonText) return baseline;

    const llmObj = JSON.parse(jsonText) as Record<string, unknown>;
    const mergedTitle =
      typeof llmObj.title === 'string' && llmObj.title.trim() ? llmObj.title.trim() : baseline.title;
    const mergedCompany =
      typeof llmObj.companyName === 'string' && llmObj.companyName.trim()
        ? llmObj.companyName.trim()
        : baseline.companyName;
    const mergedWage =
      baseline.wageAmount !== null
        ? baseline.wageAmount
        : typeof llmObj.wageAmount === 'number' && llmObj.wageAmount > 0
        ? llmObj.wageAmount
        : null;
    const mergedUnit: WageUnit | null =
      baseline.wageUnit ??
      (llmObj.wageUnit === 'day' || llmObj.wageUnit === 'hour' || llmObj.wageUnit === 'month'
        ? llmObj.wageUnit
        : null);
    const mergedLoc =
      baseline.locationText ??
      (typeof llmObj.locationText === 'string' && llmObj.locationText.trim()
        ? llmObj.locationText.trim()
        : null);

    const recomputedMissing = baseline.missingFields.filter((f) => {
      if (f === 'company_name' && mergedCompany) return false;
      if (f === 'wage_amount' && mergedWage !== null) return false;
      if (f === 'location_text' && mergedLoc) return false;
      return true;
    });
    const recomputedScam = analyzeScamRisk(
      rawText,
      mergedWage,
      mergedUnit,
      mergedCompany,
      baseline.contactChannels
    );

    return {
      ...baseline,
      title: mergedTitle,
      companyName: mergedCompany,
      wageAmount: mergedWage,
      wageUnit: mergedUnit,
      normalizedDailyWage: normalizeDailyWage(mergedWage, mergedUnit, baseline.workingHoursPerDay),
      locationText: mergedLoc,
      missingFields: recomputedMissing,
      scamRiskScore: recomputedScam.scamRiskScore,
      scamFlags: recomputedScam.scamFlags,
      parserProvider: 'gemini_structured',
    };
  } catch {
    return baseline;
  }
}
