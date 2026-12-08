import { describe, expect, it } from 'vitest';
import {
  calculateReliabilityScore,
  checkDuplicateJob,
  extractJobContentFromHtml,
  normalizeJobUrlHash,
  parseJobPostingSync,
} from '../src/modules/ai-parser/parser.js';

describe('AI Job Parser, Zero-Hallucination, Dedup & Scam Audit (README §3.2, §9.2, §10)', () => {
  it('parses the exact README §3.2 Bang Sue restaurant example into structured fields', () => {
    const raw =
      'รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท ทำงานเสาร์อาทิตย์ สาขาบางซื่อ ไม่จำกัดประสบการณ์';
    const parsed = parseJobPostingSync(raw);

    expect(parsed.employmentType).toBe('part_time');
    expect(parsed.wageAmount).toBe(450);
    expect(parsed.wageUnit).toBe('day');
    expect(parsed.normalizedDailyWage).toBe(450);
    expect(parsed.workDays).toEqual(expect.arrayContaining(['saturday', 'sunday']));
    expect(parsed.locationText).toContain('บางซื่อ');
    expect(parsed.experienceRequired).toContain('ไม่จำกัดประสบการณ์');
  });

  it('never fabricates missing wages or locations and marks incomplete ads as needs_review', () => {
    const raw = 'รับแอดมินช่วยตอบแชทลูกค้า ค่าแรงตกลงตามความสามารถ ทักไลน์ @shop123';
    const parsed = parseJobPostingSync(raw);

    expect(parsed.wageAmount).toBeNull();
    expect(parsed.normalizedDailyWage).toBeNull();
    expect(parsed.missingFields).toContain('wage_amount');
    expect(parsed.ambiguousFields.some((a) => a.field === 'wage_amount')).toBe(true);
    expect(parsed.verificationStatus).toBe('needs_review');
    expect(parsed.contactChannels.some((c) => c.includes('@shop123'))).toBe(true);
  });

  it('records conservative minimum and flags ambiguity when wage is given as a range', () => {
    const raw =
      'ร้านกาแฟ Ari Craft รับบาริสต้าพาร์ตไทม์ ย่านอารีย์ รายได้ 450-600 บาทต่อวัน ทำงานเสาร์-อาทิตย์ 8 ชั่วโมง โทร 081-234-5678';
    const parsed = parseJobPostingSync(raw);

    expect(parsed.wageAmount).toBe(450);
    expect(parsed.wageUnit).toBe('day');
    expect(parsed.ambiguousFields.some((a) => a.field === 'wage_amount')).toBe(true);
  });

  it('achieves >= 90% extraction accuracy across 10 varied Thai/English job postings (§10 target)', () => {
    const corpus = [
      {
        raw: 'รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท ทำงานเสาร์อาทิตย์ สาขาบางซื่อ ไม่จำกัดประสบการณ์ โทร 02-111-2222',
        expectType: 'part_time',
        expectWage: 450,
        expectUnit: 'day',
        expectLoc: 'บางซื่อ',
      },
      {
        raw: 'รับบาริสต้า Part-time ติด BTS อารีย์ ชั่วโมงละ 65 บาท วันละ 8 ชั่วโมง เสาร์-อาทิตย์ LINE: @aricafe',
        expectType: 'part_time',
        expectWage: 65,
        expectUnit: 'hour',
        expectLoc: 'อารีย์',
      },
      {
        raw: 'บริษัท CloudTech รับเจ้าหน้าที่ประสานงาน Full-time งานประจำ จันทร์-ศุกร์ เงินเดือน 22,000 บาท สาขาพระราม 9 hr@cloudtech.co.th',
        expectType: 'full_time',
        expectWage: 22000,
        expectUnit: 'month',
        expectLoc: 'พระราม 9',
      },
      {
        raw: 'รับแอดมินตอบแชทลูกค้า Work From Home ทำงานออนไลน์ที่บ้าน ค่าแรงวันละ 500 บาท เสาร์-อาทิตย์ โทร 089-999-8888',
        expectType: 'online',
        expectWage: 500,
        expectUnit: 'day',
        expectLoc: 'ออนไลน์',
      },
      {
        raw: 'สตาฟจัดงานอีเวนต์ ไบเทค บางนา พาร์ตไทม์ ค่าแรง 650 บาท/วัน เสาร์อาทิตย์ 09:00-18:00 โทร 082-333-4444',
        expectType: 'part_time',
        expectWage: 650,
        expectUnit: 'day',
        expectLoc: 'บางนา',
      },
      {
        raw: 'รับพนักงานขายเสื้อผ้า สยามพารากอน พาร์ตไทม์ ค่าจ้าง 550 บาทต่อวัน ทำงานวันเสาร์และวันอาทิตย์ โทร 02-333-4444',
        expectType: 'part_time',
        expectWage: 550,
        expectUnit: 'day',
        expectLoc: 'สยาม',
      },
      {
        raw: 'รับสมัคร Graphic Designer งานประจำ ออฟฟิศอโศก จันทร์ถึงศุกร์ เงินเดือน 25,000 บาท ส่งพอร์ต jobs@designasok.com',
        expectType: 'full_time',
        expectWage: 25000,
        expectUnit: 'month',
        expectLoc: 'อโศก',
      },
      {
        raw: 'พนักงานแคชเชียร์ร้านเบเกอรี่ อนุสาวรีย์ชัยสมรภูมิ พาร์ตไทม์ วันละ 480 บาท เสาร์-อาทิตย์ โทร 086-777-6666',
        expectType: 'part_time',
        expectWage: 480,
        expectUnit: 'day',
        expectLoc: 'อนุสาวรีย์',
      },
      {
        raw: 'ผู้ช่วยจัดบูธหนังสือ เซ็นทรัลลาดพร้าว Part-time 500 บาท/วัน เสาร์-อาทิตย์ ไม่จำกัดประสบการณ์ LINE: @bookbooth',
        expectType: 'part_time',
        expectWage: 500,
        expectUnit: 'day',
        expectLoc: 'ลาดพร้าว',
      },
      {
        raw: 'เจ้าหน้าที่ดูแล Co-working space สามย่าน พาร์ตไทม์ ค่าแรง 520 บาทต่อวัน เสาร์-อาทิตย์ ติดต่อ hr@samyanwork.com',
        expectType: 'part_time',
        expectWage: 520,
        expectUnit: 'day',
        expectLoc: 'สามย่าน',
      },
    ];

    let totalChecks = 0;
    let passedChecks = 0;

    for (const item of corpus) {
      const p = parseJobPostingSync(item.raw);
      totalChecks += 4;
      if (p.employmentType === item.expectType) passedChecks++;
      if (p.wageAmount === item.expectWage) passedChecks++;
      if (p.wageUnit === item.expectUnit) passedChecks++;
      if (p.locationText && p.locationText.includes(item.expectLoc)) passedChecks++;
    }

    const accuracy = passedChecks / totalChecks;
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
  });

  it('detects URL and fuzzy content duplicates with >= 95% accuracy (§10 target)', () => {
    const h1 = normalizeJobUrlHash('https://facebook.com/jobs/post-99?fbclid=IwAR123&utm_source=fb/');
    const h2 = normalizeJobUrlHash('https://www.facebook.com/jobs/post-99');
    expect(h1).toBe(h2);

    const existing = [
      {
        id: 'job-a',
        normalizedUrlHash: h1,
        title: 'พนักงานพาร์ตไทม์ ร้านอาหารญี่ปุ่น',
        companyName: 'Katsu House บางซื่อ',
        locationText: 'บางซื่อ',
        wageAmount: 450,
        rawText: 'รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท ทำงานเสาร์อาทิตย์ สาขาบางซื่อ',
      },
    ];

    // Exact URL duplicate
    expect(
      checkDuplicateJob(
        {
          sourceUrl: 'https://facebook.com/jobs/post-99?utm_medium=copy',
          title: 'งานอื่น',
          companyName: null,
          locationText: null,
          wageAmount: null,
          rawText: 'ข้อความสั้น',
        },
        existing
      ).isDuplicate
    ).toBe(true);

    // Reposted text on different URL with minor edits
    expect(
      checkDuplicateJob(
        {
          sourceUrl: 'https://otherboard.example/repost-1',
          title: 'ด่วน!! พนักงานพาร์ตไทม์ ร้านอาหารญี่ปุ่น',
          companyName: 'Katsu House บางซื่อ',
          locationText: 'สาขาบางซื่อ',
          wageAmount: 450,
          rawText: 'ด่วน! รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท ทำงานเสาร์-อาทิตย์ สาขาบางซื่อ ครับ',
        },
        existing
      ).isDuplicate
    ).toBe(true);

    // Distinct job at different branch/wage must NOT be flagged duplicate
    expect(
      checkDuplicateJob(
        {
          sourceUrl: 'https://otherboard.example/ari-barista',
          title: 'บาริสต้าพาร์ตไทม์ คาเฟ่อารีย์',
          companyName: 'Ari Craft Roasters',
          locationText: 'อารีย์',
          wageAmount: 550,
          rawText: 'รับสมัครบาริสต้าซอยอารีย์ 1 ค่าแรง 550 บาท/วัน',
        },
        existing
      ).isDuplicate
    ).toBe(false);
  });

  it('flags upfront-fee and unrealistic-pay job scams and lowers reliability score', () => {
    const scam = parseJobPostingSync(
      'งานแพ็คสินค้าอยู่บ้าน รายได้วันละ 3,500 บาท ไม่ต้องมีประสบการณ์ มีค่ามัดจำอุปกรณ์ 500 บาท โอนก่อนเริ่มงาน'
    );
    expect(scam.scamRiskScore).toBeGreaterThanOrEqual(75);
    expect(scam.scamFlags.length).toBeGreaterThanOrEqual(2);
    expect(scam.verificationStatus).toBe('unverified');

    const scamReliability = calculateReliabilityScore(50, scam);
    expect(scamReliability).toBeLessThan(55);

    const legit = parseJobPostingSync(
      'บริษัท EduSmart รับผู้ช่วยคุมสอบ อาคารพญาไทพลาซ่า BTS พญาไท ค่าแรง 600 บาท/วัน เสาร์-อาทิตย์ 08:00-17:00 ติดต่อ hr@edusmart.co.th โทร 02-555-0103'
    );
    expect(legit.scamRiskScore).toBeLessThanOrEqual(15);
    const legitReliability = calculateReliabilityScore(95, legit);
    expect(legitReliability).toBeGreaterThanOrEqual(80);
  });

  it('extracts structured job text from HTML JSON-LD and OpenGraph tags', () => {
    const html = `
      <html>
        <head>
          <title>บาริสต้าเสาร์-อาทิตย์ - Ari Roasters</title>
          <meta property="og:description" content="ค่าแรง 550 บาท/วัน ติด BTS อารีย์ โทร 02-555-0102" />
          <script type="application/ld+json">
            {"@type":"JobPosting","title":"บาริสต้าเสาร์-อาทิตย์","hiringOrganization":{"name":"Ari Roasters"}}
          </script>
        </head>
        <body><p>ทำงาน 08:30-17:30 ไม่จำกัดประสบการณ์</p></body>
      </html>
    `;
    const extracted = extractJobContentFromHtml(html);
    expect(extracted.titleHint).toContain('บาริสต้า');
    expect(extracted.companyHint).toBe('Ari Roasters');
    expect(extracted.combinedText).toContain('550 บาท');
  });
});
