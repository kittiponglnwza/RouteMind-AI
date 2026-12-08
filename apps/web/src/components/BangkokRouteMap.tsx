import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { JobEvaluationResult, LocationPoint } from '@routemind/shared';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function BangkokRouteMap({
  origin,
  evaluations,
  selectedJobId,
  onSelectJob,
  onPickOriginOnMap,
}: {
  origin: LocationPoint;
  evaluations: JobEvaluationResult[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  onPickOriginOnMap?: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const gmapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [useGoogleEmbed, setUseGoogleEmbed] = useState<boolean>(Boolean(gmapsApiKey));

  useEffect(() => {
    if (useGoogleEmbed || !containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [origin.latitude, origin.longitude],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [useGoogleEmbed]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPickOriginOnMap) return;
    const handler = (e: L.LeafletMouseEvent) => {
      onPickOriginOnMap(
        Math.round(e.latlng.lat * 10000) / 10000,
        Math.round(e.latlng.lng * 10000) / 10000
      );
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onPickOriginOnMap, useGoogleEmbed]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || useGoogleEmbed) return;

    group.clearLayers();

    const originIcon = L.divIcon({
      className: 'custom-origin-pin',
      html: `<div style="background:#0C4A6E;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.32);border-radius:9999px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;">คุณ</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    L.marker([origin.latitude, origin.longitude], { icon: originIcon, zIndexOffset: 1000 })
      .bindPopup(`<strong>จุดเริ่มต้นของคุณ</strong><br/>${escapeHtml(origin.label)}`)
      .addTo(group);

    let activeDestination: LocationPoint | null = null;

    evaluations.forEach((item, idx) => {
      const loc = item.job.location;
      if (!loc || item.job.employmentType === 'online') return;

      const isSelected = item.job.id === selectedJobId;
      if (isSelected) activeDestination = loc;

      // De-overlap markers that sit almost directly on top of origin
      const nearOrigin =
        Math.abs(loc.latitude - origin.latitude) < 0.001 &&
        Math.abs(loc.longitude - origin.longitude) < 0.001;
      const lat = nearOrigin ? loc.latitude + 0.0014 * ((idx % 3) + 1) : loc.latitude;
      const lng = nearOrigin ? loc.longitude + 0.0014 : loc.longitude;

      const bg =
        item.job.scamRiskScore >= 60
          ? '#DC2626'
          : isSelected
          ? '#16A34A'
          : item.matchPassed
          ? '#0369A1'
          : '#475569';

      const size = isSelected ? 34 : 26;
      const scoreText = Math.round(item.totalWeightedScore);

      const jobIcon = L.divIcon({
        className: 'custom-job-pin',
        html: `<div style="background:${bg};color:${isSelected ? '#000' : '#fff'};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.28);border-radius:8px;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;">${scoreText}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const safeTitle = escapeHtml(item.job.title);
      const netLabel =
        item.netIncomeDailyThb !== null ? `${item.netIncomeDailyThb} บ./วัน` : 'รอตรวจสอบ';

      const marker = L.marker([lat, lng], {
        icon: jobIcon,
        zIndexOffset: isSelected ? 800 : 100,
      }).addTo(group);
      marker.bindTooltip(`<strong>${safeTitle}</strong><br/>รายได้สุทธิ: ${netLabel}`, {
        direction: 'top',
      });
      marker.on('click', () => onSelectJob(item.job.id));
    });

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (activeDestination) {
      const dest: LocationPoint = activeDestination;
      const line = L.polyline(
        [
          [origin.latitude, origin.longitude],
          [dest.latitude, dest.longitude],
        ],
        {
          color: '#0369A1',
          weight: 4,
          dashArray: '8 6',
          opacity: 0.9,
        }
      ).addTo(group);

      const bounds = line.getBounds().pad(0.3);
      if (prefersReducedMotion) {
        map.fitBounds(bounds, { animate: false });
      } else {
        map.flyToBounds(bounds, { duration: 0.4 });
      }
    } else {
      map.setView([origin.latitude, origin.longitude], 12, { animate: false });
    }
  }, [origin, evaluations, selectedJobId, onSelectJob, useGoogleEmbed]);

  const activeDest = evaluations.find((e) => e.job.id === selectedJobId)?.job.location;

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#BAE6FD] bg-white shadow-sm">
      {gmapsApiKey && (
        <div className="flex items-center justify-end gap-2 border-b border-[#BAE6FD] bg-[#F0F9FF] px-3 py-1.5 text-xs">
          <button
            type="button"
            onClick={() => setUseGoogleEmbed((v) => !v)}
            className="cursor-pointer rounded border border-[#0369A1] bg-white px-2.5 py-1 font-semibold text-[#0369A1]"
          >
            {useGoogleEmbed ? 'สลับเป็นแผนที่หมุดรวม (OSM)' : 'สลับเป็น Google Maps Embed'}
          </button>
        </div>
      )}

      {useGoogleEmbed && gmapsApiKey && activeDest ? (
        <iframe
          title="Google Maps Transit Directions"
          className="h-[380px] w-full border-0 lg:h-[440px]"
          loading="lazy"
          src={`https://www.google.com/maps/embed/v1/directions?key=${encodeURIComponent(
            gmapsApiKey
          )}&origin=${origin.latitude},${origin.longitude}&destination=${activeDest.latitude},${
            activeDest.longitude
          }&mode=transit`}
        />
      ) : (
        <div ref={containerRef} className="h-[380px] w-full lg:h-[440px]" />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-2 text-xs text-[#475569]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded-full bg-[#0C4A6E]" /> จุดเริ่มต้นคุณ
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-[#16A34A]" /> งานที่เลือกอยู่
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-[#0369A1]" /> ผ่านเกณฑ์
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-[#DC2626]" /> เสี่ยงสูง
          </span>
        </div>
        <span>คลิกบนแผนที่เพื่อปักหมุดจุดเริ่มต้นใหม่ หรือคลิกตัวเลขคะแนนเพื่อดูเส้นทาง</span>
      </div>
    </div>
  );
}
