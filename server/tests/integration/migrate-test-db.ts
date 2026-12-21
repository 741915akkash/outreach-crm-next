import { spawnSync } from 'node:child_process';
import { URL } from 'node:url';
import path from 'node:path';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  console.error('❌ TEST_DATABASE_URL is required.');
  process.exit(1);
}

let databaseName;

try {
  databaseName = new URL(testDatabaseUrl).pathname.replace('/', '');
} catch {
  console.error('❌ TEST_DATABASE_URL is not a valid URL.');
  process.exit(1);
}

if (databaseName !== 'outreach_crm_test') {
  console.error(`❌ Refusing to migrate database "${databaseName}". Expected "outreach_crm_test".`);
  process.exit(1);
}

console.log('🔄 Applying pending migrations to outreach_crm_test...');

const prismaCli = path.resolve('node_modules/prisma/build/index.js');

const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: testDatabaseUrl,
  },
});

if (result.status !== 0) {
  console.error('❌ Test database migration failed.');
  process.exit(result.status ?? 1);
}

console.log('✅ Test database is up to date.');
