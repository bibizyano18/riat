import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function passwordHash(password: string) {
 const salt = randomBytes(16).toString('hex');
 return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
}

export function passwordMatches(password: string, hash: string) {
 const [salt, digest] = hash.split(':');
 if (!salt || !digest) return false;
 const actual = scryptSync(password, salt, 32);
 const expected = Buffer.from(digest, 'hex');
 return actual.length === expected.length && timingSafeEqual(actual, expected);
}
