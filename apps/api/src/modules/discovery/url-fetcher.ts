import { extractJobContentFromHtml, type HtmlExtractedHints } from '../ai-parser/parser.js';

export interface UrlFetchResult {
  ok: boolean;
  requiresManualText: boolean;
  platformWarning: string | null;
  extracted: HtmlExtractedHints | null;
}

export async function fetchJobTextFromUrl(sourceUrl: string): Promise<UrlFetchResult> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(sourceUrl);
  } catch {
    return {
      ok: false,
      requiresManualText: true,
      platformWarning: 'รูปแบบ URL ไม่ถูกต้อง กรุณาตรวจสอบลิงก์อีกครั้ง',
      extracted: null,
    };
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (host.includes('facebook.com') || host.includes('fb.com')) {
    // Respect README §3.1 & §9.3: Do not pretend unrestricted Facebook scraping works without Graph API permissions.
    if (!process.env.FACEBOOK_PAGE_ACCESS_TOKEN) {
      return {
        ok: false,
        requiresManualText: true,
        platformWarning:
          'Facebook จำกัดการเข้าถึงโพสต์อัตโนมัติตามข้อกำหนดแพลตฟอร์ม ระบบจะบันทึก URL ต้นฉบับไว้ และกรุณาวางข้อความประกาศงานเพื่อวิเคราะห์ด้วย AI',
        extracted: null,
      };
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(sourceUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'RouteMindAI-JobDiscovery/1.0 (+Authorized-Metadata-Reader)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        ok: false,
        requiresManualText: true,
        platformWarning: `ไม่สามารถดึงหน้าเว็บอัตโนมัติได้ (HTTP ${response.status}) กรุณาวางข้อความประกาศเพิ่มเติม`,
        extracted: null,
      };
    }

    const html = await response.text();
    const extracted = extractJobContentFromHtml(html);
    if (!extracted.combinedText || extracted.combinedText.length < 20) {
      return {
        ok: false,
        requiresManualText: true,
        platformWarning: 'เว็บไซต์ต้นทางโหลดเนื้อหาแบบ Dynamic JS กรุณาวางข้อความประกาศเพิ่มเติมเพื่อความแม่นยำ',
        extracted,
      };
    }

    return {
      ok: true,
      requiresManualText: false,
      platformWarning: null,
      extracted,
    };
  } catch {
    return {
      ok: false,
      requiresManualText: true,
      platformWarning: 'ไม่สามารถเชื่อมต่อ URL ปลายทางได้ในขณะนี้ ระบบจะเก็บ URL ไว้และใช้ข้อความที่คุณวางแทน',
      extracted: null,
    };
  }
}
