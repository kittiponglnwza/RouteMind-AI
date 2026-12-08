import {
  type ApplicationStatus,
  type EmploymentType,
  type JobEvaluationResult,
  type JobRecord,
  type LocationPoint,
  type RouteOptionRecord,
  type RoutePlanResult,
  type TransportMode,
  type WorkDay,
  calculateEffectiveHourlyIncome,
  calculateNetIncome,
  calculateWeightedJobScore,
  clamp,
  round2,
} from '@routemind/shared';
import { calculateReliabilityScore } from '../ai-parser/parser.js';
import { planMultiModalRoutes, planOnlineJobRoute } from '../routes/route-planner.js';

export interface SearchFilterCriteria {
  employmentTypes: EmploymentType[];
  minWageDaily: number;
  workDays: WorkDay[];
  maxDistanceKm: number;
  maxTravelTimeMin: number;
  preferredModes: TransportMode[];
  keywords: string[];
  includeUnverifiedScam?: boolean;
}

export function parseNaturalLanguageQuery(query: string): SearchFilterCriteria {
  const q = query.trim();
  const employmentTypes: EmploymentType[] = [];

  if (/พาร์ตไทม์|พาร์ทไทม์|part[\s-]*time|รายวัน|รายชั่วโมง/i.test(q)) {
    employmentTypes.push('part_time');
  }
  if (/งานประจำ|full[\s-]*time|ประจำ/i.test(q)) {
    employmentTypes.push('full_time');
  }
  if (/ออนไลน์|work\s*from\s*home|\bwfh\b|ทำที่บ้าน/i.test(q)) {
    employmentTypes.push('online');
  }
  if (/ฟรีแลนซ์|freelance/i.test(q)) {
    employmentTypes.push('freelance');
  }

  let minWageDaily = 0;
  const wageMatch = q.match(
    /(?:ค่าแรง|ค่าจ้าง|รายได้)?\s*(?:ขั้นต่ำ|อย่างน้อย|ไม่ต่ำกว่า|มากกว่า|>=?)\s*(\d{1,3}(?:,\d{3})+|\d{3,6})|(\d{1,3}(?:,\d{3})+|\d{3,6})\s*บาท\s*(?:ขึ้นไป|\+|ต่อวัน|\/วัน)/i
  );
  if (wageMatch) {
    const numStr = (wageMatch[1] ?? wageMatch[2]).replace(/,/g, '');
    minWageDaily = Number(numStr);
  }

  const workDays = new Set<WorkDay>();
  if (/เสาร์\s*(?:และ|[-–,/&])?\s*อาทิตย์|วันเสาร์และอาทิตย์|วันเสาร์และวันอาทิตย์|weekend/i.test(q)) {
    workDays.add('saturday');
    workDays.add('sunday');
  }
  if (/จันทร์\s*[-–ถึง]\s*ศุกร์/i.test(q)) {
    workDays.add('monday');
    workDays.add('tuesday');
    workDays.add('wednesday');
    workDays.add('thursday');
    workDays.add('friday');
  }
  const dayTokens: Array<[RegExp, WorkDay]> = [
    [/วันจันทร์/, 'monday'],
    [/วันอังคาร/, 'tuesday'],
    [/วันพุธ/, 'wednesday'],
    [/วันพฤหัส/, 'thursday'],
    [/วันศุกร์/, 'friday'],
    [/วันเสาร์/, 'saturday'],
    [/วันอาทิตย์/, 'sunday'],
  ];
  for (const [rx, d] of dayTokens) {
    if (rx.test(q)) workDays.add(d);
  }

  let maxDistanceKm = 25;
  const distMatch = q.match(
    /(?:ห่าง|ระยะทาง|รัศมี|ไม่เกิน)[^0-9]{0,45}?(\d{1,3}(?:\.\d+)?)\s*(?:กิโลเมตร|กม\.?|km)|(\d{1,3}(?:\.\d+)?)\s*(?:กิโลเมตร|กม\.?|km)/i
  );
  if (distMatch) {
    maxDistanceKm = Number(distMatch[1] ?? distMatch[2]);
  }

  let maxTravelTimeMin = 90;
  const timeMatch = q.match(
    /(?:เวลาเดินทาง|เดินทาง|ไม่เกิน)[^0-9]{0,40}?(\d{1,3})\s*(?:นาที|min)|(\d{1,3})\s*(?:นาที|min)/i
  );
  if (timeMatch) {
    maxTravelTimeMin = Number(timeMatch[1] ?? timeMatch[2]);
  }

  const preferredModes: TransportMode[] = [];
  if (/\bbts\b|รถไฟฟ้า\s*bts/i.test(q)) preferredModes.push('bts');
  if (/\bmrt\b|ใต้ดิน/i.test(q)) preferredModes.push('mrt');
  if (/รถเมล์/i.test(q)) preferredModes.push('bus');
  if (/\bgrab\b|แกร็บ/i.test(q)) preferredModes.push('grab');
  if (/เดินเท้า|เดินไป/i.test(q)) preferredModes.push('walk');

  const roleKeywords = [
    'บาริสต้า',
    'ร้านอาหาร',
    'กาแฟ',
    'คาเฟ่',
    'แอดมิน',
    'สตาฟ',
    'อีเวนต์',
    'เบเกอรี่',
    'แคชเชียร์',
    'หนังสือ',
    'ศูนย์สอบ',
    'บอร์ดเกม',
  ];
  const keywords = roleKeywords.filter((kw) => q.includes(kw));

  return {
    employmentTypes,
    minWageDaily,
    workDays: Array.from(workDays),
    maxDistanceKm,
    maxTravelTimeMin,
    preferredModes:
      preferredModes.length > 0 ? preferredModes : ['bts', 'mrt', 'bus', 'walk', 'grab'],
    keywords,
  };
}

