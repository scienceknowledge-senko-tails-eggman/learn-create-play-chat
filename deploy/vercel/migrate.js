import { readdir, readFile } from 'node:fs/promises';

const source = new URL('../../worker/migrations/', import.meta.url);

export async function migrateDatabase(client) {
  await client.execute('CREATE TABLE IF NOT EXISTS vercel_schema_migrations (name TEXT PRIMARY KEY)');
  const { rows } = await client.execute('SELECT name FROM vercel_schema_migrations');
  const applied = new Set(rows.map(({ name }) => name));
  const migrations = (await readdir(source)).filter(name => /^\d+_[a-z_]+\.sql$/.test(name)).sort();
  for (const name of migrations) {
    if (applied.has(name)) continue;
    const sql = await readFile(new URL(name, source), 'utf8');
    await client.executeMultiple(`BEGIN IMMEDIATE;\n${sql}\nINSERT INTO vercel_schema_migrations VALUES ('${name}');\nCOMMIT;`);
    console.log(`Applied ${name}`);
  }
}
