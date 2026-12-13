/**
 * Create (or reset the password of) the app's single admin account in Supabase Auth.
 * There is no sign-up page: this script is the only way an account is made.
 *
 *   node --experimental-strip-types scripts/create-admin.ts owner@example.com
 *   node --experimental-strip-types scripts/create-admin.ts owner@example.com --reset-password
 *   node --experimental-strip-types scripts/create-admin.ts owner@example.com --env-file=.env --allow-remote
 *
 * The password is asked for without echoing it (or read from ADMIN_PASSWORD, for scripted use);
 * it is never passed on the command line, so it doesn't end up in shell history.
 * Uses NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local (or the file named by
 * --env-file=<path>), and refuses a non-local database unless --allow-remote is given.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith('--'))?.trim().toLowerCase();
const reset = args.includes('--reset-password');
const allowRemote = args.includes('--allow-remote');
const envFile = args.find((a) => a.startsWith('--env-file='))?.slice('--env-file='.length) || '.env.local';

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: node --experimental-strip-types scripts/create-admin.ts <email> [--reset-password] [--env-file=<path>] [--allow-remote]');
  process.exit(1);
}

const root = path.resolve(import.meta.dirname, '..');
const env: Record<string, string> = Object.fromEntries(
  readFileSync(path.resolve(root, envFile), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const isLocal = /^http:\/\/(127\.0\.0\.1|localhost):/.test(url);
if (!url || !serviceKey) {
  console.error(`NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in ${envFile}.`);
  process.exit(1);
}
if (!isLocal && !allowRemote) {
  console.error(`Refusing to run: ${url} is not the local database. Add --allow-remote to use it on purpose.`);
  process.exit(1);
}

/** Ask for a line without echoing what is typed. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput;
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.includes(question)) write.call(rl, s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function readPassword(): Promise<string> {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const first = await askHidden('Password (min 12 characters): ');
  const again = await askHidden('Repeat password: ');
  if (first !== again) {
    console.error('The passwords do not match.');
    process.exit(1);
  }
  return first;
}

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: list, error: listError } = await db.auth.admin.listUsers({ perPage: 1000 });
if (listError) {
  console.error('Could not list users:', listError.message);
  process.exit(1);
}
const existing = list.users.find((u) => u.email?.toLowerCase() === email);
const others = list.users.filter((u) => u.email?.toLowerCase() !== email);

if (!existing && others.length > 0) {
  console.error(
    `An account already exists (${others.map((u) => u.email).join(', ')}). This app has one admin; ` +
      'reset that account\'s password with --reset-password, or remove it in Supabase Studio first.',
  );
  process.exit(1);
}
if (existing && !reset) {
  console.log(`${email} already exists. Use --reset-password to set a new password.`);
  process.exit(0);
}

const password = await readPassword();
if (password.length < 12) {
  console.error('Use a password of at least 12 characters.');
  process.exit(1);
}

if (existing) {
  const { error } = await db.auth.admin.updateUserById(existing.id, { password });
  if (error) {
    console.error('Could not reset the password:', error.message);
    process.exit(1);
  }
  console.log(`Password reset for ${email}.`);
} else {
  const { error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // no confirmation email: the account is made by the owner
    app_metadata: { role: 'admin' }, // room for roles later; only an admin exists today
  });
  if (error) {
    console.error('Could not create the account:', error.message);
    process.exit(1);
  }
  console.log(`Admin account created for ${email}. Sign in at /login.`);
}
