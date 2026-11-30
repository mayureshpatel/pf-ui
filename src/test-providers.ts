import { EnvironmentProviders } from '@angular/core';
import { providePrimeNG } from 'primeng/config';
import { primeNgConfig } from './app/primeng.config';

/**
 * Providers for every unit test (angular.json `test.options.providersFile`).
 *
 * Spec files share one page (the Vitest runner's `isolate: false`), and PrimeNG's theme styles
 * stay in that page once any spec loads them. Loading the app's theme for every spec means each
 * one measures the real app's styles whatever order the files run in (PF-1004).
 */
const testProviders: EnvironmentProviders[] = [providePrimeNG(primeNgConfig)];

export default testProviders;
