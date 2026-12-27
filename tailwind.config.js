import prioryPreset from './src/vendor/viewer-canvas/tailwind-preset.js';

/** @type {import('tailwindcss').Config} */
export default {
  presets: [prioryPreset],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
};
