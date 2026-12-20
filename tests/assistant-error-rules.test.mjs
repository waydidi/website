import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import Anthropic from '@anthropic-ai/sdk';

// /c and /ask say why a Claude call failed (lib/assistant-error-rules.ts), using the SDK's real error classes.
const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, configFile: false, appType: 'custom', resolve: { alias: { '@': root } }, server: { middlewareMode: true } });
after(() => vite.close());
const { assistantFailure, safeFailureLogDetail } = await vite.ssrLoadModule('/lib/assistant-error-rules.ts');
const api = (status, type, message) => Anthropic.APIError.generate(status, { type: 'error', error: { type, message } }, message, new Headers());

test('each Anthropic failure gets a reason the team can act on', () => {
  const cases = [
    [api(401, 'authentication_error', 'invalid x-api-key'), 'auth'],
    [api(403, 'permission_error', 'not allowed'), 'permission'],
    [api(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'), 'credit'],
    [api(400, 'invalid_request_error', 'You have reached your specified API usage limits. You will regain access on 2026-11-01.'), 'usage_limit'],
    [api(400, 'invalid_request_error', 'Workspace spending limit exceeded for this organization.'), 'usage_limit'],
    [api(400, 'invalid_request_error', 'Monthly limit reached on your billing account.'), 'usage_limit'],
    [api(400, 'invalid_request_error', 'You hit your spend limit for this month.'), 'usage_limit'],
    [api(400, 'invalid_request_error', 'Billing limit exceeded.'), 'usage_limit'],
    [api(404, 'not_found_error', 'model: claude-x'), 'model'],
    [api(429, 'rate_limit_error', 'slow down'), 'rate_limited'],
    [api(529, 'overloaded_error', 'Overloaded'), 'busy'],
    [api(500, 'api_error', 'oops'), 'busy'],
    [api(400, 'invalid_request_error', 'tools.0: bad'), 'invalid_request'],
    [new Anthropic.APIConnectionTimeoutError(), 'timeout'],
    [new Anthropic.APIConnectionError({ message: 'fetch failed' }), 'connection'],
    [new Error('UNREADABLE'), 'unreadable'],
    [new Error('Telegram: request rejected'), 'telegram'],
    [new Error('D1_ERROR: something'), 'unknown'],
    [null, 'unknown'],
  ];
  for (const [error, code] of cases) assert.equal(assistantFailure(error).code, code, String(error?.message ?? error));
});

test('the reason never repeats the key, the post or a raw provider message', () => {
  const r = assistantFailure(api(401, 'authentication_error', 'invalid x-api-key sk-ant-SECRET'));
  assert.equal(r.reason.includes('sk-ant'), false);
  assert.match(r.reason, /ANTHROPIC_API_KEY/);
  assert.match(assistantFailure(api(400, 'invalid_request_error', 'Your credit balance is too low')).reason, /out of credit/);
  const lim = assistantFailure(api(400, 'invalid_request_error', 'You have reached your specified API usage limits (org_secret_999).'));
  assert.equal(lim.code, 'usage_limit');
  assert.equal(lim.reason.includes('org_secret_999'), false);
  assert.match(lim.reason, /usage or spending limit/i);
  assert.match(lim.reason, /Billing\/Limits/i);
});

test('safeFailureLogDetail emits compact non-PII metadata, redacts secrets, and truncates <= 160 chars', () => {
  const usageLog = safeFailureLogDetail(api(400, 'invalid_request_error', 'You have reached your specified API usage limits.'));
  assert.match(usageLog, /status=400/);
  assert.match(usageLog, /type=invalid_request_error/);
  assert.match(usageLog, /msg=You have reached your specified API usage limits\./);

  const secretLog = safeFailureLogDetail(api(401, 'authentication_error', 'invalid key sk-ant-api03-SuperSecretKey123456 and Bearer tok_secret_9876543210 plus 9f8e7d6c5b4a3210fedcba9876543210'));
  assert.equal(secretLog.includes('SuperSecretKey'), false);
  assert.equal(secretLog.includes('tok_secret_9876543210'), false);
  assert.equal(secretLog.includes('9f8e7d6c5b4a3210fedcba9876543210'), false);
  assert.equal((secretLog.match(/\[REDACTED\]/g) || []).length, 3);

  const longMsg = 'x'.repeat(250);
  const longLog = safeFailureLogDetail(api(400, 'invalid_request_error', longMsg));
  const msgPart = longLog.slice(longLog.indexOf('msg=') + 4);
  assert.ok(msgPart.length <= 160, `expected <= 160 chars, got ${msgPart.length}`);
  assert.ok(msgPart.endsWith('…'));

  assert.equal(safeFailureLogDetail(null), 'unknown');
});
