'use strict';

const session = require('express-session');
const MongoStore = require('connect-mongo').default;

const isProduction = process.env.NODE_ENV === 'production';

const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({
    mongoUrl: process.env.MONGODB_URI,
    ttl: 24 * 60 * 60,       // 24 hours
    autoRemove: 'native',
    touchAfter: 24 * 3600,
  }),
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  },
  name: isProduction ? '__Host-vero.sid' : 'vero.sid',
});

module.exports = sessionMiddleware;
