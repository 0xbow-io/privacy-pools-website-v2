import { afterEach, expect, test } from 'bun:test';
import { FetchHTTPClient } from '@/services/egress-http-client';
import { isPayRelayIndeterminate } from '@/services/pay-relay-guard';
import { isRawRelayerHttpAnswer, isRelayerRateLimited, isRelayerUnreachable, nameRelayerTransportFailure, relayerUnreachableMessage } from '@/services/transfer-outcome';

// Google's front end answers many Tor exits with this page in place of the relayer behind it. Withdraw and Pay showed it on screen (2026-12-31).
const GOOGLE_403 = '<!DOCTYPE html>\n<html lang=en>\n  <meta charset=utf-8>\n  <title>Error 403 (Forbidden)!!1</title>\n  <style>\n    *{margin:0;padding:0}</style>';
const RELAYER = 'https://relayer.example';
const URL_OF_QUOTE = `${RELAYER}/v1/quote/evm/1/transfer`;

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

async function failure(body: string, init: ResponseInit, method: 'get' | 'post' | 'getBinary' = 'post'): Promise<Error> {
  globalThis.fetch = (async () => new Response(body, init)) as unknown as typeof fetch;
  const client = new FetchHTTPClient('relayer', RELAYER);
  const run = method === 'post' ? client.post(URL_OF_QUOTE, {}) : client[method](`${RELAYER}/v1/details`);
  return run.then(() => { throw new Error('the call resolved'); }, (error: Error) => error);
}

test('an HTML error page never enters the error text, on any method', async () => {
  for (const method of ['get', 'post', 'getBinary'] as const) {
    for (const headers of [{ 'content-type': 'text/html; charset=UTF-8' }, { 'content-type': 'application/octet-stream' }]) {
      const { message } = await failure(GOOGLE_403, { status: 403, headers }, method);
      expect(message).toMatch(/^HTTP 403: /);
      expect(message).not.toMatch(/[<>\n]/);
      // A submission still reads as a raw answer, so its own copy engages.
      expect(isRawRelayerHttpAnswer(message)).toBe(true);
    }
  }
});

test("the relayer's own answer keeps its text", async () => {
  const body = '{"message":"Validation failed <amount>","statusCode":400}';
  expect((await failure(body, { status: 400, headers: { 'content-type': 'application/json' } })).message).toBe(`HTTP 400: ${body}`);
  expect((await failure('', { status: 503, statusText: 'Service Unavailable' })).message).toBe('HTTP 503: Service Unavailable');
  expect((await failure('', { status: 500 })).message).toBe('HTTP 500');
});

test('an error page in answer to a quote reads as a relayer that could not be reached', async () => {
  const page = await failure(GOOGLE_403, { status: 403, headers: { 'content-type': 'text/html' } });
  const named = nameRelayerTransportFailure(page).message;
  expect(isRelayerUnreachable(named)).toBe(true);
  for (const flow of ['withdrawal', 'transfer', 'payment'] as const) {
    const shown = relayerUnreachableMessage(flow, named);
    expect(shown.startsWith(`Could not reach the relayer to price this ${flow}, so nothing was sent and your balance is unchanged. Try again in a moment.`)).toBe(true);
    expect(shown).toContain('HTTP 403');
    expect(shown).not.toMatch(/[<>\n]/);
  }
  const busy = await failure(GOOGLE_403, { status: 429, headers: { 'content-type': 'text/html' } });
  expect(isRelayerRateLimited(nameRelayerTransportFailure(busy).message)).toBe(true);
});

test('an error page in answer to a submission stays unknown, because a gateway can time out after a broadcast', async () => {
  const { message } = await failure(GOOGLE_403, { status: 502, headers: { 'content-type': 'text/html' } });
  expect(isRelayerUnreachable(message)).toBe(false);
  expect(isPayRelayIndeterminate(message, true)).toBe(true);
});
