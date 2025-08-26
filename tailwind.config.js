
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: {
          900: '#0f172a',
          800: '#111827',
          700: '#1f2937',
          600: '#374151'
        }
      }
    },
  },
  plugins: [],
}
