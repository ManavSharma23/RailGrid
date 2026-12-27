/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#F7F5F0',
        surface: '#FFFFFF',
        aisle: '#EFECE6',
        hairline: '#E2DDD3',
        ink: {
          primary: '#18181B',
          secondary: '#57534E',
        },
        navy: '#1E3A5F',
        danger: '#B91C1C',
      },
    },
  },
  plugins: [],
};
