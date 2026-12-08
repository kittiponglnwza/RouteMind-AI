# Route Planner Page Overrides

> **PROJECT:** RouteMind AI
> **Generated:** 2026-12-08 20:56:18
> **Page Type:** Search Results

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 1200px
- **Layout:** Responsive grid

### Spacing Overrides

- No overrides — use Master spacing

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- No overrides — use Master colors

### Component Overrides

- Avoid: Draw tens of thousands of individual or DOM markers at every zoom level
- Avoid: Force all chips into one clipped row or hide overflow values
- Avoid: Mark decorative flights essential: true or start a requestAnimationFrame camera loop regardless of the motion setting

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Maps: Cluster points at low zoom with a count label, set clusterMaxZoom, and zoom into a cluster on click or Enter
- Layout: Wrap the collection or use an operable +n disclosure for hidden overflow values
- Maps: Keep MapLibre and Mapbox camera moves non-essential so the library skips them under prefers-reduced-motion; check prefers-reduced-motion yourself for custom loops (globe spin, Leaflet flyTo, deck.gl or Cesium flights) and jump instead of fly; give continuous map animation a pause control
