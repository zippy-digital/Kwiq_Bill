require('dotenv').config();
const Settings = require('./src/models/settingsModel');
const Customer = require('./src/models/customerModel');
const connectDB = require('./src/config/db');
const { sequelize } = require('./src/config/database');

(async () => {
    try {
        await connectDB();
        const [settings, customers] = await Promise.all([
            Settings.find().sort({ updatedAt: -1 }).limit(1),
            Customer.find().sort({ createdAt: -1 }).limit(1)
        ]);
        console.log('\n--- Latest Settings ---');
        console.log(settings[0] ? JSON.stringify(settings[0], null, 2) : 'No settings found.');
        console.log('\n--- Latest Customer ---');
        console.log(customers[0] ? JSON.stringify(customers[0], null, 2) : 'No customers found.');
    } catch (error) {
        console.error(`Database check failed: ${error.message}`);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
