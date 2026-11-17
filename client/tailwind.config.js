/** @type {import('tailwindcss').Config} */
// "Case File" heist theme: near-black ink, paper cream, one alarm red.
// Gold is only for rare loot, orange only for the Hot Zone.
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        mirage: {
          bg: '#121110',
          bgAlt: '#0B0A09',
          surface: '#121110',
          surfaceAlt: '#1B1A17',
          surfaceHover: '#22201C',
          border: '#3A3631',
          borderLight: '#4A453E',
          accent: '#E2483F', // alarm red, readable as text on ink
          accentLight: '#F07A70',
          accentGlow: '#B3261E',
          cyan: '#EDE6D6',
          purple: '#D9A441',
          gold: '#D9A441',
          success: '#5FBF77',
          danger: '#E2483F',
          warning: '#E8892B',
          text: '#EDE6D6',
          textSecondary: '#EDE6D6',
          textMuted: '#9C9483',
          textDim: '#9C9483',
        },
        // Case File palette
        paper: { DEFAULT: '#EDE6D6', dim: '#CFC6AE', dark: '#D9D1BE', line: '#A39A86' },
        ink: { DEFAULT: '#1B1A17', muted: '#5E574A', deep: '#0B0A09' },
        alarm: { DEFAULT: '#B3261E', bright: '#E2483F', dark: '#8A1F18' },
        loot: { DEFAULT: '#D9A441', dark: '#7A5A12' },
        hot: '#E8892B',
        intel: '#8FB3D9',
      },
      fontFamily: {
        display: ['Anton', 'Impact', 'sans-serif'],
        body: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
        sans: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
        type: ['"Special Elite"', '"Courier New"', 'monospace'],
      },
      // Hard edges everywhere (rounded-full stays round)
      borderRadius: {
        sm: '0px',
        DEFAULT: '0px',
        md: '0px',
        lg: '0px',
        xl: '0px',
        '2xl': '0px',
        '3xl': '0px',
      },
      boxShadow: {
        glow: 'none',
        glowLg: 'none',
        glowAccent: 'none',
        glowPurple: 'none',
        glowGold: 'none',
        card: 'none',
        cardHover: 'none',
        paper: '0 2px 0 rgba(0,0,0,0.35), 0 10px 24px rgba(0,0,0,0.35)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'ping-slow': 'ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.4s ease-out',
        'scale-in': 'scaleIn 0.3s ease-out',
        stamp: 'stamp 0.45s cubic-bezier(0.2, 1.6, 0.4, 1) both',
        shimmer: 'shimmer 2s linear infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        stamp: {
          '0%': { opacity: '0', transform: 'scale(2.2) rotate(-14deg)' },
          '100%': { opacity: '1', transform: 'scale(1) rotate(-14deg)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
};
