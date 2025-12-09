import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';

// Import Routes
import userRoutes from './routes/userRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import { Message } from './models/Message.js';
import { User } from './models/User.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Configure CORS for both Express and Socket.io
const io = new Server(server, {
  cors: {
    origin: "http://localhost:3000", // Allow React Frontend
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Database Connection
mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/whatsapp-clone')
  .then(() => console.log('✅ MongoDB Connected'))
  .catch(err => console.error('❌ MongoDB Connection Error:', err));

// Use Routes
app.use('/api/users', userRoutes);
app.use('/api/messages', chatRoutes);

// --- Socket.io Real-Time Logic ---
// Map to track online users: socketId -> userId
const onlineUsers = new Map<string, string>();

io.on('connection', (socket) => {
  console.log(`🔌 User Connected: ${socket.id}`);

  // 1. User joins (sent from React useEffect)
  socket.on('join_app', async (userId) => {
    socket.join(userId); // Join a room with their own User ID
    onlineUsers.set(socket.id, userId);
    
    // Update DB status
    await User.findByIdAndUpdate(userId, { isOnline: true });
    
    // Broadcast online status to others
    io.emit('user_status_change', { userId, isOnline: true });
  });

  // 2. Handling Messages
  socket.on('send_message', async (data) => {
    // data = { sender, receiver, text }
    
    // Save to MongoDB
    const newMessage = new Message({
      sender: data.sender,
      receiver: data.receiver,
      text: data.text,
      status: 'sent'
    });
    await newMessage.save();

    // Emit to Receiver (if they are in their room)
    io.to(data.receiver).emit('receive_message', newMessage);

    // Emit back to Sender (so they see the checkmark update/confirmation)
    socket.emit('message_sent', newMessage);
  });

  // 3. User Disconnects
  socket.on('disconnect', async () => {
    const userId = onlineUsers.get(socket.id);
    if (userId) {
      await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: new Date() });
      io.emit('user_status_change', { userId, isOnline: false });
      onlineUsers.delete(socket.id);
    }
    console.log(`❌ User Disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});