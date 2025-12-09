import express from 'express';
import { User } from '../models/User.js';

const router = express.Router();

// Register or Login (Simple toggle)
router.post('/login', async (req, res) => {
  try {
    const { username, name } = req.body;
    let user = await User.findOne({ username });
    
    if (!user) {
      user = new User({ 
        username, 
        name, 
        avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${username}` 
      });
      await user.save();
    }
    
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Login failed' });
  }
});

// Get all users (for contact list) - excluding self
router.get('/:myId', async (req, res) => {
  try {
    const users = await User.find({ _id: { $ne: req.params.myId } });
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

export default router;
