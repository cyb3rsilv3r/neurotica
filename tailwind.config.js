/** @type {import('tailwindcss').Config} */
const v = (n) => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'), surface: v('surface'), surface2: v('surface-2'), line: v('line'), ink: v('ink'), muted: v('muted'),
        accent: v('accent'), accentInk: v('accent-ink'), good: v('good'), warn: v('warn'), bad: v('bad'),
      },
      fontFamily: {
        sans: ['Nunito', 'ui-rounded', 'system-ui', 'sans-serif'],
        display: ['Fredoka', 'Nunito', 'ui-rounded', 'system-ui', 'sans-serif'],
      },
      borderRadius: { '4xl': '2rem' },
      boxShadow: { cozy: '0 2px 0 rgb(var(--line)), 0 8px 24px -12px rgb(var(--shadow) / .35)' },
      keyframes: { up: { '0%': { transform: 'translateY(16px)', opacity: 0 }, '100%': { transform: 'none', opacity: 1 } } },
      animation: { up: 'up .2s ease-out' },
    },
  },
  plugins: [],
};
