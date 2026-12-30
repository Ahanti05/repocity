import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** Passwords are never stored. Only a slow, salted hash is, so a stolen database does not reveal them. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt, 32, COST)).toString('hex')}`;
}

const NOBODY = `${'0'.repeat(32)}:${'0'.repeat(64)}`;
/** Does the same slow work when the account does not exist, so timing does not reveal who has one. */
export async function checkPassword(password, stored) {
  const [salt, hash] = (stored ?? NOBODY).split(':').map((h) => Buffer.from(h, 'hex'));
  const same = crypto.timingSafeEqual(await scrypt(password, salt, 32, COST), hash);
  return Boolean(stored) && same;
}
