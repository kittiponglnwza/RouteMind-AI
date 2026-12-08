/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#0369A1',
        secondary: '#0EA5E9',
        accent: '#16A34A',
        surface: '#F0F9FF',
        ink: '#0C4A6E',
        muted: '#E7EFF5',
        borderSky: '#BAE6FD',
      },
      fontFamily: {
        heading: ['"Fira Code"', '"IBM Plex Sans Thai"', 'monospace'],
        sans: ['"Fira Sans"', '"IBM Plex Sans Thai"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
