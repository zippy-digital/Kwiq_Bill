const axios = require('axios');

const testLogin = async () => {
    const { TEST_USER_EMAIL, TEST_USER_PASSWORD, API_BASE_URL } = process.env;
    if (!TEST_USER_EMAIL || !TEST_USER_PASSWORD) {
        throw new Error('Set TEST_USER_EMAIL and TEST_USER_PASSWORD before running this test');
    }

    const baseUrl = API_BASE_URL || 'http://localhost:5001';
    const res = await axios.post(`${baseUrl}/auth/login`, {
        email: TEST_USER_EMAIL,
        password: TEST_USER_PASSWORD
    });
    console.log('Login Success:', res.status, res.data.user);
};

testLogin().catch(error => {
    if (error.response) {
        console.error('Login Failed:', error.response.status, error.response.data);
    } else {
        console.error('Login Error:', error.message);
    }
    process.exitCode = 1;
});
