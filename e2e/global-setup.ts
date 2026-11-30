import {chromium, FullConfig} from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const AUTH_FILE = path.resolve(__dirname, '.auth/user.json');

export default async function globalSetup(_config: FullConfig): Promise<void> {
  const apiUrl = process.env['E2E_API_URL'] ?? 'http://localhost:8080/api/v1';
  const username = process.env['E2E_USERNAME'];
  const password = process.env['E2E_PASSWORD'];

  if (!username || !password) {
    throw new Error(
      'E2E_USERNAME and E2E_PASSWORD must be set before running the E2E suite. ' +
        'See pf-ui/e2e/README.md for how to provision the test user they identify.'
    );
  }

  const browser = await chromium.launch();
  const context = await browser.newContext();

  const response = await context.request.post(`${apiUrl}/auth/authenticate`, {
    data: {username, password, rememberMe: true}
  });

  if (!response.ok()) {
    const status = response.status();
    const body = await response.text();
    await browser.close();
    throw new Error(
      `E2E login failed for user '${username}' against ${apiUrl}: ${status} ${body}. ` +
        'Confirm the backend is running and the test user exists with this password.'
    );
  }

  fs.mkdirSync(path.dirname(AUTH_FILE), {recursive: true});
  await context.storageState({path: AUTH_FILE});

  await browser.close();
}
