import { describe, it, expect } from 'vitest';
import { parseContractError, type ParsedContractError } from '../errors';

describe('parseContractError', () => {

  describe('Soroban contract errors', () => {
    it('detects insufficient balance', () => {
      const result = parseContractError(new Error('InsufficientBalance: user has 50 XLM, needs 100'));
      expect(result.code).toBe('INSUFFICIENT_BALANCE');
      expect(result.recoverable).toBe(false);
      expect(result.message).toContain('enough funds');
    });

    it('detects insufficient funds (alternate wording)', () => {
      const result = parseContractError(new Error('insufficient funds for transfer'));
      expect(result.code).toBe('INSUFFICIENT_BALANCE');
    });

    it('detects unauthorized', () => {
      const result = parseContractError(new Error('Unauthorized: sender is not the contract owner'));
      expect(result.code).toBe('UNAUTHORIZED');
      expect(result.recoverable).toBe(false);
    });

    it('detects auth required', () => {
      const result = parseContractError({ message: 'Auth required for this operation' });
      expect(result.code).toBe('UNAUTHORIZED');
    });

    it('detects invalid input', () => {
      const result = parseContractError(new Error('InvalidInput: amount must be positive'));
      expect(result.code).toBe('INVALID_INPUT');
      expect(result.recoverable).toBe(true);
    });

    it('detects invalid argument (alternate wording)', () => {
      const result = parseContractError('invalid argument provided');
      expect(result.code).toBe('INVALID_INPUT');
    });

    it('detects not found', () => {
      const result = parseContractError(new Error('EscrowNotFound: no escrow with that job_id'));
      expect(result.code).toBe('NOT_FOUND');
      expect(result.recoverable).toBe(false);
    });

    it('detects already exists', () => {
      const result = parseContractError(new Error('AlreadyExists: job_id already taken'));
      expect(result.code).toBe('ALREADY_EXISTS');
    });

    it('detects already approved (alternate wording)', () => {
      const result = parseContractError('milestone already approved');
      expect(result.code).toBe('ALREADY_EXISTS');
    });

    it('detects expired', () => {
      const result = parseContractError(new Error('Expired: the refund timelock has passed'));
      expect(result.code).toBe('EXPIRED');
      expect(result.recoverable).toBe(true);
    });

    it('detects overflow', () => {
      const result = parseContractError(new Error('Overflow: result exceeds i128 max'));
      expect(result.code).toBe('OVERFLOW');
      expect(result.recoverable).toBe(false);
    });
  });

  describe('Network errors', () => {
    it('detects generic network error', () => {
      const result = parseContractError(new Error('NetworkError: unable to reach RPC node'));
      expect(result.code).toBe('NETWORK_ERROR');
      expect(result.recoverable).toBe(true);
    });

    it('detects fetch failed', () => {
      const result = parseContractError(new Error('fetch failed'));
      expect(result.code).toBe('NETWORK_ERROR');
    });

    it('detects ERR_NETWORK', () => {
      const result = parseContractError({ code: 'ERR_NETWORK', message: 'connection refused' });
      expect(result.code).toBe('NETWORK_ERROR');
    });

    it('detects timeout', () => {
      const result = parseContractError(new Error('Request timed out after 30000ms'));
      expect(result.code).toBe('TIMEOUT');
      expect(result.recoverable).toBe(true);
    });

    it('detects rate limiting (429)', () => {
      const result = parseContractError(new Error('429 Too Many Requests'));
      expect(result.code).toBe('RATE_LIMITED');
      expect(result.recoverable).toBe(true);
    });

    it('detects 503 server error', () => {
      const result = parseContractError({ statusText: '503 Service Unavailable' });
      expect(result.code).toBe('SERVER_ERROR');
    });

    it('detects account not found', () => {
      const result = parseContractError(new Error('AccountNotFound: GXXX... has no trustlines'));
      expect(result.code).toBe('ACCOUNT_NOT_FOUND');
      expect(result.recoverable).toBe(false);
    });

    it('detects not funded (alternate wording)', () => {
      const result = parseContractError('account is not funded on testnet');
      expect(result.code).toBe('ACCOUNT_NOT_FOUND');
    });
  });

  describe('Edge cases', () => {
    it('falls back gracefully for unknown errors', () => {
      const result = parseContractError(new Error('something completely unexpected'));
      expect(result.code).toBe('UNKNOWN_ERROR');
      expect(result.recoverable).toBe(true);
      expect(result.message).toBeTruthy();
    });

    it('handles plain string errors', () => {
      const result = parseContractError('unauthorized access');
      expect(result.code).toBe('UNAUTHORIZED');
    });

    it('handles object with message property', () => {
      const result = parseContractError({ message: 'Timeout: operation took too long' });
      expect(result.code).toBe('TIMEOUT');
    });

    it('handles nested response object', () => {
      const result = parseContractError({
        response: { message: 'Unauthorized action' },
      });
      expect(result.code).toBe('UNAUTHORIZED');
    });

    it('handles null without throwing', () => {
      const result = parseContractError(null);
      expect(result.code).toBe('UNKNOWN_ERROR');
      expect(result.message).toBeTruthy();
    });

    it('handles undefined without throwing', () => {
      const result = parseContractError(undefined);
      expect(result.code).toBe('UNKNOWN_ERROR');
    });

    it('handles number input without throwing', () => {
      const result = parseContractError(42);
      expect(result.code).toBe('UNKNOWN_ERROR');
    });

    it('handles empty string', () => {
      const result = parseContractError('');
      expect(result.code).toBe('UNKNOWN_ERROR');
    });
  });

  describe('Return type completeness', () => {
    it('always returns all three fields', () => {
      const cases: unknown[] = [
        new Error('InsufficientBalance'),
        new Error('Timeout'),
        'random text',
        null,
        undefined,
        123,
        { foo: 'bar' },
      ];

      for (const input of cases) {
        const result = parseContractError(input) as ParsedContractError;
        expect(typeof result.code).toBe('string');
        expect(result.code.length).toBeGreaterThan(0);
        expect(typeof result.message).toBe('string');
        expect(result.message.length).toBeGreaterThan(0);
        expect(typeof result.recoverable).toBe('boolean');
      }
    });
  });
});
