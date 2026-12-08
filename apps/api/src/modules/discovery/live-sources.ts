import type { EmploymentType, SourceType, WageUnit } from '@routemind/shared';
import type { HtmlExtractedHints } from '../ai-parser/parser.js';

export interface LiveFeedItem {
  sourceUrl: string;
  sourceType: SourceType;
  rawText: string;
  postedAt: string | null;
  hints?: Partial<HtmlExtractedHints>;
}

const JOBBKK_BANGKOK_LIST_URL =
  'https://www.jobbkk.com/jobs/lists/1/%E0%B8%AB%E0%B8%B2%E0%B8%87%E0%B8%B2%E0%B8%99,%E0%B8%81%E0%B8%A3%E0%B8%B8%E0%B8%87%E0%B9%80%E0%B8%97%E0%B8%9E%E0%B8%A1%E0%B8%AB%E0%B8%B2%E0%B8%99%E0%B8%84%E0%B8%A3,%E0%B8%97%E0%B8%B1%E0%B9%89%E0%B8%87%E0%B8%AB%E0%B8%A1%E0%B8%94,%E0%B8%97%E0%B8%B1%E0%B9%89%E0%B8%87%E0%B8%AB%E0%B8%A1%E0%B8%94.html';

const REMOTIVE_API_URL = 'https://remotive.com/api/remote-jobs?limit=4';

const USER_AGENT = 'RouteMindAI/1.0 (+https://routemindai-chi.vercel.app)';

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function mapSchemaEmploymentType(raw: unknown): EmploymentType | null {
  const value = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
  const upper = value.toUpperCase();
  if (upper.includes('PART')) return 'part_time';
  if (upper.includes('FULL')) return 'full_time';
  if (upper.includes('CONTRACT') || upper.includes('FREELANCE')) return 'freelance';
  return null;
}

function mapSchemaSalary(
  baseSalary: unknown
): { amount: number | null; unit: WageUnit | null; label: string | null } {
  if (!baseSalary || typeof baseSalary !== 'object') {
    return { amount: null, unit: null, label: null };
  }
  const valueObj = (baseSalary as { value?: Record<string, unknown> }).value;
  if (!valueObj || typeof valueObj !== 'object') {
    return { amount: null, unit: null, label: null };
  }
  const minVal = Number(valueObj.minValue ?? valueObj.value ?? NaN);
  const maxVal = Number(valueObj.maxValue ?? NaN);
  const rawUnit = String(valueObj.unitText ?? 'MONTH').toUpperCase();
  let unit: WageUnit = 'month';
  let unitTh = 'เดือน';
  if (rawUnit.includes('HOUR')) {
    unit = 'hour';
    unitTh = 'ชั่วโมง';
  } else if (rawUnit.includes('DAY')) {
    unit = 'day';
    unitTh = 'วัน';
  }
  if (!Number.isFinite(minVal) || minVal <= 0) {
    return { amount: null, unit: null, label: null };
  }
  const rangeText =
    Number.isFinite(maxVal) && maxVal > minVal
      ? `${minVal.toLocaleString()}-${maxVal.toLocaleString()} บาท/${unitTh}`
      : `${minVal.toLocaleString()} บาท/${unitTh}`;
  return { amount: minVal, unit, label: rangeText };
}

function extractJobbkkContacts(cleanText: string): string[] {
  const contactIdx = cleanText.indexOf('ติดต่อ');
  const scope = contactIdx >= 0 ? cleanText.slice(contactIdx, contactIdx + 900) : cleanText;
  const contacts = new Set<string>();

  for (const m of scope.matchAll(/(?<!\d)0\d{1,2}[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g)) {
    const clean = m[0].replace(/\s+/g, '-');
    if (clean.replace(/-/g, '') === '025147474') continue;
    contacts.add(`โทร ${clean}`);
  }
  for (const m of scope.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const lower = m[0].toLowerCase();
    if (lower === 'support@jobbkk.com' || lower === 'info@jobbkk.com') continue;
    contacts.add(m[0]);
  }
  for (const m of scope.matchAll(/https?:\/\/(?:lin\.ee|line\.me\/ti\/p)\/[^\s<>)"',]+/gi)) {
    contacts.add(m[0].replace(/[.)]+$/, ''));
  }
  for (const m of scope.matchAll(/(?<![ก-๙A-Za-z])(?:ID\s*LINE|LINE\s*ID|LINE|ไลน์)\s*[:=]?\s*(@?[A-Za-z0-9._-]{3,30})/gi)) {
    const id = m[1].trim();
    if (!/^(?:id|official|oa|add|line|http|https|work|from|home|remote)$/i.test(id)) {
      contacts.add(`LINE: ${id}`);
    }
  }
  return Array.from(contacts).slice(0, 6);
}

async function parseJobbkkDetailPage(url: string): Promise<LiveFeedItem | null> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'th-TH,th;q=0.9' },
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) return null;
  const html = await res.text();
  const cleanText = stripHtml(html);

  let posting: Record<string, unknown> | null = null;
  for (const match of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const found = items.find(
        (entry) => entry && typeof entry === 'object' && entry['@type'] === 'JobPosting'
      );
      if (found) {
        posting = found as Record<string, unknown>;
        break;
      }
    } catch {
      // Skip malformed JSON-LD block
    }
  }
  if (!posting || typeof posting.title !== 'string') return null;

  const title = posting.title.trim();
  const company =
    posting.hiringOrganization &&
    typeof (posting.hiringOrganization as { name?: unknown }).name === 'string'
      ? String((posting.hiringOrganization as { name: string }).name).trim()
      : null;

  const addrObj = (posting.jobLocation as { address?: Record<string, unknown> } | undefined)?.address;
  const addressParts = [
    typeof addrObj?.streetAddress === 'string' ? addrObj.streetAddress.trim() : '',
    typeof addrObj?.addressLocality === 'string' ? addrObj.addressLocality.trim() : '',
    typeof addrObj?.addressRegion === 'string' ? addrObj.addressRegion.trim() : '',
  ].filter(Boolean);
  const locationHint = Array.from(new Set(addressParts)).join(' ').replace(/\s+/g, ' ').trim() || null;

  const salary = mapSchemaSalary(posting.baseSalary);
  const scheduleSnippet =
    cleanText.match(/วันทำงาน\s*:[^|]{2,110}?เวลาทำงาน\s*:[^|]{2,70}/)?.[0]?.trim() ??
    cleanText.match(/วันทำงาน\s*:[^|]{2,80}/)?.[0]?.trim() ??
    null;

  const desc =
    typeof posting.description === 'string'
      ? stripHtml(posting.description).slice(0, 700)
      : '';
  const contactsHint = extractJobbkkContacts(cleanText);
  const postedAt =
    typeof posting.datePosted === 'string' && Number.isFinite(Date.parse(posting.datePosted))
      ? new Date(posting.datePosted).toISOString()
      : null;

  const rawSegments = [
    title,
    company ? `บริษัท ${company}` : '',
    salary.label ? `เงินเดือน ${salary.label}` : '',
    scheduleSnippet ?? '',
    locationHint ? `สถานที่ทำงาน ${locationHint}` : '',
    desc,
    contactsHint.length > 0 ? `ติดต่อ ${contactsHint.join(' ')}` : '',
  ].filter(Boolean);

  return {
    sourceUrl: url,
    sourceType: 'job_website',
    rawText: rawSegments.join(' | '),
    postedAt,
    hints: {
      titleHint: title,
      companyHint: company,
      locationHint,
      contactsHint,
      employmentTypeHint: mapSchemaEmploymentType(posting.employmentType),
      wageAmountHint: salary.amount,
      wageUnitHint: salary.unit,
    },
  };
}

