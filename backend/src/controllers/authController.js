const asyncHandler = require('express-async-handler');
const Joi = require('joi');
const User = require('../models/userModel');
const generateToken = require('../utils/generateToken');

const loginSchema = Joi.object({
    email: Joi.string().trim().email().max(254).required(),
    password: Joi.string().min(1).max(72).required()
});

const loginUser = asyncHandler(async (req, res) => {
    const { error, value } = loginSchema.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400);
        throw new Error('Enter a valid email address and password');
    }
    if (Buffer.byteLength(value.password, 'utf8') > 72) {
        res.status(400);
        throw new Error('Password is too long');
    }

    const email = value.email.toLowerCase();
    const user = await User.findOne({ email });
    if (!user || !user.password || !(await user.matchPassword(value.password))) {
        res.status(401);
        throw new Error('Invalid email or password');
    }

    res.json({
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role
        },
        token: generateToken(user._id)
    });
});

const logoutUser = asyncHandler(async (req, res) => {
    res.json({ message: 'Logged out successfully' });
});

const getUserProfile = asyncHandler(async (req, res) => {
    if (!req.user) {
        res.status(404);
        throw new Error('User not found');
    }

    res.json({
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role
    });
});

module.exports = {
    loginUser,
    logoutUser,
    getUserProfile
};
