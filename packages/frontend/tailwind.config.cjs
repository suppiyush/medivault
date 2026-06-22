/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans:  ["'Hanken Grotesk'", 'system-ui', 'sans-serif'],
        serif: ["'Newsreader'", 'serif'],
        mono:  ["'IBM Plex Mono'", 'monospace'],
      },
      colors: {
        // Legacy (landing, kept for compatibility)
        mint:  '#e2fcd6',
        teal:  { DEFAULT: '#14967f', 50: '#e6f7f4', 100: '#ccecee', 600: '#14967f', 700: '#0f7a68', 800: '#095d7e' },
        ocean: '#095d7e',
        ice:   '#ccecee',
        snow:  '#f1f9ff',
        // MediVault design system
        vault: {
          bg:      '#E9E3D6',
          card:    '#FCFAF5',
          border:  '#E7E0D0',
          subtle:  '#F2EDE0',
          line:    '#ECE6D6',
          divider: '#F0EBDD',
        },
        earth: {
          50:  '#FCFAF5',
          100: '#F5F0E4',
          200: '#F2EDE0',
          300: '#ECE6D6',
          400: '#E7E0D0',
          500: '#D8D0BE',
          600: '#CFC8B6',
          700: '#BCB9A8',
          800: '#A8A595',
          900: '#7C7B6E',
          950: '#6B6A5E',
        },
        peat: {
          light: '#4A4A3F',
          mid:   '#33332B',
          dark:  '#1E1F1A',
        },
        forest: {
          DEFAULT: '#1B5E4B',
          50:  '#E3EDE6',
          100: '#CDE2D2',
          200: '#CFE2D6',
          300: '#7FB39A',
          400: '#23795A',
          500: '#2E8B66',
          600: '#164A3B',
        },
        sienna: {
          DEFAULT: '#A86B2A',
          50:  '#F4EAD6',
          100: '#E7D6B2',
          dark: '#A8443A',
        },
      },
      boxShadow: {
        card:          '0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)',
        'card-md':     '0 4px 12px rgba(0,0,0,0.06), 0 1px 3px rgba(0,0,0,0.04)',
        'card-lg':     '0 8px 24px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.04)',
        'card-hover':  '0 8px 30px rgba(0,0,0,0.10), 0 2px 8px rgba(0,0,0,0.05)',
        'glow-teal':   '0 0 24px rgba(20,150,127,0.18)',
        'vault-card':  '0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)',
        'vault-modal': '0 24px 60px rgba(40,34,18,0.30)',
      },
      animation: {
        blob:          'blob 8s infinite',
        'gradient-x':  'gradient-x 12s ease infinite',
        float:         'float 6s ease-in-out infinite',
        'spin-slow':   'spin 3s linear infinite',
        'fade-in':     'fade-in 0.5s ease-out',
        'slide-up':    'slide-up 0.5s ease-out',
      },
      keyframes: {
        blob: {
          '0%':   { transform: 'translate(0px, 0px) scale(1)' },
          '33%':  { transform: 'translate(30px, -50px) scale(1.1)' },
          '66%':  { transform: 'translate(-20px, 20px) scale(0.9)' },
          '100%': { transform: 'translate(0px, 0px) scale(1)' },
        },
        'gradient-x': {
          '0%, 100%': { 'background-size': '200% 200%', 'background-position': 'left center' },
          '50%':       { 'background-size': '200% 200%', 'background-position': 'right center' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':       { transform: 'translateY(-12px)' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(20px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
};
