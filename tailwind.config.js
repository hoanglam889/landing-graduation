/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        navy: "#172A45",
        paper: "#FAF7F2",
        brass: "#C5A059",
      },
      fontFamily: {
        serif: ["Playfair Display", "serif"],
        sans: ["Be Vietnam Pro", "sans-serif"],
      },
    },
  },
  plugins: [],
};
