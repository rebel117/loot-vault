/**
 * Centralized contract error handler for Soroban and Stellar network errors.
 *
 * Parses errors from contract calls and the Horizon API into structured,
 * human-readable objects that the UI layer can display without any further
 * processing.
 *
 * @example
 * ```ts
 * try {
 *   await client.deposit({ amount: 1000n });
 * } catch (err) {
 *   const parsed = parseContractError(err);
 *   showToast(parsed.message, parsed.recoverable ? 'info' : 'error');
 * }
 * ```
 */

/** Structured result returned by {@link parseContractError}. */
export interface ParsedContractError {
  /** A stable machine-readable error code (e.g. `"INSUFFICIENT_BALANCE"`). */
  code: string;
  /** Human-friendly description suitable for direct UI display. */
  message: string;
  /**
   * `true` when the caller may reasonably retry (e.g. transient network
   * blip).  `false` for permanent errors such as authorization failures.
   */
  recoverable: boolean;
}

// ---------------------------------------------------------------------------
// Soroban / contract error definitions
// ---------------------------------------------------------------------------

interface ErrorDef {
  code: string;
  message: string;
  recoverable: boolean;
}

/**
 * Known Soroban contract errors keyed by the strings that appear in thrown
 * errors.  Matching is case-insensitive substring-based, so ordering matters:
 * more specific patterns should come before generic ones.
 */
const SOROBAN_ERRORS: ErrorDef[] = [
  {
    code: 'INSUFFICIENT_BALANCE',
    message: 'You do not have enough funds to complete this transaction.',
    recoverable: false,
  },
  {
    code: 'UNAUTHORIZED',
    message: 'You are not authorized to perform this action.',
    recoverable: false,
  },
  {
    code: 'INVALID_INPUT',
    message: 'The input provided is invalid. Please check your values and try again.',
    recoverable: true,
  },
  {
    code: 'NOT_FOUND',
    message: 'The requested resource was not found on the network.',
    recoverable: false,
  },
  {
    code: 'ALREADY_EXISTS',
    message: 'This resource already exists.',
    recoverable: false,
  },
  {
    code: 'EXPIRED',
    message: 'This transaction or offer has expired.',
    recoverable: true,
  },
  {
    code: 'OVERFLOW',
    message: 'The calculation resulted in a value that is too large.',
    recoverable: false,
  },
  {
    code: 'CONTRACT_EXECUTION_FAILED',
    message: 'The contract failed to execute. This may be a temporary issue.',
    recoverable: true,
  },
];

// ---------------------------------------------------------------------------
// Horizon / network error definitions
// ---------------------------------------------------------------------------

const NETWORK_ERRORS: ErrorDef[] = [
  {
    code: 'NETWORK_ERROR',
    message: 'Unable to reach the Stellar network. Please check your connection.',
    recoverable: true,
  },
  {
    code: 'TIMEOUT',
    message: 'The request timed out. Please try again.',
    recoverable: true,
  },
  {
    code: 'RATE_LIMITED',
    message: 'Too many requests. Please wait a moment and try again.',
    recoverable: true,
  },
  {
    code: 'SERVER_ERROR',
    message: 'The Stellar server encountered an error. Please try again later.',
    recoverable: true,
  },
  {
    code: 'ACCOUNT_NOT_FOUND',
    message: 'This account does not exist on the network yet. It may need to be funded.',
    recoverable: false,
  },
];

// ---------------------------------------------------------------------------
// Pattern → ErrorDef lookup
// ---------------------------------------------------------------------------

