import crypto from 'node:crypto';

export function createId(prefix: string): string {
  const rand = crypto.randomBytes(6).toString('hex');
  return `${prefix}-${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function toSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
