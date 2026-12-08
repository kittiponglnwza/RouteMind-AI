import { type LocationPoint, haversineDistanceKm } from '@routemind/shared';

export interface TransitStation {
  code: string;
  system: 'bts' | 'mrt';
  line: 'sukhumvit' | 'silom' | 'blue' | 'purple';
  seq: number;
  nameTh: string;
  nameEn: string;
  district: string;
  latitude: number;
  longitude: number;
  aliases: string[];
}

export const BANGKOK_STATIONS: TransitStation[] = [
  // BTS Sukhumvit Line (North -> East)
  { code: 'BTS-N17', system: 'bts', line: 'sukhumvit', seq: -9, nameTh: 'วัดพระศรีมหาธาตุ', nameEn: 'Wat Phra Sri Mahathat', district: 'บางเขน', latitude: 13.8753, longitude: 100.5968, aliases: ['บางเขน', 'วัดพระศรี', 'รามอินทรา'] },
  { code: 'BTS-N13', system: 'bts', line: 'sukhumvit', seq: -5, nameTh: 'มหาวิทยาลัยเกษตรศาสตร์', nameEn: 'Kasetsart University', district: 'จตุจักร', latitude: 13.8431, longitude: 100.5758, aliases: ['ม.เกษตร', 'เกษตรศาสตร์', 'เสนานิคม'] },
  { code: 'BTS-N11', system: 'bts', line: 'sukhumvit', seq: -3, nameTh: 'รัชโยธิน', nameEn: 'Ratchayothin', district: 'จตุจักร', latitude: 13.8301, longitude: 100.5688, aliases: ['เมเจอร์รัชโยธิน', 'รัชโยธิน', 'ลาดยาว'] },
  { code: 'BTS-N9', system: 'bts', line: 'sukhumvit', seq: -1, nameTh: 'ห้าแยกลาดพร้าว', nameEn: 'Ha Yaek Lat Phrao', district: 'จตุจักร', latitude: 13.8163, longitude: 100.5605, aliases: ['เซ็นทรัลลาดพร้าว', 'เซ็นทรัล ลาดพร้าว', 'ห้าแยกลาดพร้าว', 'วิภาวดีรังสิต', 'จอมพล'] },
  { code: 'BTS-N8', system: 'bts', line: 'sukhumvit', seq: 0, nameTh: 'หมอชิต', nameEn: 'Mo Chit', district: 'จตุจักร', latitude: 13.8023, longitude: 100.5538, aliases: ['จตุจักร', 'ตลาดนัดจตุจักร', 'หมอชิต', 'เขตจตุจักร'] },
  { code: 'BTS-N7', system: 'bts', line: 'sukhumvit', seq: 1, nameTh: 'สะพานควาย', nameEn: 'Saphan Khwai', district: 'พญาไท', latitude: 13.7938, longitude: 100.5497, aliases: ['สะพานควาย', 'ประดิพัทธ์', 'สามเสนใน'] },
  { code: 'BTS-N5', system: 'bts', line: 'sukhumvit', seq: 2, nameTh: 'อารีย์', nameEn: 'Ari', district: 'พญาไท', latitude: 13.7797, longitude: 100.5446, aliases: ['อารีย์', 'ซอยอารีย์', 'พหลโยธิน 7'] },
  { code: 'BTS-N4', system: 'bts', line: 'sukhumvit', seq: 3, nameTh: 'สนามเป้า', nameEn: 'Sanam Pao', district: 'พญาไท', latitude: 13.7726, longitude: 100.5421, aliases: ['สนามเป้า'] },
  { code: 'BTS-N3', system: 'bts', line: 'sukhumvit', seq: 4, nameTh: 'อนุสาวรีย์ชัยสมรภูมิ', nameEn: 'Victory Monument', district: 'ราชเทวี', latitude: 13.7628, longitude: 100.5371, aliases: ['อนุสาวรีย์ชัยสมรภูมิ', 'อนุสาวรีย์ชัย', 'อนุสาวรีย์', 'เกาะพญาไท', 'รางน้ำ', 'ดินแดง'] },
  { code: 'BTS-N2', system: 'bts', line: 'sukhumvit', seq: 5, nameTh: 'พญาไท', nameEn: 'Phaya Thai', district: 'ราชเทวี', latitude: 13.7569, longitude: 100.5338, aliases: ['พญาไท', 'พญาไทพลาซ่า', 'อาคารพญาไท', 'เขตพญาไท'] },
  { code: 'BTS-N1', system: 'bts', line: 'sukhumvit', seq: 6, nameTh: 'ราชเทวี', nameEn: 'Ratchathewi', district: 'ราชเทวี', latitude: 13.7519, longitude: 100.5315, aliases: ['ราชเทวี', 'เขตราชเทวี', 'โคโค่ วอล์ค', 'co-co walk', 'ประตูน้ำ'] },
  { code: 'BTS-CEN', system: 'bts', line: 'sukhumvit', seq: 7, nameTh: 'สยาม', nameEn: 'Siam', district: 'ปทุมวัน', latitude: 13.7456, longitude: 100.5341, aliases: ['สยาม', 'สยามพารากอน', 'สยามสแควร์', 'เซ็นทรัลเวิลด์', 'ปทุมวัน', 'เขตปทุมวัน'] },
  { code: 'BTS-E1', system: 'bts', line: 'sukhumvit', seq: 8, nameTh: 'ชิดลม', nameEn: 'Chit Lom', district: 'ปทุมวัน', latitude: 13.7441, longitude: 100.5431, aliases: ['ชิดลม', 'ราชประสงค์', 'หลังสวน'] },
  { code: 'BTS-E2', system: 'bts', line: 'sukhumvit', seq: 9, nameTh: 'เพลินจิต', nameEn: 'Phloen Chit', district: 'ปทุมวัน', latitude: 13.7431, longitude: 100.5491, aliases: ['เพลินจิต', 'ถนนเพลินจิต', 'วิทยุ', 'วัน ซิตี้ เซ็นเตอร์', 'one city centre'] },
  { code: 'BTS-E3', system: 'bts', line: 'sukhumvit', seq: 10, nameTh: 'นานา', nameEn: 'Nana', district: 'วัฒนา', latitude: 13.7405, longitude: 100.5553, aliases: ['นานา', 'สุขุมวิท 11'] },
  { code: 'BTS-E4', system: 'bts', line: 'sukhumvit', seq: 11, nameTh: 'อโศก', nameEn: 'Asok', district: 'วัฒนา', latitude: 13.7374, longitude: 100.5604, aliases: ['อโศก', 'เทอร์มินอล 21', 'terminal 21', 'สุขุมวิท 21', 'ประสานมิตร', 'เขตวัฒนา'] },
  { code: 'BTS-E5', system: 'bts', line: 'sukhumvit', seq: 12, nameTh: 'พร้อมพงษ์', nameEn: 'Phrom Phong', district: 'วัฒนา', latitude: 13.7305, longitude: 100.5698, aliases: ['พร้อมพงษ์', 'เอ็มควอเทียร์', 'เอ็มโพเรียม', 'สุขุมวิท 24', 'สุขุมวิท 39'] },
  { code: 'BTS-E6', system: 'bts', line: 'sukhumvit', seq: 13, nameTh: 'ทองหล่อ', nameEn: 'Thong Lo', district: 'วัฒนา', latitude: 13.7242, longitude: 100.5785, aliases: ['ทองหล่อ', 'สุขุมวิท 55'] },
  { code: 'BTS-E7', system: 'bts', line: 'sukhumvit', seq: 14, nameTh: 'เอกมัย', nameEn: 'Ekkamai', district: 'วัฒนา', latitude: 13.7194, longitude: 100.5852, aliases: ['เอกมัย', 'เกตเวย์เอกมัย', 'สุขุมวิท 63'] },
  { code: 'BTS-E8', system: 'bts', line: 'sukhumvit', seq: 15, nameTh: 'พระโขนง', nameEn: 'Phra Khanong', district: 'คลองเตย', latitude: 13.7152, longitude: 100.5913, aliases: ['พระโขนง', 'เขตพระโขนง'] },
  { code: 'BTS-E9', system: 'bts', line: 'sukhumvit', seq: 16, nameTh: 'อ่อนนุช', nameEn: 'On Nut', district: 'วัฒนา', latitude: 13.7058, longitude: 100.6010, aliases: ['อ่อนนุช', 'สวนหลวง', 'พัฒนาการ'] },
  { code: 'BTS-E11', system: 'bts', line: 'sukhumvit', seq: 18, nameTh: 'ปุณณวิถี', nameEn: 'Punnawithi', district: 'พระโขนง', latitude: 13.6892, longitude: 100.6091, aliases: ['ปุณณวิถี', 'true digital park', 'สุขุมวิท 101'] },
  { code: 'BTS-E12', system: 'bts', line: 'sukhumvit', seq: 19, nameTh: 'อุดมสุข', nameEn: 'Udom Suk', district: 'บางนา', latitude: 13.6798, longitude: 100.6096, aliases: ['อุดมสุข', 'ประเวศ', 'ศรีนครินทร์'] },
  { code: 'BTS-E13', system: 'bts', line: 'sukhumvit', seq: 20, nameTh: 'บางนา', nameEn: 'Bang Na', district: 'บางนา', latitude: 13.6682, longitude: 100.6048, aliases: ['บางนา', 'เขตบางนา', 'ไบเทค', 'ไบเทค บางนา', 'bitec'] },
  { code: 'BTS-E14', system: 'bts', line: 'sukhumvit', seq: 21, nameTh: 'แบริ่ง', nameEn: 'Bearing', district: 'บางนา', latitude: 13.6612, longitude: 100.6019, aliases: ['แบริ่ง', 'ลาซาล', 'สำโรง'] },

  // BTS Silom Line
  { code: 'BTS-W1', system: 'bts', line: 'silom', seq: -1, nameTh: 'สนามกีฬาแห่งชาติ', nameEn: 'National Stadium', district: 'ปทุมวัน', latitude: 13.7465, longitude: 100.5291, aliases: ['สนามกีฬาแห่งชาติ', 'มาบุญครอง', 'mbk', 'หอศิลป์'] },
  { code: 'BTS-S1', system: 'bts', line: 'silom', seq: 1, nameTh: 'ราชดำริ', nameEn: 'Ratchadamri', district: 'ปทุมวัน', latitude: 13.7394, longitude: 100.5394, aliases: ['ราชดำริ'] },
  { code: 'BTS-S2', system: 'bts', line: 'silom', seq: 2, nameTh: 'ศาลาแดง', nameEn: 'Sala Daeng', district: 'บางรัก', latitude: 13.7285, longitude: 100.5346, aliases: ['ศาลาแดง', 'สีลมคอมเพล็กซ์', 'สีลม', 'บางรัก', 'เขตบางรัก'] },
  { code: 'BTS-S3', system: 'bts', line: 'silom', seq: 3, nameTh: 'ช่องนนทรี', nameEn: 'Chong Nonsi', district: 'บางรัก', latitude: 13.7237, longitude: 100.5294, aliases: ['ช่องนนทรี', 'สาทร', 'เขตสาทร', 'มหานคร', 'นราธิวาส'] },
  { code: 'BTS-S5', system: 'bts', line: 'silom', seq: 5, nameTh: 'สุรศักดิ์', nameEn: 'Surasak', district: 'สาทร', latitude: 13.7192, longitude: 100.5215, aliases: ['สุรศักดิ์', 'ยานนาวา'] },
  { code: 'BTS-S6', system: 'bts', line: 'silom', seq: 6, nameTh: 'สะพานตากสิน', nameEn: 'Saphan Taksin', district: 'สาทร', latitude: 13.7188, longitude: 100.5141, aliases: ['สะพานตากสิน', 'เจริญกรุง', 'บางคอแหลม'] },
  { code: 'BTS-S8', system: 'bts', line: 'silom', seq: 8, nameTh: 'วงเวียนใหญ่', nameEn: 'Wongwian Yai', district: 'คลองสาน', latitude: 13.7210, longitude: 100.4952, aliases: ['วงเวียนใหญ่', 'คลองสาน', 'ธนบุรี', 'ไอคอนสยาม'] },
  { code: 'BTS-S12', system: 'bts', line: 'silom', seq: 12, nameTh: 'บางหว้า', nameEn: 'Bang Wa', district: 'ภาษีเจริญ', latitude: 13.7205, longitude: 100.4578, aliases: ['บางหว้า', 'เพชรเกษม', 'ภาษีเจริญ', 'บางแค'] },

  // MRT Blue Line Loop
  { code: 'MRT-BL10', system: 'mrt', line: 'blue', seq: 10, nameTh: 'เตาปูน', nameEn: 'Tao Poon', district: 'บางซื่อ', latitude: 13.8062, longitude: 100.5307, aliases: ['เตาปูน'] },
  { code: 'MRT-BL11', system: 'mrt', line: 'blue', seq: 11, nameTh: 'บางซื่อ', nameEn: 'Bang Sue', district: 'บางซื่อ', latitude: 13.8037, longitude: 100.5390, aliases: ['บางซื่อ', 'เขตบางซื่อ', 'สาขาบางซื่อ', 'กรุงเทพอภิวัฒน์'] },
  { code: 'MRT-BL12', system: 'mrt', line: 'blue', seq: 12, nameTh: 'กำแพงเพชร', nameEn: 'Kamphaeng Phet', district: 'จตุจักร', latitude: 13.7982, longitude: 100.5484, aliases: ['กำแพงเพชร', 'อตก'] },
  { code: 'MRT-BL13', system: 'mrt', line: 'blue', seq: 13, nameTh: 'สวนจตุจักร', nameEn: 'Chatuchak Park', district: 'จตุจักร', latitude: 13.8027, longitude: 100.5539, aliases: ['สวนจตุจักร'] },
  { code: 'MRT-BL14', system: 'mrt', line: 'blue', seq: 14, nameTh: 'พหลโยธิน', nameEn: 'Phahon Yothin', district: 'จตุจักร', latitude: 13.8128, longitude: 100.5612, aliases: ['ยูเนี่ยนมอลล์', 'พหลโยธิน'] },
  { code: 'MRT-BL15', system: 'mrt', line: 'blue', seq: 15, nameTh: 'ลาดพร้าว', nameEn: 'Lat Phrao', district: 'จตุจักร', latitude: 13.8063, longitude: 100.5734, aliases: ['ลาดพร้าว', 'แยกลาดพร้าว', 'รัชดา-ลาดพร้าว', 'วังทองหลาง', 'บางกะปิ'] },
  { code: 'MRT-BL17', system: 'mrt', line: 'blue', seq: 17, nameTh: 'สุทธิสาร', nameEn: 'Sutthisan', district: 'ห้วยขวาง', latitude: 13.7897, longitude: 100.5742, aliases: ['สุทธิสาร', 'สุทธิสารวินิจฉัย', 'สุทธิพงศ์'] },
  { code: 'MRT-BL18', system: 'mrt', line: 'blue', seq: 18, nameTh: 'ห้วยขวาง', nameEn: 'Huai Khwang', district: 'ห้วยขวาง', latitude: 13.7785, longitude: 100.5736, aliases: ['ห้วยขวาง', 'เขตห้วยขวาง', 'ตลาดห้วยขวาง'] },
  { code: 'MRT-BL19', system: 'mrt', line: 'blue', seq: 19, nameTh: 'ศูนย์วัฒนธรรมแห่งประเทศไทย', nameEn: 'Thailand Cultural Centre', district: 'ห้วยขวาง', latitude: 13.7663, longitude: 100.5698, aliases: ['ศูนย์วัฒนธรรม', 'เอสพลานาด', 'รัชดา', 'รัชดาภิเษก'] },
  { code: 'MRT-BL20', system: 'mrt', line: 'blue', seq: 20, nameTh: 'พระราม 9', nameEn: 'Phra Ram 9', district: 'ห้วยขวาง', latitude: 13.7582, longitude: 100.5662, aliases: ['พระราม 9', 'เซ็นทรัลพระราม 9', 'เซ็นทรัล พระราม 9', 'จีทาวเวอร์', 'เขตดินแดง'] },
  { code: 'MRT-BL21', system: 'mrt', line: 'blue', seq: 21, nameTh: 'เพชรบุรี', nameEn: 'Phetchaburi', district: 'ราชเทวี', latitude: 13.7487, longitude: 100.5633, aliases: ['เพชรบุรี', 'มักกะสัน', 'อโศก-เพชรบุรี'] },
  { code: 'MRT-BL22', system: 'mrt', line: 'blue', seq: 22, nameTh: 'สุขุมวิท', nameEn: 'Sukhumvit', district: 'วัฒนา', latitude: 13.7376, longitude: 100.5613, aliases: ['mrt สุขุมวิท'] },
  { code: 'MRT-BL23', system: 'mrt', line: 'blue', seq: 23, nameTh: 'ศูนย์การประชุมแห่งชาติสิริกิติ์', nameEn: 'Queen Sirikit National Convention Centre', district: 'คลองเตย', latitude: 13.7231, longitude: 100.5601, aliases: ['ศูนย์สิริกิติ์', 'qsncc', 'คลองเตย', 'เขตคลองเตย', 'ไทยเบฟควอเตอร์', 'พระราม 4'] },
  { code: 'MRT-BL25', system: 'mrt', line: 'blue', seq: 25, nameTh: 'ลุมพินี', nameEn: 'Lumphini', district: 'ปทุมวัน', latitude: 13.7256, longitude: 100.5458, aliases: ['ลุมพินี', 'วันแบงค็อก', 'one bangkok'] },
  { code: 'MRT-BL26', system: 'mrt', line: 'blue', seq: 26, nameTh: 'สีลม', nameEn: 'Si Lom', district: 'บางรัก', latitude: 13.7292, longitude: 100.5367, aliases: ['mrt สีลม'] },
  { code: 'MRT-BL27', system: 'mrt', line: 'blue', seq: 27, nameTh: 'สามย่าน', nameEn: 'Sam Yan', district: 'ปทุมวัน', latitude: 13.7336, longitude: 100.5287, aliases: ['สามย่าน', 'สามย่านมิตรทาวน์', 'จุฬา', 'จามจุรี'] },
  { code: 'MRT-BL28', system: 'mrt', line: 'blue', seq: 28, nameTh: 'หัวลำโพง', nameEn: 'Hua Lamphong', district: 'ปทุมวัน', latitude: 13.7376, longitude: 100.5172, aliases: ['หัวลำโพง', 'บรรทัดทอง'] },
  { code: 'MRT-BL29', system: 'mrt', line: 'blue', seq: 29, nameTh: 'วัดมังกร', nameEn: 'Wat Mangkon', district: 'สัมพันธวงศ์', latitude: 13.7422, longitude: 100.5097, aliases: ['เยาวราช', 'วัดมังกร', 'สัมพันธวงศ์'] },
  { code: 'MRT-BL30', system: 'mrt', line: 'blue', seq: 30, nameTh: 'สามยอด', nameEn: 'Sam Yot', district: 'พระนคร', latitude: 13.7471, longitude: 100.5015, aliases: ['สามยอด', 'วังบูรพา', 'พระนคร'] },
  { code: 'MRT-BL34', system: 'mrt', line: 'blue', seq: 34, nameTh: 'บางขุนนนท์', nameEn: 'Bang Khun Non', district: 'บางกอกน้อย', latitude: 13.7634, longitude: 100.4733, aliases: ['บางขุนนนท์', 'ปิ่นเกล้า', 'จรัญสนิทวงศ์', 'บางกอกน้อย', 'ตลิ่งชัน'] },

  // MRT Purple Line
  { code: 'MRT-PP11', system: 'mrt', line: 'purple', seq: 11, nameTh: 'ศูนย์ราชการนนทบุรี', nameEn: 'Nonthaburi Civic Center', district: 'นนทบุรี', latitude: 13.8602, longitude: 100.5132, aliases: ['นนทบุรี', 'แคราย', 'รัตนาธิเบศร์'] },
  { code: 'MRT-PP15', system: 'mrt', line: 'purple', seq: 15, nameTh: 'บางซ่อน', nameEn: 'Bang Son', district: 'บางซื่อ', latitude: 13.8205, longitude: 100.5324, aliases: ['บางซ่อน', 'วงศ์สว่าง'] },
  { code: 'MRT-PP16', system: 'mrt', line: 'purple', seq: 16, nameTh: 'เตาปูน (สายสีม่วง)', nameEn: 'Tao Poon Purple', district: 'บางซื่อ', latitude: 13.8062, longitude: 100.5307, aliases: ['สายสีม่วง เตาปูน'] },
];

