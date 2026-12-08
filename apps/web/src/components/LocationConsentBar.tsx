import React, { useEffect, useState } from 'react';
import { LocateFixed, MapPin, ShieldCheck, X } from 'lucide-react';
import type { UserProfileRecord } from '@routemind/shared';
import type { TransitStationDto } from '../lib/api';

export function LocationConsentBar({
  user,
  stations,
  onSelectOrigin,
  isUpdating,
}: {
  user: UserProfileRecord | null;
  stations: TransitStationDto[];
  onSelectOrigin: (input: {
    label: string;
    latitude: number;
    longitude: number;
    district?: string | null;
    gpsConsentGranted: boolean;
  }) => Promise<void>;
  isUpdating: boolean;
}) {
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  useEffect(() => {
    if (!showConsentModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowConsentModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showConsentModal]);

  const currentLabel = user?.homeLocation?.label ?? 'อนุสาวรีย์ชัยสมรภูมิ (BTS Victory Monument)';

  const handleStationChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value;
    const found = stations.find((s) => s.code === code);
    if (!found) return;
    await onSelectOrigin({
      label: `${found.nameTh} (${found.system.toUpperCase()} ${found.nameTh})`,
      latitude: found.latitude,
      longitude: found.longitude,
      district: found.district,
      gpsConsentGranted: user?.gpsConsentGranted ?? false,
    });
  };

  const handleConfirmGps = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('เบราว์เซอร์นี้ไม่รองรับ GPS กรุณาเลือกสถานีหรือจุดเริ่มต้นจากรายการแทน');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setShowConsentModal(false);
        await onSelectOrigin({
          label: `ตำแหน่ง GPS ปัจจุบัน (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          district: 'พิกัด GPS ผู้ใช้',
          gpsConsentGranted: true,
        });
      },
      () => {
        setGpsError(
          'ไม่สามารถเข้าถึงพิกัด GPS ได้ (ผู้ใช้ปฏิเสธสิทธิ์หรืออุปกรณ์ไม่พร้อม) สามารถเลือกสถานีต้นทางจากเมนูด้านข้างแทนได้ทันที'
        );
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BAE6FD] bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F0F9FF] text-[#0369A1]">
            <MapPin className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                จุดเริ่มต้นเดินทางของคุณ
              </span>
              {user?.gpsConsentGranted && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  ได้รับความยินยอม PDPA
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-[#0C4A6E]">{currentLabel}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="origin-station-select" className="sr-only">
            เลือกสถานีหรือย่านต้นทางในกรุงเทพฯ
          </label>
          <select
            id="origin-station-select"
            disabled={isUpdating}
            value={user?.homeLocation?.nearestStationCode ?? ''}
            onChange={handleStationChange}
            className="min-h-[44px] cursor-pointer rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-sm font-medium text-[#0C4A6E] transition-colors duration-200 focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/30"
          >
            <option value="" disabled>
              เปลี่ยนจุดเริ่มต้น (45+ สถานี BTS/MRT)...
            </option>
            {stations.map((st) => (
              <option key={st.code} value={st.code}>
                {st.system.toUpperCase()} {st.nameTh} ({st.district})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isUpdating}
            onClick={() => {
              setGpsError(null);
              setShowConsentModal(true);
            }}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 border-[#0369A1] bg-white px-3.5 py-2 text-sm font-semibold text-[#0369A1] transition-colors duration-200 hover:bg-[#F0F9FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
          >
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
            <span>ใช้ GPS ปัจจุบัน</span>
          </button>
        </div>
      </div>

      {showConsentModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdpa-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#BAE6FD] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[#0369A1]">
                <ShieldCheck className="h-6 w-6 shrink-0" aria-hidden="true" />
                <h2 id="pdpa-modal-title" className="font-heading text-lg font-bold text-[#0C4A6E]">
                  ขอความยินยอมใช้ตำแหน่งที่ตั้ง (PDPA)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowConsentModal(false)}
                aria-label="ปิดหน้าต่างขอความยินยอม"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              RouteMind AI ขอใช้พิกัดปัจจุบันของคุณเพื่อคำนวณระยะทาง เวลาเดินทาง และค่าโดยสารไปยังสถานที่ทำงานเท่านั้น
              โดยไม่เปิดเผยพิกัดละเอียดแก่บุคคลภายนอก และคุณสามารถเปลี่ยนกลับเป็นปักหมุดสถานีเองได้ตลอดเวลา
            </p>

            {gpsError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                {gpsError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConsentModal(false)}
                className="min-h-[44px] cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                ยกเลิก (เลือกสถานีเอง)
              </button>
              <button
                type="button"
                onClick={handleConfirmGps}
                className="min-h-[44px] cursor-pointer rounded-lg bg-[#16A34A] px-4 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]"
              >
                ยินยอมและอ่านพิกัด GPS
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
