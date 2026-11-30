import { PrimeNGConfigType } from 'primeng/config';
import { FinancePreset } from './custom-presets';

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
