/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#132028",
        mist: "#e7eff2",
        coral: "#f97316",
        tide: "#0f766e",
        paper: "#f8fafb"
      },
      fontFamily: {
        sans: ["'Manrope'", "'Segoe UI'", "sans-serif"],
        display: ["'Space Grotesk'", "'Segoe UI'", "sans-serif"]
      },
      boxShadow: {
        panel: "0 18px 50px -30px rgba(8, 47, 73, 0.45)"
      }
    }
  },
  plugins: []
};

