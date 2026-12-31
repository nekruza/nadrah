import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const schema = readFileSync(new URL('schema.sql', import.meta.url), 'utf8').replace(/^--.*$/gm, '');
// Neon takes one command at a time here.
for (const command of schema.split(';').map((text) => text.trim()).filter(Boolean)) await sql.query(command);
console.log('The tables are ready.');
