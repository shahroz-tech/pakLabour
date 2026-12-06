import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#0F2A4A',
          dark: '#0A1E36',
          light: '#1E3A5F'
        },
        amberwarm: {
          DEFAULT: '#D97706',
          hover: '#B45309',
          soft: '#FEF3C7'
        },
        surface: '#F8FAFC',
        borderline: '#CBD5E1'
      },
      fontFamily: {
        sans: ['Inter', 'Noto Nastaliq Urdu', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};

export default config;
