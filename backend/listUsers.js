require('dotenv').config();
const User = require('./src/models/userModel');
const connectDB = require('./src/config/db');
const { sequelize } = require('./src/config/database');

(async () => {
    try {
        await connectDB();
        const users = await User.find();
        console.log(`Found ${users.length} users:`);
        users.forEach((user, index) => {
            console.log(`\n[${index + 1}] Email: ${user.email}`);
            console.log(`    Name: ${user.name}`);
            console.log(`    ID: ${user.id}`);
            console.log(`    Created: ${user.createdAt}`);
        });
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
