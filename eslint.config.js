export default [
  {
    files: ["**/*.js", "**/*.jsx"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      "no-unreachable": "error",
      "no-dupe-keys": "error",
      "no-constant-condition": "error",
      "no-duplicate-case": "error",
      "no-unsafe-finally": "error",
      "no-undef-init": "error",
      "no-self-assign": "error",
    },
  },
];
