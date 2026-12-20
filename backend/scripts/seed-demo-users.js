import argon2 from 'argon2';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/db.js';

const uri = process.env.MONGODB_URI?.trim();
const isLocal = /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\/meditrack(?:\?[^#]*)?$/.test(uri ?? '');
if (process.env.NODE_ENV === 'production' || !isLocal) {
  console.error('Demo accounts can only be seeded into the local meditrack database.');
  process.exit(1);
}

const demoUsers = [
  { username: 'demo-asha', password: 'Asha-Demo-2026!', fullName: 'Asha Demo' },
  { username: 'demo-rohan', password: 'Rohan-Demo-2026!', fullName: 'Rohan Demo' },
];

try {
  await connectDatabase(uri);
  const users = mongoose.connection.db.collection('users');
  await users.createIndex({ username: 1 }, { unique: true, sparse: true });

  for (const { username, password, fullName } of demoUsers) {
    const passwordHash = await argon2.hash(password);
    await users.updateOne({ username }, {
      $setOnInsert: { username, passwordHash, fullName, createdAt: new Date() },
    }, { upsert: true });
  }
  console.log('Demo accounts available: demo-asha and demo-rohan.');
} finally {
  await mongoose.disconnect();
}
