import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import io, { Socket } from 'socket.io-client';
import { 
  Search, 
  MoreVertical, 
  MessageSquarePlus, 
  Phone, 
  Video, 
  Smile, 
  Mic, 
  Send, 
  Check, 
  CheckCheck, 
  ArrowLeft,
  Paperclip,
  Loader2,
  AlertCircle,
  RefreshCw,
  Wifi,
  WifiOff,
  Trash2 // Added Trash2 icon
} from 'lucide-react';

// --- Configuration ---
const BACKEND_URL = 'http://localhost:3001';

// --- Types ---
interface User {
  _id: string; 
  name: string;
  avatar: string;
  about?: string;
  isOnline?: boolean;
}

interface Message {
  _id: string;
  text: string;
  sender: string;
  receiver: string;
  timestamp: string;
  status: 'sent' | 'delivered' | 'read';
}

// --- Styles ---
const scrollbarStyles = `
  .custom-scrollbar::-webkit-scrollbar {
    width: 6px !important;
    height: 6px !important;
  }
  .custom-scrollbar::-webkit-scrollbar-track {
    background: transparent !important;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb {
    background-color: rgba(0, 0, 0, 0.2) !important;
  }
`;

const App = () => {
  // --- State ---
  const [myself, setMyself] = useState<User | null>(null);
  const [contacts, setContacts] = useState<User[]>([]);
  const [chats, setChats] = useState<Record<string, Message[]>>({});
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  // Added: Hidden Users State (persisted in localStorage)
  const [hiddenUsers, setHiddenUsers] = useState<Set<string>>(() => {
    const saved = localStorage.getItem('whatsapp_hidden_users');
    return saved ? new Set(JSON.parse(saved)) : new Set();
  });

  // Login State
  const [usernameInput, setUsernameInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // UI State
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isMobileView, setIsMobileView] = useState(false);
  const [isRefreshingContacts, setIsRefreshingContacts] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // --- Helper: Fetch Contacts ---
  const fetchContacts = async (userId: string) => {
    setIsRefreshingContacts(true);
    try {
      const contactsRes = await axios.get(`${BACKEND_URL}/api/users/${userId}`);
      // Filter out users that are in the hidden list
      const visibleContacts = contactsRes.data.filter((u: User) => !hiddenUsers.has(u._id));
      setContacts(visibleContacts);
    } catch (error) {
      console.error("Failed to fetch contacts:", error);
    } finally {
      setIsRefreshingContacts(false);
    }
  };

  // --- New Handler: Delete/Hide Contact ---
  const handleDeleteContact = (e: React.MouseEvent, userIdToDelete: string) => {
    e.stopPropagation(); // Prevent opening the chat when clicking delete
    
    if (window.confirm("Remove this user from your list?")) {
      // 1. Update Hidden State & LocalStorage
      const newHidden = new Set(hiddenUsers);
      newHidden.add(userIdToDelete);
      setHiddenUsers(newHidden);
      localStorage.setItem('whatsapp_hidden_users', JSON.stringify([...newHidden]));

      // 2. Remove from current UI list immediately
      setContacts(prev => prev.filter(u => u._id !== userIdToDelete));

      // 3. Deselect if currently open
      if (selectedUserId === userIdToDelete) {
        setSelectedUserId(null);
      }
    }
  };

  // --- 1. Login Handler ---
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;

    setIsLoading(true);
    setLoginError(null);

    try {
      // Login API Call
      const safeName = usernameInput.trim();
      const loginRes = await axios.post(`${BACKEND_URL}/api/users/login`, {
        username: safeName.toLowerCase(), 
        name: safeName
      });
      
      const user = loginRes.data;
      setMyself(user);

      // Initialize Socket with WebSocket transport to avoid CORS polling issues
      const newSocket = io(BACKEND_URL, {
        transports: ['websocket'], // Force WebSocket
        reconnectionAttempts: 5
      });
      
      // Emit join immediately
      newSocket.emit('join_app', user._id);
      setSocket(newSocket);

      // Fetch Contacts immediately
      await fetchContacts(user._id);

    } catch (error: any) {
      console.error("Login Error:", error);
      setLoginError(
        error.response?.data?.error || 
        error.message || 
        "Failed to connect to backend. Is it running on port 3001?"
      );
    } finally {
      setIsLoading(false);
    }
  };

  // --- 2. Socket Listeners ---
  useEffect(() => {
    if (!socket || !myself) return;

    // Connection Events
    socket.on('connect', () => {
      console.log("Socket Connected:", socket.id);
      setIsConnected(true);
      // Re-join room on reconnect
      socket.emit('join_app', myself._id);
    });

    socket.on('disconnect', () => {
      console.log("Socket Disconnected");
      setIsConnected(false);
    });

    socket.on('connect_error', (err) => {
      console.error("Socket Connection Error:", err);
      setIsConnected(false);
    });

    // A. Receive Messages
    const handleReceiveMessage = (newMessage: Message) => {
      console.log("📩 Received Message:", newMessage);
      // Identify who the chat belongs to (the other person)
      const otherId = newMessage.sender === myself._id ? newMessage.receiver : newMessage.sender;
      
      setChats(prev => ({
        ...prev,
        [otherId]: [...(prev[otherId] || []), newMessage]
      }));
    };

    // B. Handle User Status Changes
    const handleStatusChange = () => {
        console.log("User status changed, refreshing contacts...");
        fetchContacts(myself._id);
    };

    socket.on('receive_message', handleReceiveMessage);
    socket.on('user_status_change', handleStatusChange); 

    // Cleanup
    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('connect_error');
      socket.off('receive_message', handleReceiveMessage);
      socket.off('user_status_change', handleStatusChange);
    };
  }, [socket, myself]);

  // --- 3. Fetch History ---
  useEffect(() => {
    if (!selectedUserId || !myself) return;

    axios.get(`${BACKEND_URL}/api/messages/${myself._id}/${selectedUserId}`)
      .then(res => {
         setChats(prev => ({ ...prev, [selectedUserId]: res.data }));
      })
      .catch(err => console.error("Failed to load history", err));
  }, [selectedUserId, myself]);

  // --- Auto Scroll ---
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chats, selectedUserId]);

  // --- Responsive Check ---
  useEffect(() => {
    const handleResize = () => setIsMobileView(window.innerWidth < 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const selectedUser = contacts.find(u => u._id === selectedUserId);

  // --- Handle Send ---
  const handleSendMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || !selectedUserId || !myself) return;

    const text = inputText;
    setInputText('');

    // Optimistic UI Update
    const optimisticMsg: Message = {
      _id: Date.now().toString(),
      text: text,
      sender: myself._id,
      receiver: selectedUserId,
      timestamp: new Date().toISOString(),
      status: 'sent'
    };

    setChats(prev => ({
      ...prev,
      [selectedUserId]: [...(prev[selectedUserId] || []), optimisticMsg]
    }));

    // Socket Emit
    if (socket && isConnected) {
      socket.emit('send_message', {
        sender: myself._id,
        receiver: selectedUserId,
        text: text
      });
    } else {
      alert("Cannot send: Socket disconnected. Check backend.");
    }
  };

  // --- Derived State: Sorted Contacts ---
  const sortedContacts = [...contacts].sort((a, b) => {
    // Get last message for contact A
    const lastMsgA = chats[a._id]?.slice(-1)[0];
    // Get last message for contact B
    const lastMsgB = chats[b._id]?.slice(-1)[0];

    // Convert timestamps to time value (default to 0 if no message)
    const timeA = lastMsgA ? new Date(lastMsgA.timestamp).getTime() : 0;
    const timeB = lastMsgB ? new Date(lastMsgB.timestamp).getTime() : 0;

    // Sort descending (highest timestamp first)
    return timeB - timeA;
  });

  // --- Helper Functions ---
  const formatTime = (dateInput: string | Date) => {
    try {
      const date = new Date(dateInput);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch (e) { return ""; }
  };

  const renderMessageStatus = (status: string) => {
    if (status === 'sent') return <Check size={16} className="text-[#8696a0]" />;
    if (status === 'delivered') return <CheckCheck size={16} className="text-[#8696a0]" />;
    if (status === 'read') return <CheckCheck size={16} className="text-[#53bdeb]" />;
    return null;
  };

  // --- RENDER: LOGIN SCREEN ---
  if (!myself) {
    return (
      <div className="flex h-screen bg-[#f0f2f5] items-center justify-center font-sans">
        <div className="bg-white p-10 rounded-lg shadow-lg w-[400px] text-center border-t-[6px] border-[#00a884]">
           <div className="flex justify-center mb-6 opacity-80">
             <img src="https://static.whatsapp.net/rsrc.php/v3/y6/r/wa669ae.svg" alt="WhatsApp" width={80} />
           </div>
           <h2 className="text-[#41525d] text-2xl font-light mb-6">WhatsApp Web Clone</h2>
           
           <form onSubmit={handleLogin} className="flex flex-col gap-4">
             <input 
               type="text" 
               placeholder="Enter a username (e.g. alice)" 
               className="p-3 border border-gray-300 rounded-md focus:outline-none focus:border-[#00a884]"
               value={usernameInput}
               onChange={(e) => setUsernameInput(e.target.value)}
               autoFocus
             />
             <button 
               type="submit" 
               disabled={isLoading}
               className="bg-[#00a884] text-white p-3 rounded-md font-medium hover:bg-[#008f6f] transition flex justify-center items-center gap-2"
             >
               {isLoading ? <Loader2 className="animate-spin" size={20}/> : "Start Chatting"}
             </button>
           </form>

           {loginError && (
             <div className="mt-4 p-3 bg-red-50 text-red-600 text-sm rounded-md flex items-center gap-2 text-left">
               <AlertCircle size={16} className="shrink-0" />
               <span>{loginError}</span>
             </div>
           )}
           
           <p className="mt-6 text-xs text-gray-400">
             Open this app in two tabs with different names to chat.
           </p>
        </div>
      </div>
    );
  }

  // --- RENDER: MAIN APP ---
  return (
    <>
      <style>{scrollbarStyles}</style>
      <div className="flex h-screen bg-[#d1d7db] overflow-hidden font-sans text-[#111b21]">
        <div className="fixed top-0 w-full h-32 bg-[#00a884] -z-10 shadow-sm"></div>

        <div className="container mx-auto h-full p-0 md:py-5 max-w-[1600px] flex relative z-10 overflow-hidden md:shadow-lg bg-[#f0f2f5]">
          
          {/* Sidebar */}
          <div className={`
            flex-col bg-white border-r border-[#e9edef] 
            ${isMobileView ? 'w-full absolute inset-0 z-20' : 'w-[30%] min-w-[320px] max-w-[450px]'}
            ${isMobileView && selectedUserId ? 'hidden' : 'flex'}
          `}>
            
            {/* Sidebar Header */}
            <div className="h-[60px] bg-[#f0f2f5] px-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-gray-300 overflow-hidden cursor-pointer hover:opacity-90 transition">
                  <img src={myself.avatar} alt="Me" className="w-full h-full object-cover" />
                </div>
                <div className="flex flex-col">
                  <span className="font-medium text-sm text-[#41525d]">{myself.name}</span>
                  <div className="flex items-center gap-1">
                    {isConnected ? (
                      <span className="flex items-center gap-1 text-[10px] text-green-600 font-medium">
                        <Wifi size={10} /> Online
                      </span>
                    ) : (
                       <span className="flex items-center gap-1 text-[10px] text-red-500 font-medium">
                        <WifiOff size={10} /> Reconnecting...
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex gap-4 text-[#54656f] items-center">
                 {/* REFRESH BUTTON */}
                 <button 
                  onClick={() => fetchContacts(myself._id)} 
                  className={`p-1 hover:bg-gray-200 rounded-full transition ${isRefreshingContacts ? 'animate-spin' : ''}`}
                  title="Refresh Contacts"
                 >
                   <RefreshCw size={20} strokeWidth={2} />
                 </button>
                <button className="p-1 hover:bg-gray-200 rounded-full transition"><MessageSquarePlus size={20} strokeWidth={2} /></button>
                <button className="p-1 hover:bg-gray-200 rounded-full transition"><MoreVertical size={20} strokeWidth={2} /></button>
              </div>
            </div>

            {/* Search */}
            <div className="px-3 py-2 bg-white border-b border-[#e9edef]">
              <div className="flex items-center bg-[#f0f2f5] rounded-lg px-3 py-1.5 focus-within:bg-white focus-within:shadow-sm transition-all duration-200">
                <button className="p-1"><Search size={18} className="text-[#54656f]" /></button>
                <input type="text" placeholder="Search or start new chat" className="bg-transparent border-none outline-none w-full text-sm placeholder:text-[#667781] px-4 h-8"/>
              </div>
            </div>

            {/* Contact List */}
            <div className="flex-1 overflow-y-auto bg-white custom-scrollbar">
              {sortedContacts.length === 0 ? (
                <div className="p-8 text-center text-gray-500 text-sm">
                  <p>No contacts found.</p>
                  <p className="mt-2 text-xs">Open a new tab and login as a different user to see them here!</p>
                  <button 
                    onClick={() => fetchContacts(myself._id)}
                    className="mt-4 px-4 py-2 bg-[#00a884] text-white rounded hover:bg-[#008f6f] transition"
                  >
                    Refresh List
                  </button>
                </div>
              ) : (
                sortedContacts.map((user) => {
                  const userMessages = chats[user._id] || [];
                  const lastMsg = userMessages.length > 0 ? userMessages[userMessages.length - 1] : null;
                  
                  return (
                    <div 
                      key={user._id}
                      onClick={() => setSelectedUserId(user._id)}
                      className={`flex items-center px-3 py-3 cursor-pointer hover:bg-[#f5f6f6] border-b border-[#f0f2f5] last:border-0 group ${selectedUserId === user._id ? 'bg-[#f0f2f5]' : ''}`}
                    >
                      <div className="w-[49px] h-[49px] rounded-full overflow-hidden mr-3 shrink-0">
                        <img src={user.avatar} alt={user.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0 pr-1">
                        <div className="flex justify-between items-baseline mb-0.5">
                          <h3 className="text-[#111b21] font-normal text-[17px] truncate">{user.name}</h3>
                          {lastMsg && (
                            <span className={`text-xs shrink-0 text-[#667781]`}>
                              {formatTime(lastMsg.timestamp)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center text-sm text-[#667781] truncate h-5">
                          {lastMsg ? (
                            <>
                              {lastMsg.sender === myself._id && (
                                <span className="mr-1 inline-flex">{renderMessageStatus(lastMsg.status)}</span>
                              )}
                              <span className="truncate">{lastMsg.text}</span>
                            </>
                          ) : (
                            <span className="text-sm">Click to start chatting</span>
                          )}
                        </div>
                      </div>

                      {/* Delete Button (Visible on Hover) */}
                      <button 
                        onClick={(e) => handleDeleteContact(e, user._id)}
                        className="hidden group-hover:flex p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-all"
                        title="Remove user"
                      >
                        <Trash2 size={16} />
                      </button>

                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Chat Window */}
          <div className={`
            flex-col bg-[#efeae2] relative h-full
            ${isMobileView ? 'w-full absolute inset-0 z-30' : 'w-[70%]'}
            ${isMobileView && !selectedUserId ? 'hidden' : 'flex'}
          `}>
            <div className="absolute inset-0 opacity-40 pointer-events-none z-0" 
                 style={{ backgroundImage: 'url("https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png")', backgroundSize: '400px' }}>
            </div>

            {selectedUserId && selectedUser ? (
              <>
                {/* Header */}
                <div className="h-[60px] bg-[#f0f2f5] px-4 flex items-center justify-between z-10 shrink-0 shadow-sm border-l border-[#d1d7db]">
                  <div className="flex items-center gap-3">
                    {isMobileView && (
                      <button onClick={() => setSelectedUserId(null)} className="mr-1 text-[#54656f]"><ArrowLeft size={24} /></button>
                    )}
                    <div className="w-10 h-10 rounded-full overflow-hidden cursor-pointer">
                      <img src={selectedUser.avatar} alt={selectedUser.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex flex-col justify-center cursor-pointer">
                      <span className="text-[#111b21] font-normal leading-tight text-[16px]">{selectedUser.name}</span>
                      <span className="text-[13px] text-[#667781] leading-tight mt-0.5 truncate max-w-[200px]">
                        {selectedUser.about || "Online"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 text-[#54656f]">
                    <button><Video size={20} /></button>
                    <button><Phone size={20} /></button>
                    <div className="w-[1px] h-6 bg-[#d1d7db] mx-1"></div>
                    <button><Search size={20} /></button>
                    <button><MoreVertical size={20} /></button>
                  </div>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 z-10 custom-scrollbar flex flex-col gap-1 sm:px-[5%] lg:px-[8%]">
                  {(chats[selectedUserId] || []).map((msg) => (
                    <div key={msg._id} className={`flex w-full mb-1 ${msg.sender === myself._id ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] md:max-w-[65%] rounded-lg px-2 py-1 shadow relative text-sm ${msg.sender === myself._id ? 'bg-[#d9fdd3] rounded-tr-none' : 'bg-white rounded-tl-none'}`}>
                        <div className="pr-[70px] pb-1 pt-1 pl-1 text-[#111b21] leading-[19px]">{msg.text}</div>
                        <div className="absolute bottom-1 right-2 flex items-center gap-1">
                           <span className="text-[11px] text-[#667781] min-w-[50px] text-right">{formatTime(msg.timestamp)}</span>
                          {msg.sender === myself._id && <span className="mb-[-2px]">{renderMessageStatus(msg.status)}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input */}
                <form onSubmit={handleSendMessage} className="bg-[#f0f2f5] min-h-[62px] px-4 py-2 flex items-center gap-2 z-10 shrink-0 border-l border-[#d1d7db]">
                  <button type="button" className="text-[#54656f] p-2 hover:bg-gray-200 rounded-full transition"><Smile size={24}/></button>
                  <button type="button" className="text-[#54656f] p-2 hover:bg-gray-200 rounded-full transition"><Paperclip size={24}/></button>
                  <div className="flex-1 bg-white rounded-lg flex items-center px-4 py-2 mx-2">
                    <input type="text" value={inputText} onChange={(e) => setInputText(e.target.value)} placeholder="Type a message" className="flex-1 bg-transparent border-none outline-none text-[#111b21] text-[15px] h-[24px]" />
                  </div>
                  <button type="submit" className="text-[#54656f] p-2 hover:bg-gray-200 rounded-full transition">
                    {inputText.trim() ? <Send size={24}/> : <Mic size={24}/>}
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center border-b-[6px] border-[#25d366] bg-[#f0f2f5] z-20 h-full border-l border-[#d1d7db]">
                <div className="text-center">
                   <h1 className="text-[#41525d] text-[32px] font-light mb-5">WhatsApp Web</h1>
                   <p className="text-[#667781] text-sm">Send and receive messages without keeping your phone online.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default App;