import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

await neon(process.env.DATABASE_URL).query(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
console.log('The accounts table is ready.');
