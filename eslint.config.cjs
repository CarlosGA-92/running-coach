const js = require('@eslint/js');

module.exports = [
  {
    files: ['scripts/**/*.cjs', 'tests/**/*.cjs', 'playwright.config.cjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'readonly',
        process: 'readonly',
        __dirname: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
        globalThis: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        navigator: 'readonly',
        fetch: 'readonly',
        caches: 'readonly',
        Buffer: 'readonly',
        Response: 'readonly'
      }
    },
    rules: js.configs.recommended.rules
  }
];
