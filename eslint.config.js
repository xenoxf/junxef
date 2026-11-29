import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      ".agents/**",
      "test-results/**",
      "playwright-report/**",
      "coverage/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    // `no-only-tests/no-only` without adding a dependency: any `.only()` call
    // silences the rest of a Vitest/Jest/Playwright suite in CI.
    files: ["**/*.{test,spec}.{ts,tsx,js,mjs}", "**/test/**/*.{ts,tsx,js,mjs}", "**/e2e/**/*.{ts,tsx,js,mjs}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='only']",
          message: "No dejes pruebas .only: bloquea el resto de la suite.",
        },
        {
          selector: "CallExpression[callee.property.name='skip']",
          message: "No dejes pruebas .skip: silencia casos en CI.",
        },
      ],
    },
  },
);