/** Combined lookup table — network errors first since they are more specific. */
const ALL_ERRORS: { pattern: RegExp; def: ErrorDef }[] = [
  // Network / Horizon
  ...NETWORK_ERRORS.map((e) => ({
    pattern: new RegExp(e.code.replace(/_/g, '[-_ ]'), 'i'),
    def: e,
  })),
  // Extra network patterns that don't map 1:1 to a code
  { pattern: /fetch\s*(?:failed|error)|network\s*error|ERR_NETWORK|ECONNREFUSED|ECONNRESET/i, def: NETWORK_ERRORS[0] },
  { pattern: /timeout|timed?\s*out|ETIMEDOUT/i, def: NETWORK_ERRORS[1] },
  { pattern: /429|rate\s*limit|too\s*many\s*requests/i, def: NETWORK_ERRORS[2] },
  { pattern: /500|502|503|504|internal\s*server\s*error|bad\s*gateway|service\s*unavailable/i, def: NETWORK_ERRORS[3] },
  { pattern: /account\s*not\s*found|not\s*funded/i, def: NETWORK_ERRORS[4] },

  // Soroban / contract
  ...SOROBAN_ERRORS.map((e) => ({
    pattern: new RegExp(e.code.replace(/_/g, '[-_ ]'), 'i'),
    def: e,
  })),
  // Extra contract patterns
  { pattern: /insufficient\s*(?:balance|funds|amount)/i, def: SOROBAN_ERRORS[0] },
  { pattern: /unauthorized|not\s*authorized|permission\s*denied|auth\s*required/i, def: SOROBAN_ERRORS[1] },
  { pattern: /invalid\s*(?:input|argument|parameter|value)/i, def: SOROBAN_ERRORS[2] },
  { pattern: /not\s*found|does\s*not\s*exist|missing/i, def: SOROBAN_ERRORS[3] },
  { pattern: /already\s*(?:exists|submitted|approved|claimed)/i, def: SOROBAN_ERRORS[4] },
  { pattern: /expired?|past\s*deadline|timelock/i, def: SOROBAN_ERRORS[5] },
  { pattern: /overflow|too\s*large|exceeds?\s*(?:maximum|limit)/i, def: SOROBAN_ERRORS[6] },
];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const UNKNOWN_ERROR: ErrorDef = {
  code: 'UNKNOWN_ERROR',
  message: 'An unexpected error occurred. Please try again.',
  recoverable: true,
};

/**
 * Parse any error thrown during a Soroban contract call or Horizon request
 * into a structured {@link ParsedContractError}.
 *
 * The function **never throws** — it always returns a valid result, falling
 * back to {@link UNKNOWN_ERROR} when the input is unrecognizable.
 *
 * @param error - The caught value (typically an `Error` or SDK error object).
 * @returns A structured error with code, message, and recoverability flag.
 *
 * @example Parsing a Soroban auth error
 * ```ts
 * const result = parseContractError(new Error('Unauthorized: sender is not the owner'));
 * // → { code: 'UNAUTHORIZED', message: '...', recoverable: false }
 * ```
 *
 * @example Parsing a network timeout
 * ```ts
 * const result = parseContractError(new Error('Request timed out'));
 * // → { code: 'TIMEOUT', message: '...', recoverable: true }
 * ```
 *
 * @example Graceful fallback
 * ```ts
 * const result = parseContractError('something weird');
 * // → { code: 'UNKNOWN_ERROR', message: '...', recoverable: true }
 * ```
 */
export function parseContractError(error: unknown): ParsedContractError {
  // Normalise the error into a single searchable string
  let haystack = '';

  if (error instanceof Error) {
    haystack = `${error.name} ${error.message}`;
  } else if (typeof error === 'string') {
    haystack = error;
  } else if (error && typeof error === 'object') {
    // Soroban SDK errors often nest the real message under `.response` or
    // `.result`.  Try a few common shapes before giving up.
    const obj = error as Record<string, unknown>;
    haystack = [
      obj.message,
      obj.statusText,
      obj.error,
      obj.code,
      typeof obj.response === 'object' && obj.response !== null
        ? (obj.response as Record<string, unknown>).message
        : undefined,
    ]
      .filter((v) => typeof v === 'string')
      .join(' ');
  }

  if (!haystack) {
    return { ...UNKNOWN_ERROR };
  }

  // Walk the pattern table and return the first match
  for (const { pattern, def } of ALL_ERRORS) {
    if (pattern.test(haystack)) {
      return { ...def };
    }
  }

  return { ...UNKNOWN_ERROR };
}
