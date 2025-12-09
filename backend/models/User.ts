import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  avatar: { type: String, default: '[https://api.dicebear.com/7.x/avataaars/svg?seed=default](https://api.dicebear.com/7.x/avataaars/svg?seed=default)' },
  about: { type: String, default: 'Hey there! I am using WhatsApp.' },
  isOnline: { type: Boolean, default: false },
  lastSeen: { type: Date, default: Date.now }
});

export const User = mongoose.model('User', UserSchema);
