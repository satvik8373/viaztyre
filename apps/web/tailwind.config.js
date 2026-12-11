/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        viaz: {
          orange: '#F47721',
          'orange-hover': '#DF6512',
          'orange-soft': '#FFF3EA',
          charcoal: '#202832',
          'charcoal-light': '#2C3744',
          canvas: '#F5F6F7',
          surface: '#FFFFFF',
          secondary: '#68717D',
          border: '#E6E8EB',
        },
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(32, 40, 50, 0.04)',
        drawer: '-4px 0 24px 0 rgba(32, 40, 50, 0.08)',
      },
    },
  },
  plugins: [],
};
