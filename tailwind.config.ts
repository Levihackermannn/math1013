import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#f4f7fb",
        foreground: "#0f172a",
        accent: "#1d4ed8",
        sidebar: "#0f172a"
      },
      boxShadow: {
        panel: "0 14px 40px rgba(15, 23, 42, 0.12)"
      }
    }
  },
  plugins: []
};

export default config;