function selectPreferredRouteOption(
  plan: RoutePlanResult,
  preferredModes: TransportMode[]
): RouteOptionRecord | null {
  if (plan.options.length === 0) return null;
  const expandedModes = new Set(preferredModes);
  if (expandedModes.has('bts') && expandedModes.has('mrt')) {
    expandedModes.add('mixed');
  }
  const allowed =
    preferredModes.length > 0
      ? plan.options.filter((o) => expandedModes.has(o.mode))
      : plan.options;
  const pool = allowed.length > 0 ? allowed : plan.options;

  const recInPool = pool.find((o) => o.id === plan.recommendedOptionId);
  if (recInPool) return recInPool;

  return pool.reduce((best, cur) =>
    cur.fareRoundTripThb + cur.durationOneWayMin * 2 <
    best.fareRoundTripThb + best.durationOneWayMin * 2
      ? cur
      : best
  );
}

export async function evaluateAndRankJobs(params: {
  jobs: JobRecord[];
  origin: LocationPoint | null;
  filters: SearchFilterCriteria;
  sourceReliabilityMap: Map<string, number>;
  savedJobIds?: Set<string>;
  applicationMap?: Map<string, ApplicationStatus>;
}): Promise<JobEvaluationResult[]> {
  const {
    jobs,
    origin,
    filters,
    sourceReliabilityMap,
    savedJobIds = new Set(),
    applicationMap = new Map(),
  } = params;

  interface InterimEval {
    job: JobRecord;
    routePlan: RoutePlanResult | null;
    bestOption: RouteOptionRecord | null;
    distanceKm: number | null;
    netIncome: number | null;
    effectiveHourly: number | null;
    reliabilityScore: number;
    jobMatchScore: number;
    matchPassed: boolean;
    matchReasons: string[];
    unmetCriteria: string[];
  }

  const interims: InterimEval[] = [];

  for (const job of jobs) {
    let routePlan: RoutePlanResult | null = null;
    let bestOption: RouteOptionRecord | null = null;
    let distanceKm: number | null = null;

    if (job.employmentType === 'online') {
      const onlineOrigin: LocationPoint = origin ?? {
        id: 'loc-online',
        label: 'ทำงานออนไลน์ (Work From Home)',
        addressText: null,
        district: 'ออนไลน์',
        province: 'กรุงเทพมหานคร',
        latitude: 0,
        longitude: 0,
        geocodeConfidence: 'unknown',
        nearestStationCode: null,
      };
      routePlan = planOnlineJobRoute(onlineOrigin);
      bestOption = routePlan.options[0] ?? null;
      distanceKm = 0;
    } else if (origin?.nearestStationCode && job.location?.nearestStationCode) {
      routePlan = await planMultiModalRoutes(origin, job.location);
      bestOption = selectPreferredRouteOption(routePlan, filters.preferredModes);
      distanceKm = routePlan.straightDistanceKm;
    }

    const commuteCanBeEstimated = job.employmentType === 'online' || Boolean(bestOption);
    const roundTripCost = bestOption ? bestOption.fareRoundTripThb : 0;
    const roundTripMin = bestOption ? bestOption.durationOneWayMin * 2 : 0;
    const netIncome = commuteCanBeEstimated
      ? calculateNetIncome(job.normalizedDailyWage, roundTripCost)
      : null;
    const effectiveHourly = calculateEffectiveHourlyIncome(
      netIncome,
      job.workingHoursPerDay,
      roundTripMin
    );

    const sourceBase = sourceReliabilityMap.get(job.sourceId) ?? 75;
    const reliabilityScore = calculateReliabilityScore(sourceBase, {
      missingFields: job.missingFields,
      scamRiskScore: job.scamRiskScore,
      contactChannels: job.contactChannels,
      companyName: job.companyName,
    });

    const matchReasons: string[] = [];
    const unmetCriteria: string[] = [];
    let earnedPoints = 0;
    let totalPossiblePoints = 0;

    // 1. Employment Type check (weight 25)
    totalPossiblePoints += 25;
    if (filters.employmentTypes.length === 0 || filters.employmentTypes.includes(job.employmentType)) {
      earnedPoints += 25;
      matchReasons.push(
        `ประเภทงานตรงตามที่ต้องการ (${
          job.employmentType === 'part_time'
            ? 'พาร์ตไทม์'
            : job.employmentType === 'full_time'
            ? 'งานประจำ'
            : job.employmentType === 'online'
            ? 'งานออนไลน์'
            : job.employmentType
        })`
      );
    } else {
      unmetCriteria.push(`ประเภทงานไม่ตรงเงื่อนไข (${job.employmentType})`);
    }

    // 2. Minimum Wage check (weight 25)
    totalPossiblePoints += 25;
    if (job.normalizedDailyWage === null) {
      if (filters.minWageDaily > 0) {
        unmetCriteria.push('ประกาศไม่ระบุอัตราค่าแรงชัดเจน (รอตรวจสอบ)');
      } else {
        earnedPoints += 12;
      }
    } else if (job.normalizedDailyWage >= filters.minWageDaily) {
      earnedPoints += 25;
      matchReasons.push(`ค่าแรง ${job.normalizedDailyWage.toLocaleString()} บ./วัน ผ่านเกณฑ์ขั้นต่ำ`);
    } else {
      unmetCriteria.push(
        `ค่าแรง ${job.normalizedDailyWage.toLocaleString()} บ./วัน ต่ำกว่าเกณฑ์ขั้นต่ำ (${filters.minWageDaily} บ.)`
      );
    }

    // 3. Work Days check (weight 20)
    totalPossiblePoints += 20;
    if (filters.workDays.length === 0) {
      earnedPoints += 20;
    } else if (
      job.workDays.length > 0 &&
      filters.workDays.every((d) => job.workDays.includes(d))
    ) {
      earnedPoints += 20;
      matchReasons.push('วันทำงานตรงกับตารางเวลาที่เลือกครบถ้วน');
    } else if (job.workDays.some((d) => filters.workDays.includes(d))) {
      earnedPoints += 10;
      unmetCriteria.push('วันทำงานตรงบางส่วน');
    } else {
      unmetCriteria.push('วันทำงานไม่ตรงกับวันที่ระบุ');
    }

    // 4. Distance check (weight 15)
    totalPossiblePoints += 15;
    if (distanceKm !== null && distanceKm <= filters.maxDistanceKm) {
      earnedPoints += 15;
      matchReasons.push(
        distanceKm === 0
          ? 'ทำงานที่บ้าน ไม่ต้องเดินทาง'
          : `ระยะทาง ${distanceKm} กม. อยู่ในรัศมี ${filters.maxDistanceKm} กม.`
      );
    } else if (distanceKm === null) {
      unmetCriteria.push('ไม่ทราบพิกัดสถานที่ทำงานชัดเจน');
    } else {
      unmetCriteria.push(`ระยะทาง ${distanceKm} กม. เกินกำหนด (${filters.maxDistanceKm} กม.)`);
    }

    // 5. Travel Time check (weight 15)
    totalPossiblePoints += 15;
    if (bestOption && bestOption.durationOneWayMin <= filters.maxTravelTimeMin) {
      earnedPoints += 15;
      matchReasons.push(
        `เดินทาง ${bestOption.durationOneWayMin} นาที (${bestOption.summaryLabel}) ไม่เกิน ${filters.maxTravelTimeMin} นาที`
      );
    } else if (!bestOption) {
      unmetCriteria.push('ไม่สามารถคำนวณเวลาเดินทางได้');
    } else {
      unmetCriteria.push(
        `เวลาเดินทาง ${bestOption.durationOneWayMin} นาที เกินกำหนด (${filters.maxTravelTimeMin} นาที)`
      );
    }

    // Optional keyword filter
    if (filters.keywords.length > 0) {
      totalPossiblePoints += 15;
      const haystack = `${job.title} ${job.companyName ?? ''} ${job.description}`.toLowerCase();
      const hit = filters.keywords.some((kw) => haystack.includes(kw.toLowerCase()));
      if (hit) {
        earnedPoints += 15;
        matchReasons.push('ตรงกับคำค้นหาตำแหน่งงานที่ระบุ');
      } else {
        unmetCriteria.push('ไม่พบคำค้นหาเฉพาะที่ระบุในรายละเอียดงาน');
      }
    }

    // Safety / Scam Risk gate
    if (job.scamRiskScore >= 60 && !filters.includeUnverifiedScam) {
      unmetCriteria.push(`ตรวจพบความเสี่ยงประกาศไม่น่าเชื่อถือสูง (${job.scamRiskScore}/100)`);
    }

    const jobMatchScore = round2((earnedPoints / totalPossiblePoints) * 100);
    const matchPassed = unmetCriteria.length === 0;

    interims.push({
      job,
      routePlan,
      bestOption,
      distanceKm,
      netIncome,
      effectiveHourly,
      reliabilityScore,
      jobMatchScore,
      matchPassed,
      matchReasons,
      unmetCriteria,
    });
  }

  // Pool max net income among non-scam jobs so scam 3,000 THB outliers do not distort legitimate wage normalization
  const safeNetIncomes = interims
    .filter((i) => i.job.scamRiskScore < 60 && i.netIncome !== null && i.netIncome > 0)
    .map((i) => i.netIncome!);
  const maxPoolNetIncome = Math.max(600, ...safeNetIncomes);

  const timeCeiling = Math.max(60, filters.maxTravelTimeMin * 1.5);
  const distCeiling = Math.max(15, filters.maxDistanceKm * 1.5);

  const evaluated: JobEvaluationResult[] = interims.map((item) => {
    const incomeNorm =
      item.netIncome === null || item.netIncome <= 0
        ? 0
        : item.job.scamRiskScore >= 60
        ? 15
        : round2(clamp((item.netIncome / maxPoolNetIncome) * 100, 0, 100));

    const travelTimeNorm =
      item.bestOption === null
        ? 0
        : round2(clamp((1 - item.bestOption.durationOneWayMin / timeCeiling) * 100, 0, 100));

    const distanceNorm =
      item.distanceKm === null
        ? 0
        : round2(clamp((1 - item.distanceKm / distCeiling) * 100, 0, 100));

    const totalWeightedScore = calculateWeightedJobScore({
      incomeNorm,
      travelTimeNorm,
      jobMatchNorm: item.jobMatchScore,
      distanceNorm,
      reliabilityNorm: item.reliabilityScore,
    });

    let aiRecommendationReason: string;
    if (item.job.scamRiskScore >= 60) {
      aiRecommendationReason = `คำเตือนจาก AI: ประกาศนี้มีความเสี่ยงมิจฉาชีพสูง (${item.job.scamFlags[0] ?? 'โปรดตรวจสอบก่อนสมัคร'}) ระบบจึงลดอันดับความน่าเชื่อถือ`;
    } else if (item.netIncome === null) {
      aiRecommendationReason =
        'ข้อมูลค่าแรงยังไม่ระบุชัดเจน ระบบแสดงเส้นทางให้ประเมินเบื้องต้นและแนะนำให้สอบถามอัตราค่าจ้างจริงก่อนตัดสินใจ';
    } else if (item.matchPassed) {
      aiRecommendationReason = `คุ้มค่าสูง: เหลือรายได้สุทธิ ${item.netIncome.toLocaleString()} บ./วัน (${
        item.effectiveHourly ? `เฉลี่ย ${item.effectiveHourly} บ./ชม. รวมเวลาเดินทาง` : 'หักค่าเดินทางไป-กลับแล้ว'
      }) เดินทางเพียง ${item.bestOption?.durationOneWayMin ?? 0} นาที`;
    } else {
      aiRecommendationReason = `รายได้สุทธิ ${item.netIncome.toLocaleString()} บ./วัน แต่มีเงื่อนไขไม่ตรงบางข้อ: ${item.unmetCriteria[0]}`;
    }

    return {
      job: item.job,
      routePlan: item.routePlan,
      bestRouteOption: item.bestOption,
      distanceKm: item.distanceKm,
      netIncomeDailyThb: item.netIncome,
      effectiveHourlyIncomeThb: item.effectiveHourly,
      incomeNormScore: incomeNorm,
      travelTimeNormScore: travelTimeNorm,
      jobMatchNormScore: item.jobMatchScore,
      distanceNormScore: distanceNorm,
      reliabilityNormScore: item.reliabilityScore,
      totalWeightedScore,
      matchPassed: item.matchPassed,
      matchReasons: item.matchReasons,
      unmetCriteria: item.unmetCriteria,
      aiRecommendationReason,
      isSaved: savedJobIds.has(item.job.id),
      applicationStatus: applicationMap.get(item.job.id) ?? null,
    };
  });

  evaluated.sort((a, b) => b.totalWeightedScore - a.totalWeightedScore);
  return evaluated;
}
