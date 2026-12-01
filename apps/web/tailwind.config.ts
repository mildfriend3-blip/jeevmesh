import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        jm: {
          bg: 'var(--jm-bg)',
          surface: 'var(--jm-surface)',
          elevated: 'var(--jm-surface-elevated)',
          border: 'var(--jm-border)',
          text: 'var(--jm-text)',
          muted: 'var(--jm-text-muted)',
          brand: 'var(--jm-brand)',
          sos: 'var(--jm-sos)',
          warn: 'var(--jm-warn)',
          ok: 'var(--jm-ok)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cascadia Code', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
