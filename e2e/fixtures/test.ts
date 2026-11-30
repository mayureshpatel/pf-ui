import { expect, test as base } from '@playwright/test';
import { cleanupTracked } from '../helpers/cleanup';

export const test = base.extend<{ cleanup: void }>({
  cleanup: [
    async ({ context, request }, use) => {
      await use();
      await cleanupTracked(context, request);
    },
    { auto: true },
  ],
});

export { expect };
