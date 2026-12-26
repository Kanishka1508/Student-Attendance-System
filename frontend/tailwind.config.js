/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#15213b",
        brand: "#4f46e5",
        canvas: "#f6f8fc",
      },
      boxShadow: {
        card: "0 12px 35px rgba(27, 39, 75, .06)",
      },
    },
  },
  plugins: [],
};
