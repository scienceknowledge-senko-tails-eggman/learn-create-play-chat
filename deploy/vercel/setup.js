import { openDatabase } from './database.js';
import { migrateDatabase } from './migrate.js';

let client;
try {
  client = openDatabase();
  if (!client) throw new Error('Missing database configuration.');
  await migrateDatabase(client);
} catch {
  console.error('Vercel database setup failed. Check the Turso URL, token, and existing migration state.');
  process.exitCode = 1;
} finally {
  client?.close();
}
