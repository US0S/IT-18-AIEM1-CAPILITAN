import { scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  if (/^\$2[aby]\$\d{2}\$/.test(encodedHash)) {
    return await bcrypt.compare(password, encodedHash);
  }
  const [algorithm, salt, encodedKey, extra] = encodedHash.split('$');
  if (
    algorithm !== 'scrypt' ||
    !salt ||
    !encodedKey ||
    extra !== undefined ||
    !/^[\da-f]{32}$/i.test(salt) ||
    !/^[\da-f]{128}$/i.test(encodedKey)
  ) {
    return false;
  }

  const expected = Buffer.from(encodedKey, 'hex');
  const actual = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  return timingSafeEqual(expected, actual);
}
