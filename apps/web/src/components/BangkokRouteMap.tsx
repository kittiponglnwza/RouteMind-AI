import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { JobEvaluationResult, LocationPoint, RouteOptionRecord } from '@routemind/shared';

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
  selectedRouteOption,
  onSelectJob,
  onPickOriginOnMap,
}: {
  origin: LocationPoint;
  evaluations: JobEvaluationResult[];
  selectedJobId: string | null;
  selectedRouteOption: RouteOptionRecord | null;
  onSelectJob: (jobId: string) => void;
  onPickOriginOnMap?: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const gmapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [useGoogleEmbed, setUseGoogleEmbed] = useState(false);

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
      className: 'map-tiles-dark',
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
      html: `<div style="background:#E5EAF2;color:#090D14;border:3px solid #8DAFE0;box-shadow:0 2px 10px rgba(0,0,0,0.6);border-radius:9999px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;">คุณ</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    L.marker([origin.latitude, origin.longitude], { icon: originIcon, zIndexOffset: 1000 })
      .bindPopup(`<strong>จุดเริ่มต้นของคุณ</strong><br/>${escapeHtml(origin.label)}`)
      .addTo(group);

    let activeDestination: LocationPoint | null = null;

    evaluations.forEach((item) => {
      const loc = item.job.location;
      if (!loc || item.job.employmentType === 'online') return;

      const isSelected = item.job.id === selectedJobId;
      if (isSelected) activeDestination = loc;

      let bg = '#253044';
      let fg = '#E5EAF2';
      let border = '#8996A9';
      if (item.job.scamRiskScore >= 60) {
        bg = '#E39A9A';
        fg = '#090D14';
        border = '#E5EAF2';
      } else if (isSelected) {
        bg = '#83BCA2';
        fg = '#090D14';
        border = '#E5EAF2';
      } else if (item.matchPassed) {
        bg = '#8DAFE0';
        fg = '#090D14';
        border = '#E5EAF2';
      }

      const size = isSelected ? 34 : 26;
      const scoreText = Math.round(item.totalWeightedScore);

      const jobIcon = L.divIcon({
        className: 'custom-job-pin',
        html: `<div style="background:${bg};color:${fg};border:2px solid ${border};box-shadow:0 2px 8px rgba(0,0,0,0.55);border-radius:8px;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;">${scoreText}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const safeTitle = escapeHtml(item.job.title);
      const netLabel =
        item.netIncomeDailyThb !== null ? `${item.netIncomeDailyThb} บ./วัน` : 'รอตรวจสอบ';

      const marker = L.marker([loc.latitude, loc.longitude], {
        icon: jobIcon,
        zIndexOffset: isSelected ? 800 : 100,
      }).addTo(group);
      const locationAccuracy =
        loc.geocodeConfidence === 'exact' ? 'พิกัดที่อยู่' : 'พิกัดย่านโดยประมาณ';
      marker.bindTooltip(`<strong>${safeTitle}</strong><br/>${locationAccuracy}<br/>รายได้สุทธิ: ${netLabel}`, {
        direction: 'top',
      });
      marker.on('click', () => onSelectJob(item.job.id));
    });

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const routeSegments =
      evaluations.find((item) => item.job.id === selectedJobId)?.routePlan?.options.find(
        (option) => option.id === selectedRouteOption?.id
      )?.segments ?? selectedRouteOption?.segments;
    if (activeDestination && routeSegments?.some((segment) => segment.geometry.length > 1)) {
      const lines = routeSegments
        .filter((segment) => segment.geometry.length > 1)
        .map((segment) => {
          const rail = segment.mode === 'bts' || segment.mode === 'mrt' || segment.mode === 'mixed';
          const railColor = segment.mode === 'mixed' ? '#83BCA2' : '#8DAFE0';
          const line = L.polyline(segment.geometry, {
            color: rail ? railColor : '#8996A9',
            weight: rail ? 5 : 3,
            dashArray: rail ? undefined : '5 6',
            opacity: rail ? 0.95 : 0.72,
          }).addTo(group);
          if (rail) {
            segment.geometry.forEach((point, index) => {
              const isBoard = index === 0;
              const isAlight = index === segment.geometry.length - 1;
              if (isBoard || isAlight || index % 2 === 0) {
                const dot = L.circleMarker(point, {
                  radius: isBoard || isAlight ? 6 : 4,
                  color: '#0B121D',
                  weight: 2,
                  fillColor: isBoard || isAlight ? '#E5EAF2' : railColor,
                  fillOpacity: 1,
                }).addTo(group);
                if (isBoard && selectedRouteOption?.boardStation) {
                  dot.bindTooltip(
                    `ขึ้นที่ ${escapeHtml(selectedRouteOption.boardStation.system.toUpperCase())} ${escapeHtml(selectedRouteOption.boardStation.nameTh)}`,
                    { direction: 'top' }
                  );
                } else if (isAlight && selectedRouteOption?.alightStation) {
                  dot.bindTooltip(
                    `ลงที่ ${escapeHtml(selectedRouteOption.alightStation.system.toUpperCase())} ${escapeHtml(selectedRouteOption.alightStation.nameTh)}`,
                    { direction: 'top' }
                  );
                }
              }
            });
          }
          return line;
        });

      const bounds = L.featureGroup(lines).getBounds().pad(0.3);
      if (prefersReducedMotion) {
        map.fitBounds(bounds, { animate: false });
      } else {
        map.flyToBounds(bounds, { duration: 0.4 });
      }
    } else {
      map.setView([origin.latitude, origin.longitude], 12, { animate: false });
    }
  }, [origin, evaluations, selectedJobId, selectedRouteOption, onSelectJob, useGoogleEmbed]);

  const activeDest = evaluations.find((e) => e.job.id === selectedJobId)?.job.location;

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-card shadow-sm">
      {gmapsApiKey && (
        <div className="flex items-center justify-end gap-2 border-b border-line bg-well px-3 py-1.5 text-xs">
          <button
            type="button"
            onClick={() => setUseGoogleEmbed((v) => !v)}
            className="cursor-pointer rounded border border-accent bg-card px-2.5 py-1 font-semibold text-accent"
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-well px-3.5 py-2 text-xs text-fg-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded-full border border-accent bg-fg" /> จุดเริ่มต้นคุณ
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-success" /> งานที่เลือกอยู่
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-accent" /> ผ่านเกณฑ์
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-3 w-3 rounded bg-danger" /> เสี่ยงสูง
          </span>
        </div>
          <span>เส้นทึบแสดงแนวสถานีรถไฟฟ้า เส้นประคือช่วงเชื่อมต่อโดยประมาณ</span>
      </div>
    </div>
  );
}
