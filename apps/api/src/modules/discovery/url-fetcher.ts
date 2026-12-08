import { isSafeExternalHttpUrl } from '@routemind/shared';
import { extractJobContentFromHtml, type HtmlExtractedHints } from '../ai-parser/parser.js';

export interface UrlFetchResult {
  ok: boolean;
  requiresManualText: boolean;
  platformWarning: string | null;
  extracted: HtmlExtractedHints | null;
}

export async function fetchJobTextFromUrl(sourceUrl: string): Promise<UrlFetchResult> {
  const safety = isSafeExternalHttpUrl(sourceUrl);
  if (!safety.valid) {
    return {
      ok: false,
      requiresManualText: true,
      platformWarning: safety.reason ?? 'ไม่อนุญาตให้เข้าถึง URL นี้',
      extracted: null,
    };
  }

  const parsedUrl = new URL(sourceUrl.trim());
  const host = parsedUrl.hostname.toLowerCase();

  if (host.includes('facebook.com') || host.includes('fb.com')) {
    const fbToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
    if (!fbToken) {
      return {
        ok: false,
        requiresManualText: true,
        platformWarning:
          'Facebook จำกัดการเข้าถึงโพสต์อัตโนมัติตามข้อกำหนดแพลตฟอร์ม ระบบจะบันทึก URL ต้นฉบับไว้ และกรุณาวางข้อความประกาศงานเพื่อวิเคราะห์ด้วย AI',
        extracted: null,
      };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const graphRes = await fetch(
        `https://graph.facebook.com/v20.0/?id=${encodeURIComponent(sourceUrl)}&access_token=${encodeURIComponent(fbToken)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (graphRes.ok) {
        const json = (await graphRes.json()) as { description?: string; message?: string };
        const text = json.message ?? json.description ?? '';
        if (text.length >= 20) {
          return {
            ok: true,
            requiresManualText: false,
            platformWarning: null,
            extracted: { titleHint: null, companyHint: null, combinedText: text },
          };
        }
      }
    } catch {
      // Fall back cleanly to manual text warning
    }

    return {
      ok: false,
      requiresManualText: true,
      platformWarning:
        'ไม่สามารถอ่านข้อมูลจาก Facebook Graph API สำหรับลิงก์นี้ได้ กรุณาวางข้อความประกาศเพิ่มเติม',
      extracted: null,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(sourceUrl, {
      signal: controller.signal,
      redirect: 'manual',
      headers: {
        'User-Agent': 'RouteMindAI-JobDiscovery/1.0 (+Authorized-Metadata-Reader)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timer);

    if (response.status >= 300 && response.status < 400) {
      const redirectTo = response.headers.get('location');
      if (!redirectTo || !isSafeExternalHttpUrl(new URL(redirectTo, sourceUrl).toString()).valid) {
        return {
          ok: false,
          requiresManualText: true,
          platformWarning: 'ไม่อนุญาตให้ Redirect ไปยังเครือข่ายภายใน',
          extracted: null,
        };
      }
    }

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
        platformWarning:
          'เว็บไซต์ต้นทางโหลดเนื้อหาแบบ Dynamic JS กรุณาวางข้อความประกาศเพิ่มเติมเพื่อความแม่นยำ',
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
      platformWarning:
        'ไม่สามารถเชื่อมต่อ URL ปลายทางได้ในขณะนี้ ระบบจะเก็บ URL ไว้และใช้ข้อความที่คุณวางแทน',
      extracted: null,
    };
  }
}
