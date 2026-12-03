require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function migrate() {
    const client = new Client({
        connectionString: process.env.DATABASE_URL || 'postgres://localhost:5432/kwiq_bill',
        ssl: process.env.DATABASE_SSL === 'true'
            ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' }
            : undefined
    });

    await client.connect();
    try {
        await client.query('SELECT pg_advisory_lock(842915203)');
        const existing = await client.query(
            "SELECT to_regclass('public.schema_migrations') AS migrations_table"
        );
        if (!existing.rows[0].migrations_table) {
            const tables = await client.query(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'"
            );
            if (tables.rowCount) {
                throw new Error('Database is not empty. This bootstrap migration only supports a newly created empty database.');
            }
            await client.query('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
        }

        const directory = path.join(__dirname, '..', 'db', 'migrations');
        const files = fs.readdirSync(directory).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
        for (const name of files) {
            const applied = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
            if (applied.rowCount) continue;

            const sql = fs.readFileSync(path.join(directory, name), 'utf8');
            await client.query('BEGIN');
            try {
                await client.query(sql);
                await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
                await client.query('COMMIT');
                console.log(`Applied ${name}`);
            } catch (error) {
                await client.query('ROLLBACK');
                throw error;
            }
        }
        console.log('Database schema is up to date.');
    } finally {
        try { await client.query('SELECT pg_advisory_unlock(842915203)'); } catch (_) {}
        await client.end();
    }
}

migrate().catch(error => {
    console.error(`Database migration failed: ${error.message}`);
    process.exitCode = 1;
});
