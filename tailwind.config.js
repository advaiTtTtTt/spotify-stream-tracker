/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        obsidian: {
          950: "#07090E",
          900: "#0B0F17",
          800: "#111724",
          700: "#192233",
        },
        spotify: {
          DEFAULT: "#1ED760",
          dim: "#169C46",
        },
      },
    },
  },
  plugins: [],
};
