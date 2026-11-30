import { PrimeNGConfigType } from 'primeng/config';
import { FinancePreset } from './custom-presets';

/** The app's PrimeNG theme. Unit tests load the same config through src/test-providers.ts. */
export const primeNgConfig: PrimeNGConfigType = {
  theme: {
    preset: FinancePreset,
    options: {
      darkModeSelector: '.my-app-dark',
      cssLayer: {
        name: 'primeng',
        order: 'theme, base, primeng',
      },
    },
  },
  ripple: true,
};
