import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const project = fileURLToPath(new URL('../', import.meta.url));

export function openDatabase(directory = process.env.ANGELINA_DATA_DIR || join(project, '.local')) {
  mkdirSync(directory, { recursive:true, mode:0o700 });
  const sql = new DatabaseSync(join(resolve(directory),'visits.sqlite'));
  sql.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  sql.exec('CREATE TABLE IF NOT EXISTS applied_migrations(name TEXT PRIMARY KEY NOT NULL)');
  const migrations = join(project,'drizzle');
  for (const name of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
    if (sql.prepare('SELECT name FROM applied_migrations WHERE name=?').get(name)) continue;
    sql.exec('BEGIN IMMEDIATE');
    try {
      sql.exec(readFileSync(join(migrations,name),'utf8'));
      sql.prepare('INSERT INTO applied_migrations VALUES(?)').run(name);
      sql.exec('COMMIT');
    } catch (error) { sql.exec('ROLLBACK'); throw error; }
  }
  // The D1-compatible surface keeps the same ordered writes and query logic on both runtimes.
  function query(statement, values = []) {
    const prepared = sql.prepare(statement);
    return {
      bind: (...params) => query(statement,params),
      all: () => ({results:prepared.all(...values)}),
      first: () => prepared.get(...values),
      run: () => prepared.run(...values)
    };
  }
  return {
    prepare:query,
    batch(statements) {
      sql.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(item => item.all());
        sql.exec('COMMIT'); return results;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
    close: () => sql.close()
  };
}
