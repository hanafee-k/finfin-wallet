/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Noto Sans Thai', 'sans-serif'],
      },
      colors: {
        canvas: '#F7F6F3',
        ink: {
          DEFAULT: '#1A1A1A',
          secondary: '#4B5563',
          muted: '#9CA3AF',
        },
        line: '#E5E7EB',
        accent: {
          DEFAULT: '#CE6B42',
          hover: '#B85A33',
          soft: '#FBF1EC',
          border: '#EED8CC',
        },
      },
    },
  },
  plugins: [],
}
