import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  {
    // MSW demo fixtures (NEXT_PUBLIC_API_MOCKING=enabled) read free-form JSON request bodies.
    files: ["mocks/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Monorepo/backend and generated artifacts not part of Next.js lint scope:
    "backend/**",
    "admin/.impeccable/**",
    ".claude/**",
    ".github/skills/**",
    ".github/hooks/**",
    "coverage/**",
    "dist/**",
    "the-factory-agent-pwa/**",
    ".netlify/**",
  ]),
]);

export default eslintConfig;
