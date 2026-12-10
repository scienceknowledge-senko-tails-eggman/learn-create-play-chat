import { createClient } from '@libsql/client/http';

function statement(client, sql, args = []) {
  const query = { sql, args };
  return {
    query,
    bind: (...values) => statement(client, sql, values),
    async first() {
      const result = await client.execute(query);
      return result.rows[0] ?? null;
    },
    async all() {
      return { results: (await client.execute(query)).rows };
    },
    async run() {
      return { meta: { changes: (await client.execute(query)).rowsAffected } };
    },
  };
}

export function openDatabase(environment = process.env) {
  const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: authToken } = environment;
  return url && authToken ? createClient({ url, authToken }) : undefined;
}

export function databaseBinding(client) {
  return {
    prepare: sql => statement(client, sql),
    async batch(statements) {
      const results = await client.batch(statements.map(({ query }) => query), 'write');
      return results.map(({ rows, rowsAffected }) => ({ results: rows, meta: { changes: rowsAffected } }));
    },
  };
}