export async function fetchJobbkkBangkokJobs(limit = 8): Promise<LiveFeedItem[]> {
  try {
    const res = await fetch(JOBBKK_BANGKOK_LIST_URL, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'th-TH,th;q=0.9' },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const links = Array.from(
      new Set(
        [...html.matchAll(/href=["']([^"']*\/jobs\/detail[^"']*)["']/gi)].map((m) =>
          new URL(m[1], 'https://www.jobbkk.com').toString()
        )
      )
    ).slice(0, Math.max(1, limit));

    const settled = await Promise.allSettled(links.map((link) => parseJobbkkDetailPage(link)));
    return settled
      .filter(
        (r): r is PromiseFulfilledResult<LiveFeedItem | null> => r.status === 'fulfilled'
      )
      .map((r) => r.value)
      .filter((item): item is LiveFeedItem => item !== null);
  } catch {
    return [];
  }
}

export async function fetchRemotiveOnlineJobs(limit = 4): Promise<LiveFeedItem[]> {
  try {
    const res = await fetch(`${REMOTIVE_API_URL.replace(/limit=\d+/, `limit=${Math.max(1, limit)}`)}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      jobs?: Array<{
        title?: string;
        company_name?: string;
        url?: string;
        publication_date?: string;
        salary?: string;
        category?: string;
        description?: string;
      }>;
    };
    const jobs = Array.isArray(payload.jobs) ? payload.jobs.slice(0, limit) : [];
    return jobs
      .filter((j) => typeof j.title === 'string' && typeof j.url === 'string')
      .map((j) => {
        const desc = typeof j.description === 'string' ? stripHtml(j.description).slice(0, 450) : '';
        const postedAt =
          typeof j.publication_date === 'string' && Number.isFinite(Date.parse(j.publication_date))
            ? new Date(j.publication_date).toISOString()
            : null;
        return {
          sourceUrl: j.url!,
          sourceType: 'job_website' as SourceType,
          rawText: [
            j.title,
            j.company_name ? `บริษัท ${j.company_name}` : '',
            'งานออนไลน์ Work From Home (Remote)',
            j.salary ? `ค่าตอบแทน ${j.salary}` : '',
            desc,
          ]
            .filter(Boolean)
            .join(' | '),
          postedAt,
          hints: {
            titleHint: j.title!,
            companyHint: j.company_name ?? null,
            locationHint: 'ทำงานออนไลน์ (Work From Home)',
            employmentTypeHint: 'online' as EmploymentType,
          },
        };
      });
  } catch {
    return [];
  }
}

export async function fetchAllLivePublicJobs(): Promise<{
  items: LiveFeedItem[];
  sourcesUsed: string[];
}> {
  const [jobbkkRes, remotiveRes] = await Promise.allSettled([
    fetchJobbkkBangkokJobs(8),
    fetchRemotiveOnlineJobs(4),
  ]);
  const jobbkk = jobbkkRes.status === 'fulfilled' ? jobbkkRes.value : [];
  const remotive = remotiveRes.status === 'fulfilled' ? remotiveRes.value : [];
  const sourcesUsed: string[] = [];
  if (jobbkk.length > 0) sourcesUsed.push(`JobBKK กรุงเทพฯ (${jobbkk.length})`);
  if (remotive.length > 0) sourcesUsed.push(`Remotive Remote (${remotive.length})`);
  return {
    items: [...jobbkk, ...remotive],
    sourcesUsed,
  };
}
