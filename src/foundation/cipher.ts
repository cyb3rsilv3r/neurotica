// ─────────────────────────────────────────────────────────────
// DECISION PENDING: extra client-side encryption for sensitive records
// (medication, cycle, journal, mood, sleep, money).
// Supabase already encrypts data at rest and in transit. Client-side
// encryption would also hide it from the server, at the cost of search
// and password recovery. Until decided, records are stored as-is but
// every sensitive record is flagged (`sensitive: true`) and passes
// through this hook, so turning encryption on later is a one-file change.
// ─────────────────────────────────────────────────────────────
export interface Cipher {
  readonly name: string;
  encrypt(plain: unknown): Promise<unknown>;
  decrypt(stored: unknown): Promise<unknown>;
}

export const plainCipher: Cipher = {
  name: 'none (pending decision)',
  encrypt: async (x) => x,
  decrypt: async (x) => x,
};
