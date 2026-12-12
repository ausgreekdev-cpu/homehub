import { describe, it, expect } from 'vitest';
import {
  isInternalAuthorized,
  presentedInternalSecret,
  timingSafeEqual,
} from '../supabase/functions/_shared/internalAuth';

const CRON = 'test-cron-secret';
const SERVICE = 'test-service-role-key';

function req(headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/functions/v1/send-reminder', { method: 'POST', headers });
}

describe('timingSafeEqual', () => {
  it('accepts identical secrets', () => {
    expect(timingSafeEqual(CRON, CRON)).toBe(true);
  });

  it('rejects different secrets of the same length', () => {
    expect(timingSafeEqual(CRON, 'test-cron-secreX')).toBe(false);
  });

  it('rejects different lengths and empties', () => {
    expect(timingSafeEqual(CRON, CRON + 'x')).toBe(false);
    expect(timingSafeEqual('', '')).toBe(false);
    expect(timingSafeEqual(CRON, '')).toBe(false);
  });
});

describe('isInternalAuthorized', () => {
  it('accepts the CRON_SECRET as a bearer token', () => {
    expect(isInternalAuthorized(req({ authorization: `Bearer ${CRON}` }), { cronSecret: CRON })).toBe(true);
  });

  it('accepts the service-role key as a bearer token', () => {
    expect(
      isInternalAuthorized(req({ authorization: `Bearer ${SERVICE}` }), {
        cronSecret: CRON,
        serviceRoleKey: SERVICE,
      }),
    ).toBe(true);
  });

  it('accepts the x-cron-secret header', () => {
    expect(isInternalAuthorized(req({ 'x-cron-secret': CRON }), { cronSecret: CRON })).toBe(true);
  });

  it('rejects a missing secret', () => {
    expect(isInternalAuthorized(req(), { cronSecret: CRON, serviceRoleKey: SERVICE })).toBe(false);
  });

  it('rejects a wrong secret', () => {
    expect(
      isInternalAuthorized(req({ authorization: 'Bearer wrong' }), {
        cronSecret: CRON,
        serviceRoleKey: SERVICE,
      }),
    ).toBe(false);
  });

  it('rejects anon/user-style bearer tokens that are none of the secrets', () => {
    const anonJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.x';
    expect(
      isInternalAuthorized(req({ authorization: `Bearer ${anonJwt}` }), {
        cronSecret: CRON,
        serviceRoleKey: SERVICE,
      }),
    ).toBe(false);
  });

  it('fails closed when no secret is configured server-side', () => {
    expect(isInternalAuthorized(req({ authorization: `Bearer ${CRON}` }), {})).toBe(false);
    expect(isInternalAuthorized(req({ authorization: `Bearer ${CRON}` }), { cronSecret: '' })).toBe(false);
  });
});

describe('presentedInternalSecret', () => {
  it('prefers Authorization bearer over x-cron-secret', () => {
    expect(presentedInternalSecret(req({ authorization: 'Bearer abc', 'x-cron-secret': 'xyz' }))).toBe('abc');
  });

  it('returns null when neither header is present', () => {
    expect(presentedInternalSecret(req())).toBeNull();
  });
});
