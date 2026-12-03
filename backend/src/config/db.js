const { sequelize } = require('./database');

async function connectDB() {
    try {
        await sequelize.authenticate();
        const [rows] = await sequelize.query(
            "SELECT to_regclass('public.schema_migrations') AS migrations_table"
        );
        if (!rows[0].migrations_table) {
            throw new Error('Database schema is not initialized. Run `npm run db:migrate` against the empty PostgreSQL database first.');
        }
        console.log('PostgreSQL connected and schema is initialized.');
    } catch (error) {
        console.error(`PostgreSQL connection failed: ${error.message}`);
        throw error;
    }
}

module.exports = connectDB;
