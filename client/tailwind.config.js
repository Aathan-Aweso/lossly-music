/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,jsx,ts,tsx}',
    './public/index.html'
  ],
  theme: {
    extend: {
      colors: {
        // Accent doubles as the "signal path" colour — used for playback,
        // active states and the lossless indicator.
        primary: {
          300: '#5eead4',
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e'
        },
        // Warm accent, reserved for hi-res / Atmos badges so quality tiers
        // stay visually distinct from ordinary UI state.
        hires: {
          300: '#f6d08a',
          400: '#eab464',
          500: '#d9973f'
        },
        // Near-black neutrals with a slight cool cast; deep enough for OLED
        // and for album art to be the brightest thing on screen.
        gray: {
          950: '#08080a',
          900: '#0d0d10',
          800: '#141418',
          700: '#1f1f25',
          600: '#2c2c34',
          500: '#4a4a55',
          400: '#8b8b98',
          300: '#b8b8c4',
          200: '#d8d8e0',
          100: '#f2f2f5'
        }
      },
      fontFamily: {
        // System stack: renders SF Pro on macOS and Segoe UI on Windows, so
        // it looks native and premium with no webfont request — which matters
        // because the CSP blocks external font hosts.
        sans: [
          '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Inter',
          'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'
        ],
        mono: [
          'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'
        ]
      },
      boxShadow: {
        glow: '0 0 24px -4px rgba(45, 212, 191, 0.45)',
        lift: '0 18px 40px -18px rgba(0, 0, 0, 0.9)'
      },
      animation: {
        'spin-slow': 'spin 3s linear infinite',
        'bar': 'bar 1.1s ease-in-out infinite',
        'rise': 'rise 0.4s ease-out both'
      },
      keyframes: {
        // Playing-indicator bars.
        bar: {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' }
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        }
      }
    }
  },
  plugins: []
};
