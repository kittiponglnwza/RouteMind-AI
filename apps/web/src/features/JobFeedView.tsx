import { RefreshCw } from 'lucide-react';

function syncLabel(value: string | null): string {
  if (!value) return 'ยังไม่มีประวัติการดึงฟีด';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'ยังไม่มีประวัติการดึงฟีด';
  return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function JobFeedView({
  configured,
  lastSyncedAt,
  syncIntervalMinutes,
  isBusy,
  onSync,
}: {
  configured: boolean;
  lastSyncedAt: string | null;
  syncIntervalMinutes: number;
  isBusy: boolean;
  onSync: () => void;
}) {
  const automaticSyncLabel = syncIntervalMinutes > 0
    ? `ทุก ${syncIntervalMinutes} นาที`
    : 'ปิดการดึงอัตโนมัติ';
  return (
    <section className="max-w-3xl space-y-7">
      <div className="border-b border-line pb-6">
        <p className="text-sm text-accent">แหล่งประกาศงาน</p>
        <h2 className="mt-2 font-heading text-2xl font-medium text-fg">ข้อมูลประกาศจากฟีดที่ได้รับอนุญาต</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-fg-muted">
          RouteMind ล้างรายการงานเดิมแล้ว และอ่านประกาศจากฟีด JSON บนเซิร์ฟเวอร์เท่านั้น ฟีดที่ตั้งค่าไว้จะถูกตรวจ{automaticSyncLabel} และรายการที่ไม่ถูกพบซ้ำจะหมดอายุจากหน้าค้นหาภายใน 24 ชั่วโมง
        </p>
      </div>
      <div className="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
        <div>
          <p className="font-medium text-fg">{configured ? 'ตั้งค่า URL ฟีดแล้ว' : 'ยังไม่ได้ตั้งค่า URL ฟีด'}</p>
          <p className="mt-1 text-sm text-fg-muted">
            {configured ? `ดึงข้อมูลล่าสุด: ${syncLabel(lastSyncedAt)}` : 'ผู้ดูแลระบบต้องกำหนด AUTHORIZED_JOB_FEED_URL ใน environment ของ API'}
          </p>
        </div>
        <button type="button" onClick={onSync} disabled={!configured || isBusy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-fg transition-colors hover:bg-well disabled:cursor-not-allowed disabled:text-fg-muted">
          <RefreshCw className={`h-4 w-4 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isBusy ? 'กำลังดึงข้อมูล' : 'ดึงฟีดตอนนี้'}
        </button>
      </div>
      <div className="border-y border-line py-5">
        <h3 className="font-medium text-fg">รูปแบบข้อมูลที่ฟีดต้องส่ง</h3>
        <p className="mt-2 text-sm leading-6 text-fg-muted">
          ส่งเป็นรายการ JSON โดยแต่ละประกาศมี <code className="text-fg">sourceUrl</code>, <code className="text-fg">sourceType</code>, <code className="text-fg">rawText</code> และ <code className="text-fg">postedAt</code> ถ้าแหล่งต้นทางมีวันประกาศจริง ระบบจะไม่เติมวันที่ปัจจุบันแทนวันที่ที่หายไป
        </p>
        <p className="mt-3 text-sm leading-6 text-fg-muted">
          ฟีดต้องมาจากแหล่งที่ได้รับอนุญาตและใช้ URL สาธารณะ งานที่อยู่ในฟีดจะถูกปรับปรุงเมื่อข้อมูลต้นทางเปลี่ยน และระบบจะไม่สร้างประกาศตัวอย่างหรืออ่านข้อมูลจากฐานข้อมูลเก่ามาแสดง
        </p>
      </div>
    </section>
  );
}
