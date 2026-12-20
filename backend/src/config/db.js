import mongoose from 'mongoose';

export function connectDatabase(uri) {
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}

export async function isDatabaseReady() {
  if (mongoose.connection.readyState !== 1) return false;

  try {
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
    return true;
  } catch {
    return false;
  }
}