export function findNearestStation(
  latitude: number,
  longitude: number,
  system?: 'bts' | 'mrt'
): { station: TransitStation; distanceKm: number } {
  const candidates = system
    ? BANGKOK_STATIONS.filter((s) => s.system === system)
    : BANGKOK_STATIONS;

  let best = candidates[0];
  let bestDist = haversineDistanceKm(latitude, longitude, best.latitude, best.longitude);

  for (let i = 1; i < candidates.length; i++) {
    const s = candidates[i];
    const d = haversineDistanceKm(latitude, longitude, s.latitude, s.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return { station: best, distanceKm: bestDist };
}

export function resolveBangkokLocation(queryText: string | null | undefined): LocationPoint | null {
  if (!queryText || !queryText.trim()) return null;
  const q = queryText.toLowerCase().trim();

  if (/ออนไลน์|work\s*from\s*home|\bwfh\b/.test(q)) {
    return {
      id: 'loc-online',
      label: 'ทำงานออนไลน์ (Work From Home)',
      addressText: 'ทำงานออนไลน์จากที่พัก',
      district: 'ออนไลน์',
      province: 'กรุงเทพมหานคร',
      latitude: 0,
      longitude: 0,
      geocodeConfidence: 'unknown',
      nearestStationCode: null,
    };
  }

  // Prefer explicit BTS/MRT mention if specified in query
  const prefersBts = q.includes('bts');
  const prefersMrt = q.includes('mrt');

  let matched: TransitStation | null = null;
  let longestAlias = 0;

  for (const station of BANGKOK_STATIONS) {
    if (prefersBts && station.system !== 'bts') continue;
    if (prefersMrt && station.system !== 'mrt') continue;

    const terms = [station.nameTh, station.nameEn.toLowerCase(), ...station.aliases];
    for (const term of terms) {
      const tl = term.toLowerCase();
      if (q.includes(tl) && tl.length > longestAlias) {
        matched = station;
        longestAlias = tl.length;
      }
    }
  }

  // Retry without system filter if none matched
  if (!matched && (prefersBts || prefersMrt)) {
    for (const station of BANGKOK_STATIONS) {
      const terms = [station.nameTh, station.nameEn.toLowerCase(), ...station.aliases];
      for (const term of terms) {
        const tl = term.toLowerCase();
        if (q.includes(tl) && tl.length > longestAlias) {
          matched = station;
          longestAlias = tl.length;
        }
      }
    }
  }

  if (!matched) {
    return null;
  }

  return {
    id: `loc-${matched.code.toLowerCase()}`,
    label: `${matched.nameTh} (${matched.system.toUpperCase()} ${matched.nameTh})`,
    addressText: queryText.trim(),
    district: matched.district,
    province: 'กรุงเทพมหานคร',
    latitude: matched.latitude,
    longitude: matched.longitude,
    // Station aliases identify an area, not a street address. Keep the
    // confidence honest so users know this point is a station-area estimate.
    geocodeConfidence: 'approximate',
    nearestStationCode: matched.code,
  };
}
