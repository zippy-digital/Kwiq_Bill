require('dotenv').config();
const Settings = require('./src/models/settingsModel');
const connectDB = require('./src/config/db');
const { sequelize } = require('./src/config/database');

(async () => {
    try {
        await connectDB();
        const settings = await Settings.find();
        console.log(`Found ${settings.length} settings records:`);
        settings.forEach((item, index) => {
            console.log(`\n[${index + 1}] User: ${item.userEmail || item.userId}`);
            console.log(`    Store Name: ${item.store?.name || 'N/A'}`);
            console.log(`    Legal Name: ${item.store?.legalName || 'N/A'}`);
            console.log(`    Onboarding Complete: ${item.onboardingCompletedAt || 'No'}`);
            console.log(`    Last Updated: ${item.updatedAt}`);
        });
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
