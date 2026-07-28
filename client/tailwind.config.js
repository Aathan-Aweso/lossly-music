/** @type {import('tailwindcss').Config} */
module.exports = {
  // Theme is driven by a `dark` class on <html>, set before first paint by the
  // inline script in public/index.html so there is no flash of the wrong theme.
  darkMode: 'class',
  content: [
    './src/**/*.{js,jsx,ts,tsx}',
    './public/index.html'
  ],
  theme: {
    extend: {
      colors: {
        // Semantic tokens resolve to CSS variables defined per theme in
        // index.css, so components are written once and work in both.
        bg: 'rgb(var(--c-bg) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        raised: 'rgb(var(--c-raised) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        faint: 'rgb(var(--c-faint) / <alpha-value>)',

        primary: {
          300: 'rgb(var(--c-accent-300) / <alpha-value>)',
          400: 'rgb(var(--c-accent-400) / <alpha-value>)',
          500: 'rgb(var(--c-accent-500) / <alpha-value>)',
          600: 'rgb(var(--c-accent-600) / <alpha-value>)',
          700: 'rgb(var(--c-accent-700) / <alpha-value>)'
        },
        hires: {
          300: 'rgb(var(--c-warm-300) / <alpha-value>)',
          400: 'rgb(var(--c-warm-400) / <alpha-value>)',
          500: 'rgb(var(--c-warm-500) / <alpha-value>)'
        }
      },
      fontFamily: {
        sans: [
          '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Inter',
          'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'
        ],
        mono: [
          'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'
        ]
      },
      boxShadow: {
        glow: '0 0 24px -4px rgb(var(--c-accent-400) / 0.5)',
        lift: 'var(--shadow-lift)',
        soft: 'var(--shadow-soft)'
      },
      animation: {
        'spin-slow': 'spin 3s linear infinite',
        bar: 'bar 1.1s ease-in-out infinite',
        rise: 'rise 0.4s ease-out both'
      },
      keyframes: {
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
