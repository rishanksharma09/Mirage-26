/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        heist: {
          bg: '#0a0d14',
          surface: '#121824',
          surfaceHover: '#1a2234',
          border: '#243048',
          accent: '#00e5ff',
          neon: '#39ff14',
          warning: '#ffb703',
          danger: '#ff0055',
          textMuted: '#8899b0',
        },
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      boxShadow: {
        neon: '0 0 20px rgba(0, 229, 255, 0.35)',
        alert: '0 0 25px rgba(255, 0, 85, 0.45)',
      },
    },
  },
  plugins: [],
};

