import globals from 'globals';
export default [
  { files: ['src/renderer/**/*.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser } } },
  { files: ['src/**/*.js', 'test/**/*.js'], ignores: ['src/renderer/**'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } } },
  { rules: { 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] } },
];
