// Keep SPA output: static hydration of saved light/dark preferences needs separate validation.
import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(new URL('.', import.meta.url).pathname, '..');

describe('expo web output mode', () => {
  test('web.output stays "single" (static hydration is not designed yet)', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')) as {
      expo?: { web?: { output?: string } };
    };
    expect(appJson.expo?.web?.output).toBe('single');
  });

});
