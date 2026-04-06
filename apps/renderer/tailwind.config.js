/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['PingFang SC', 'SF Pro Display', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          from: '#ff7b5a',
          to: '#ff4d4c',
        },
      },
    },
  },
  plugins: [],
}
