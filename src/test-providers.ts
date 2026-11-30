import { EnvironmentProviders } from '@angular/core';
import { providePrimeNG } from 'primeng/config';
import { primeNgConfig } from './app/primeng.config';

const testProviders: EnvironmentProviders[] = [providePrimeNG(primeNgConfig)];

export default testProviders;
