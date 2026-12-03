import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const saltLength = 16;
const keyLength = 64;
const dummyHash = `${'0'.repeat(saltLength * 2)}:${'0'.repeat(keyLength * 2)}`;
const storedHashPattern = /^[a-f0-9]{32}:[a-f0-9]{128}$/;

function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(saltLength);
  const key = await deriveKey(password, salt);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | undefined,
) {
  const validHash = storedHash && storedHashPattern.test(storedHash);
  const [salt, key] = (validHash ? storedHash : dummyHash).split(':');
  const expected = Buffer.from(key, 'hex');
  const candidate = await deriveKey(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(candidate, expected) && validHash === true;
}
