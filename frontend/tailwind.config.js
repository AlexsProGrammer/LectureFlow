/** A colour with light and dark values, both defined in `src/index.css`. */
const named = (name) => `rgb(var(--c-${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        canvas: named('canvas'),
        surface: named('surface'),
        subtle: named('subtle'),
        line: named('line'),
        /** Borders of inputs: at least 3:1 against the surface. */
        control: named('control'),
        fg: { DEFAULT: named('fg'), soft: named('fg-soft') },
        muted: named('muted'),
        primary: {
          DEFAULT: named('primary'),
          hover: named('primary-hover'),
          text: named('primary-text'),
          soft: named('primary-soft'),
        },
        danger: { DEFAULT: named('danger'), soft: named('danger-soft'), solid: named('danger-solid') },
        success: { DEFAULT: named('success'), soft: named('success-soft') },
        warning: { DEFAULT: named('warning'), soft: named('warning-soft') },
      },
    },
  },
  plugins: [],
}
