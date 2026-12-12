const semantic = [
  'surface', 'surface-raised', 'surface-sunken', 'surface-inverse', 'fg', 'fg-muted',
  'fg-subtle', 'fg-inverse', 'line', 'line-strong', 'accent', 'on-accent', 'focus', 'danger', 'danger-soft',
]

export default {
  content: ['./index.html', './src/**/*.{tsx,ts}'],
  theme: {
    extend: {
      colors: {
        ...Object.fromEntries(semantic.map(name => [name, `rgb(var(--${name}) / <alpha-value>)`])),
        ink: { 50: '#f7f7f2', 100: '#efefe7', 200: '#dddbd3', 300: '#c0bfb3', 400: '#a09f96', 500: '#6b6b62', 600: '#5a5a52', 700: '#383833', 800: '#181816', 900: '#111111', 950: '#0a0a09' },
        lime: { 300: '#dfff4f' },
      },
      fontFamily: { display: ['Barlow Condensed', 'sans-serif'], sans: ['DM Sans', 'sans-serif'] },
      fontSize: {
        'display-2xl': ['7rem', '.84'], 'display-xl': ['5.5rem', '.9'], 'display-lg': ['4rem', '.92'],
        'display-md': ['3rem', '.95'], 'display-sm': ['2rem', '1'], 'display-xs': ['1.5rem', '1.05'],
        'body-lg': ['1.125rem', '1.6'], body: ['1rem', '1.5'], 'body-sm': ['.875rem', '1.5'],
        label: ['.8125rem', '1.2'], caption: ['.75rem', '1.3'],
      },
      borderRadius: { card: '1.25rem', stub: '1.5rem' },
      boxShadow: { glow: '0 0 24px rgb(223 255 79 / .35)', hairline: 'inset 0 0 0 1px rgb(var(--line))' },
      animation: {
        'fade-up': 'fade-up .25s ease-out both', 'pop-in': 'pop-in .2s ease-out both',
        'toast-in': 'toast-in .2s ease-out both', 'pulse-dot': 'pulse-dot 1.5s ease-in-out infinite',
        progress: 'progress 7s linear both', spin: 'spin 1s linear infinite',
      },
    },
  },
}
