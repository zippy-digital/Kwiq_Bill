require('dotenv').config();
const Settings = require('./src/models/settingsModel');
const connectDB = require('./src/config/db');
const { sequelize } = require('./src/config/database');

(async () => {
    try {
        await connectDB();
        const profiles = await Settings.find();
        console.log(`Found ${profiles.length} settings profiles.`);
        for (const profile of profiles) {
            console.log(`- ${profile.userEmail || profile.userId} | Store: ${profile.store?.name || 'N/A'} | Onboarding: ${profile.onboardingCompletedAt || 'No'}`);
        }
    } catch (error) {
        console.error(`Profile check failed: ${error.message}`);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
