/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        mirage: {
          bg: '#06080d',
          bgAlt: '#0b0f18',
          surface: '#0f1320',
          surfaceAlt: '#151a2b',
          surfaceHover: '#1a2035',
          border: '#1e2740',
          borderLight: '#283350',
          accent: '#3b82f6',       // electric blue
          accentLight: '#60a5fa',
          accentGlow: '#2563eb',
          cyan: '#06b6d4',
          purple: '#a855f7',
          gold: '#f59e0b',
          success: '#22c55e',
          danger: '#ef4444',
          warning: '#f59e0b',
          text: '#e2e8f0',
          textSecondary: '#94a3b8',
          textMuted: '#64748b',
          textDim: '#475569',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 24px rgba(59, 130, 246, 0.15)',
        glowLg: '0 0 40px rgba(59, 130, 246, 0.2)',
        glowAccent: '0 0 30px rgba(59, 130, 246, 0.25)',
        glowPurple: '0 0 30px rgba(168, 85, 247, 0.2)',
        glowGold: '0 0 30px rgba(245, 158, 11, 0.2)',
        card: '0 1px 3px rgba(0, 0, 0, 0.3), 0 4px 16px rgba(0, 0, 0, 0.2)',
        cardHover: '0 4px 24px rgba(0, 0, 0, 0.3), 0 0 40px rgba(59, 130, 246, 0.08)',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'ping-slow': 'ping 2s cubic-bezier(0, 0, 0.2, 1) infinite',
        'fade-in': 'fadeIn 0.3s ease-out',
        'slide-up': 'slideUp 0.4s ease-out',
        'scale-in': 'scaleIn 0.3s ease-out',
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
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
};
