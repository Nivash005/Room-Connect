import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          main: '#111318',
          secondary: '#1B202B',
          card: '#202633',
          hover: '#262E3D',
        },
        accent: {
          primary: '#6478F6',
          secondary: '#8B6EF5',
        },
        status: {
          success: '#21B881',
          warning: '#F0AD4E',
          danger: '#E65B68',
        },
        text: {
          primary: '#F5F6FA',
          secondary: '#9AA3B2',
        },
        border: {
          subtle: 'rgba(255, 255, 255, 0.08)',
          strong: 'rgba(255, 255, 255, 0.14)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      borderRadius: {
        lg: '12px',
        md: '8px',
        sm: '6px',
      },
    },
  },
  plugins: [],
};

export default config;
