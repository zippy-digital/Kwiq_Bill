require('dotenv').config();
const readline = require('readline');
const User = require('../src/models/userModel');
const connectDB = require('../src/config/db');
const { sequelize } = require('../src/config/database');

const ask = (rl, question) => new Promise(resolve => rl.question(question, resolve));

const askHidden = question => new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
        reject(new Error('Run this command in an interactive terminal so the password can be entered securely'));
        return;
    }

    let answer = '';
    const onKeypress = (character, key) => {
        if (key.ctrl && key.name === 'c') {
            cleanup();
            reject(new Error('Account creation cancelled'));
        } else if (key.name === 'return' || key.name === 'enter') {
            cleanup();
            process.stdout.write('\n');
            resolve(answer);
        } else if (key.name === 'backspace') {
            if (answer.length > 0) {
                answer = answer.slice(0, -1);
                process.stdout.write('\b \b');
            }
        } else if (!key.ctrl && !key.meta && character) {
            answer += character;
            process.stdout.write('*');
        }
    };

    const cleanup = () => {
        input.removeListener('keypress', onKeypress);
        input.setRawMode(false);
        input.pause();
    };

    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    input.on('keypress', onKeypress);
    process.stdout.write(question);
});

const createUser = async () => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const name = (await ask(rl, 'Name: ')).trim();
    const email = (await ask(rl, 'Email: ')).trim().toLowerCase();
    const role = (await ask(rl, 'Role (admin/employee): ')).trim().toLowerCase();
    rl.close();

    if (!name) throw new Error('Name is required');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address');
    if (!['admin', 'employee'].includes(role)) throw new Error('Role must be admin or employee');

    const password = await askHidden('Password (minimum 8 characters): ');
    const confirmation = await askHidden('Confirm password: ');
    if (password.length < 8) throw new Error('Password must be at least 8 characters');
    if (Buffer.byteLength(password, 'utf8') > 72) throw new Error('Password must be no more than 72 bytes');
    if (password !== confirmation) throw new Error('Passwords do not match');

    await connectDB();
    if (await User.exists({ email })) {
        throw new Error('An account with that email already exists');
    }

    await User.create({ name, email, password, role });
    console.log(`Created ${role} account for ${email}`);
};

createUser()
    .catch(error => {
        console.error(`Account creation failed: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => {
        await sequelize.close();
    });
