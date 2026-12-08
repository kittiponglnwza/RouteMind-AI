import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { JobEvaluationResult, LocationPoint } from '@routemind/shared';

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

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [origin.latitude, origin.longitude],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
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
  }, []);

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
  }, [onPickOriginOnMap]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // User Origin Marker
    const originIcon = L.divIcon({
      className: 'custom-origin-pin',
      html: `<div style="background:#0369A1;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.28);border-radius:9999px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;">คุณ</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });

    L.marker([origin.latitude, origin.longitude], { icon: originIcon })
      .bindPopup(`<strong>จุดเริ่มต้นของคุณ</strong><br/>${origin.label}`)
      .addTo(group);

    let activeDestination: LocationPoint | null = null;

    for (const item of evaluations) {
      const loc = item.job.location;
      if (!loc || item.job.employmentType === 'online') continue;

      const isSelected = item.job.id === selectedJobId;
      if (isSelected) activeDestination = loc;

      const bg =
        item.job.scamRiskScore >= 60
          ? '#DC2626'
          : isSelected
          ? '#16A34A'
          : item.matchPassed
          ? '#0284C7'
          : '#64748B';

      const size = isSelected ? 34 : 26;
      const scoreText = Math.round(item.totalWeightedScore);

      const jobIcon = L.divIcon({
        className: 'custom-job-pin',
        html: `<div style="background:${bg};color:${isSelected ? '#000' : '#fff'};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.25);border-radius:8px;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;">${scoreText}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([loc.latitude, loc.longitude], { icon: jobIcon }).addTo(group);
      marker.bindTooltip(
        `<strong>${item.job.title}</strong><br/>รายได้สุทธิ: ${
          item.netIncomeDailyThb !== null ? `${item.netIncomeDailyThb} บ./วัน` : 'รอตรวจสอบ'
        }`,
        { direction: 'top' }
      );
      marker.on('click', () => onSelectJob(item.job.id));
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (activeDestination) {
      const line = L.polyline(
        [
          [origin.latitude, origin.longitude],
          [activeDestination.latitude, activeDestination.longitude],
        ],
        {
          color: '#0369A1',
          weight: 4,
          dashArray: '8 6',
          opacity: 0.9,
        }
      ).addTo(group);

      const bounds = line.getBounds().pad(0.28);
      if (prefersReducedMotion) {
        map.fitBounds(bounds, { animate: false });
      } else {
        map.flyToBounds(bounds, { duration: 0.45 });
      }
    } else {
      if (prefersReducedMotion) {
        map.setView([origin.latitude, origin.longitude], 12, { animate: false });
      } else {
        map.setView([origin.latitude, origin.longitude], 12);
      }
    }
  }, [origin, evaluations, selectedJobId, onSelectJob]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#BAE6FD] bg-white shadow-sm">
      <div ref={containerRef} className="h-[380px] w-full lg:h-[440px]" />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-2 text-xs text-[#475569]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded-full bg-[#0369A1]" /> จุดเริ่มต้นคุณ
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-[#16A34A]" /> งานที่เลือกอยู่
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-[#0284C7]" /> ผ่านเกณฑ์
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
