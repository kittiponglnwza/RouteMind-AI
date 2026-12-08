/** @type {import('tailwindcss').Config} */
// RouteMind AI — Luxury Dark Developer Palette (user-specified override of MASTER.md light palette)
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#090D14', // พื้นหลังหลัก — Deep Charcoal
        sidebar: '#0D1420', // Sidebar — Dark Navy
        card: '#111A28', // Card — Slate Dark
        well: '#0B121D', // Inset panels / inputs inside cards (derived)
        line: '#253044', // เส้นแบ่ง — Muted Slate
        fg: {
          DEFAULT: '#E5EAF2', // ตัวอักษรหลัก — Soft White
          muted: '#8996A9', // ตัวอักษรรอง — Cool Gray
        },
        ink: '#090D14', // Dark text on light accent/success fills
        accent: '#8DAFE0', // Accent — Muted Blue
        success: '#83BCA2', // Success — Sage Green
        warn: '#D8B47A', // Warning — Muted Amber (derived to match palette)
        danger: '#E39A9A', // Danger — Muted Rose (derived to match palette)
      },
      fontFamily: {
        heading: ['"Fira Code"', '"IBM Plex Sans Thai"', 'monospace'],
        sans: ['"Fira Sans"', '"IBM Plex Sans Thai"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
