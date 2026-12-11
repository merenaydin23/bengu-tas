/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        sky: {
          dark: 'rgb(var(--c-sky-dark) / <alpha-value>)',
          navy: 'rgb(var(--c-sky-navy) / <alpha-value>)',
          deep: 'rgb(var(--c-sky-deep) / <alpha-value>)',
          light: 'rgb(var(--c-sky-light) / <alpha-value>)',
          ice: 'rgb(var(--c-sky-ice) / <alpha-value>)'
        },
        crimson: {
          deep: 'rgb(var(--c-crimson-deep) / <alpha-value>)',
          DEFAULT: 'rgb(var(--c-crimson) / <alpha-value>)',
          light: 'rgb(var(--c-crimson-light) / <alpha-value>)'
        },
        gold: {
          dark: 'rgb(var(--c-gold-dark) / <alpha-value>)',
          DEFAULT: 'rgb(var(--c-gold) / <alpha-value>)',
          light: 'rgb(var(--c-gold-light) / <alpha-value>)',
          shimmer: 'rgb(var(--c-gold-shimmer) / <alpha-value>)'
        },
        stone: {
          dark: 'rgb(var(--c-stone-dark) / <alpha-value>)',
          medium: 'rgb(var(--c-stone-medium) / <alpha-value>)',
          light: 'rgb(var(--c-stone-light) / <alpha-value>)',
          sand: 'rgb(var(--c-stone-sand) / <alpha-value>)'
        }
      },
      fontFamily: {
        serif: ['Cinzel', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        gokturk: ['"Noto Sans Old Turkic"', 'monospace']
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        'pulse-subtle': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.6' }
        },
        'stone-reveal': {
          '0%': { opacity: '0', filter: 'blur(4px)', transform: 'scale(0.97)' },
          '100%': { opacity: '1', filter: 'blur(0)', transform: 'scale(1)' }
        }
      },
      animation: {
        'fade-in': 'fade-in 0.4s ease-out forwards',
        'pulse-subtle': 'pulse-subtle 2s infinite ease-in-out',
        'stone-reveal': 'stone-reveal 0.5s ease-out forwards'
      }
    },
  },
  plugins: [],
}
