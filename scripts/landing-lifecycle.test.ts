import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Execute the component's own closures with controlled network/DOM dependencies.
// This exercises late callbacks without loading React Native or making requests.
function source(path: string) {
  return ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}
const newsletter = source('components/newsletter-modal.tsx');
function find(root: ts.Node, predicate: (node: ts.Node) => boolean): ts.Node {
  if (predicate(root)) return root;
  const search = (node: ts.Node): ts.Node | undefined =>
    predicate(node) ? node : ts.forEachChild(node, search);
  const result = ts.forEachChild(root, search);
  if (!result) throw new Error('Component expression not found');
  return result;
}
function variable(root: ts.SourceFile, name: string) {
  return (
    find(
      root,
      (node) => ts.isVariableDeclaration(node) && node.name.getText(root) === name,
    ) as ts.VariableDeclaration
  ).initializer!;
}
function evaluate(node: ts.Node, root: ts.SourceFile, context: Record<string, unknown>): unknown {
  const js = ts.transpileModule(`const expression = ${node.getText(root)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(context), `${js}\nreturn expression;`)(
    ...Object.values(context),
  );
}
// The component's sameOrigin, run against a page at `href`.
function sameOriginAt(href: string): (url: string) => boolean {
  const declaration = find(
    newsletter,
    (node) => ts.isFunctionDeclaration(node) && node.name?.getText(newsletter) === 'sameOrigin',
  );
  const js = ts.transpileModule(declaration.getText(newsletter), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const location = new URL(href);
  return new Function('location', `${js}\nreturn sameOrigin;`)({ href: location.href, origin: location.origin });
}

describe('newsletter endpoint origin', () => {
  test('only a URL that resolves to the page origin counts as same-origin', () => {
    const sameOrigin = sameOriginAt('https://app.example/landing');
    expect(sameOrigin('/api/newsletter')).toBe(true);
    expect(sameOrigin('https://app.example/api/newsletter')).toBe(true);
    expect(sameOrigin('//mailer.example/subscribe')).toBe(false);
    expect(sameOrigin('https://mailer.example/subscribe')).toBe(false);
  });
});

function submissionFixture(
  fetch: typeof globalThis.fetch,
  overrides: { email?: string; turnstileToken?: string | null; error?: unknown } = {},
) {
  const state = {
    step: 'form',
    email: overrides.email ?? 'person@example.com',
    error: (overrides.error ?? null) as unknown,
  };
  const submission = { current: null as AbortController | null };
  const context = {
    submission,
    fetch,
    AbortController,
    email: state.email,
    turnstileToken: 'turnstileToken' in overrides ? overrides.turnstileToken : 'test-token',
    EMAIL_REGEX: /.+@.+\..+/,
    NEWSLETTER_API_URL: '/test-newsletter',
    CAPTCHA_LOAD_ERROR: LOAD_ERROR,
    sameOrigin: () => true,
    setStep: (step: string) => {
      state.step = step;
    },
    setEmail: (email: string) => {
      state.email = email;
    },
    setError: (error: unknown) => {
      state.error = typeof error === 'function' ? error(state.error) : error;
    },
    setTurnstileToken: () => {},
    onClose: () => {},
    useCallback: (callback: unknown) => callback,
  };
  return {
    state,
    submission,
    submit: evaluate(
      variable(newsletter, 'handleSubmit'),
      newsletter,
      context,
    ) as () => Promise<void>,
    close: evaluate(variable(newsletter, 'handleClose'), newsletter, context) as () => void,
  };
}

const LOAD_ERROR = 'load-error';

describe('captcha load error stays until the widget renders', () => {
  test('an invalid email or a missing token does not replace it', async () => {
    const never = (() => new Promise<Response>(() => {})) as typeof fetch;
    const bad = submissionFixture(never, { email: 'nope', error: LOAD_ERROR });
    await bad.submit();
    expect(bad.state.error).toBe(LOAD_ERROR);
    const noToken = submissionFixture(never, { turnstileToken: null, error: LOAD_ERROR });
    await noToken.submit();
    expect(noToken.state.error).toBe(LOAD_ERROR);
    const fresh = submissionFixture(never, { email: 'nope' });
    await fresh.submit();
    expect(fresh.state.error).toBe('Please enter a valid email address.');
  });

  test('a widget that renders on a later load clears it', () => {
    const effect = find(
      newsletter,
      (node) =>
        ts.isCallExpression(node) &&
        node.expression.getText(newsletter) === 'useEffect' &&
        node.getText(newsletter).includes('mountWidget'),
    ) as ts.CallExpression;
    class Element extends EventTarget {}
    let error: unknown = LOAD_ERROR;
    const context = {
      Platform: { OS: 'web' },
      visible: true,
      TURNSTILE_SITE_KEY: 'test-key',
      TURNSTILE_SCRIPT_URL: 'https://challenges.cloudflare.com/turnstile/v0/g/test/api.js',
      TURNSTILE_SCRIPT_SRC: 'https://challenges.cloudflare.com/turnstile/v0/g/test/api.js?render=explicit',
      TURNSTILE_INTEGRITY: 'sha256-test',
      CAPTCHA_LOAD_ERROR: LOAD_ERROR,
      step: 'form',
      captchaNode: new Element(),
      HTMLElement: Element,
      document: { querySelector: () => null },
      window: { turnstile: { render: () => 'widget-1', remove: () => {} } },
      isDark: false,
      turnstileWidgetId: { current: null },
      setTurnstileToken: () => {},
      setError: (next: unknown) => {
        error = typeof next === 'function' ? next(error) : next;
      },
    };
    const mount = evaluate(effect.arguments[0], newsletter, context) as () => () => void;
    const cleanup = mount();
    expect(error).toBeNull();
    cleanup();
  });
});

describe('newsletter submission ownership', () => {
  for (const ok of [true, false]) {
    test(`closing ignores a late ${ok ? 'success' : 'failure'} and preserves a newer request`, async () => {
      const pending: ((response: Response) => void)[] = [];
      const fixture = submissionFixture(
        (() => new Promise<Response>((resolve) => pending.push(resolve))) as typeof fetch,
      );
      const first = fixture.submit();
      const oldController = fixture.submission.current!;
      fixture.close();
      expect(oldController.signal.aborted).toBe(true);
      const second = fixture.submit();
      const newController = fixture.submission.current;
      pending[0](
        new Response(JSON.stringify({ error: 'old failure' }), { status: ok ? 200 : 500 }),
      );
      await first;
      expect(fixture.state.step).toBe('loading');
      expect(fixture.state.error).toBeNull();
      expect(fixture.submission.current).toBe(newController);
      pending[1](new Response('{}'));
      await second;
      expect(fixture.state.step).toBe('success');
    });
  }
  test('double submit starts one request and a current failure returns to the form', async () => {
    let calls = 0;
    let reject!: (error: Error) => void;
    const fixture = submissionFixture((() => {
      calls++;
      return new Promise<Response>((_, fail) => {
        reject = fail;
      });
    }) as typeof fetch);
    const pending = fixture.submit();
    await fixture.submit();
    expect(calls).toBe(1);
    reject(new Error('Try again'));
    await pending;
    expect(fixture.state.step).toBe('form');
    expect(fixture.state.error).toBe('Try again');
  });
});

for (const [name, event, closeFirst] of [
  ['fails after the modal closes', 'error', true],
  ['loads without its API after the modal closes', 'load', true],
  ['loads without its API while the modal is open', 'load', false],
] as const) test(`Turnstile can retry a script that ${name}`, () => {
  class Element extends EventTarget {
    removed = false;
    remove() {
      this.removed = true;
    }
  }
  let script: Element | undefined;
  const document = {
    querySelector: () => (script?.removed ? null : (script ?? null)),
    createElement: () => new Element(),
    head: {
      appendChild: (element: Element) => {
        script = element;
      },
    },
  };
  const effect = find(
    newsletter,
    (node) =>
      ts.isCallExpression(node) &&
      node.expression.getText(newsletter) === 'useEffect' &&
      node.getText(newsletter).includes('mountWidget'),
  ) as ts.CallExpression;
  const context = {
    Platform: { OS: 'web' },
    visible: true,
    TURNSTILE_SITE_KEY: 'test-key',
    TURNSTILE_SCRIPT_URL: 'https://challenges.cloudflare.com/turnstile/v0/g/test/api.js',
    TURNSTILE_SCRIPT_SRC: 'https://challenges.cloudflare.com/turnstile/v0/g/test/api.js?render=explicit',
    TURNSTILE_INTEGRITY: 'sha256-test',
    CAPTCHA_LOAD_ERROR: 'load error',
    step: 'form',
    captchaNode: new Element(),
    HTMLElement: Element,
    document,
    window: {},
    isDark: false,
    turnstileWidgetId: { current: null },
    setTurnstileToken: () => {},
    setError: () => {},
  };
  const mount = evaluate(effect.arguments[0], newsletter, context) as () => () => void;
  const cleanup = mount();
  const first = script!;
  if (closeFirst) cleanup();
  first.dispatchEvent(new Event(event));
  if (!closeFirst) cleanup();
  expect(first.removed).toBe(true);
  const cleanupRetry = mount();
  expect(script).not.toBe(first);
  expect(script?.removed).toBe(false);
  cleanupRetry();
});
