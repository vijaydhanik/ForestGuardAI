/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#071b16',
          900: '#0b241d',
          800: '#12382b',
          700: '#1d513d',
          600: '#28704d',
          500: '#389568'
        },
        mist: '#f3f7f4'
      }
    },
  },
  plugins: [],
}