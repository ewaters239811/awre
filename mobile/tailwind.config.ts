import shared from "../tailwind.config";

export default {
  ...shared,
  content: ["./index.html", "./src/**/*.{ts,tsx}", "../app/**/*.tsx", "../components/**/*.tsx", "../lib/**/*.{ts,tsx}"],
};
