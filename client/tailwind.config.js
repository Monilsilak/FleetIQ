/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        volt: { 50: '#f7ffe0', 100: '#eaffb0', 400: '#c6f432', 500: '#a8dc12', 600: '#86b30a', 700: '#668808' },
        ink: { 900: '#0b0f14', 800: '#121821', 700: '#1b2430', 600: '#2a3544' },
      },
    },
  },
  plugins: [],
};
