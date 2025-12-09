import express from 'express';
import { Message } from '../models/Message.js';

const router = express.Router();

// Get chat history between two users
router.get('/:userId/:contactId', async (req, res) => {
  try {
    const { userId, contactId } = req.params;
    
    // Find messages where (sender=me AND receiver=them) OR (sender=them AND receiver=me)
    const messages = await Message.find({
      $or: [
        { sender: userId, receiver: contactId },
        { sender: contactId, receiver: userId }
      ]
    }).sort({ timestamp: 1 });
    
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

export default router;
