/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Heart, 
  DollarSign, 
  MessageSquare, 
  Mic, 
  MicOff, 
  Send, 
  LogOut, 
  LogIn, 
  Volume2, 
  VolumeX,
  Info,
  ExternalLink,
  CheckCircle2,
  Loader2
} from 'lucide-react';
import Markdown from 'react-markdown';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  onSnapshot 
} from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { getChatModel, generateSpeech, transcribeAudio } from './lib/gemini';

// --- Types ---
interface Donation {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  currency: string;
  message: string;
  timestamp: any;
}

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

// --- Components ---

const DonationForm = ({ user }: { user: User }) => {
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || isNaN(Number(amount))) return;

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'donations'), {
        userId: user.uid,
        userName: user.displayName || 'Anonymous',
        amount: Number(amount),
        currency: 'USD',
        message,
        timestamp: new Date()
      });
      setSuccess(true);
      setAmount('');
      setMessage('');
      setTimeout(() => setSuccess(false), 5000);
    } catch (error) {
      console.error("Error adding donation:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white p-6 rounded-2xl shadow-xl border border-gray-100">
      <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
        <DollarSign className="text-emerald-500" />
        Record Your Donation
      </h3>
      <p className="text-sm text-gray-500 mb-6">
        After sending money via PayPal, please record it here so Sethu can thank you!
      </p>
      
      {success ? (
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-emerald-50 text-emerald-700 p-4 rounded-xl flex items-center gap-3 mb-4"
        >
          <CheckCircle2 className="w-6 h-6" />
          <span>Thank you for your support! Your donation record has been saved.</span>
        </motion.div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Amount (USD)</label>
            <input 
              type="number" 
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Message (Optional)</label>
            <textarea 
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Say something nice..."
              className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition-all h-24 resize-none"
            />
          </div>
          <button 
            type="submit" 
            disabled={isSubmitting}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 className="animate-spin" /> : <Heart className="w-5 h-5" />}
            Record Donation
          </button>
        </form>
      )}
    </div>
  );
};

const ChatBot = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [useVoice, setUseVoice] = useState(true);
  const chatRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    chatRef.current = getChatModel();
    // Initial greeting
    const greet = async () => {
      const greeting = "Hello! I'm Sethu's AI assistant. How can I help you today? I can explain how to donate or answer any questions you have.";
      setMessages([{ role: 'model', text: greeting }]);
      if (useVoice) {
        const audioUrl = await generateSpeech(greeting);
        if (audioUrl) {
          const audio = new Audio(audioUrl);
          audio.play();
        }
      }
    };
    greet();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async (text?: string) => {
    const messageText = text || input;
    if (!messageText.trim()) return;

    const newMessages: ChatMessage[] = [...messages, { role: 'user', text: messageText }];
    setMessages(newMessages);
    setInput('');
    setIsTyping(true);

    try {
      const result = await chatRef.current.sendMessage({ message: messageText });
      const responseText = result.text;
      
      setMessages([...newMessages, { role: 'model', text: responseText }]);
      
      if (useVoice) {
        const audioUrl = await generateSpeech(responseText);
        if (audioUrl) {
          const audio = new Audio(audioUrl);
          audio.play();
        }
      }
    } catch (error) {
      console.error("Chat error:", error);
    } finally {
      setIsTyping(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Audio = (reader.result as string).split(',')[1];
          const transcription = await transcribeAudio(base64Audio);
          if (transcription) {
            handleSend(transcription);
          }
        };
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error) {
      console.error("Recording error:", error);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-xl border border-gray-100 flex flex-col h-[500px] overflow-hidden">
      <div className="p-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
          <span className="font-bold text-gray-700">AI Assistant</span>
        </div>
        <button 
          onClick={() => setUseVoice(!useVoice)}
          className={`p-2 rounded-lg transition-colors ${useVoice ? 'text-emerald-600 bg-emerald-50' : 'text-gray-400 bg-gray-100'}`}
        >
          {useVoice ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] p-3 rounded-2xl ${
              msg.role === 'user' 
                ? 'bg-emerald-600 text-white rounded-tr-none' 
                : 'bg-gray-100 text-gray-800 rounded-tl-none'
            }`}>
              <div className="markdown-body prose prose-sm max-w-none">
                <Markdown>{msg.text}</Markdown>
              </div>
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-gray-100 p-3 rounded-2xl rounded-tl-none flex gap-1">
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" />
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.2s]" />
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.4s]" />
            </div>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-gray-100 flex gap-2">
        <button 
          onMouseDown={startRecording}
          onMouseUp={stopRecording}
          onTouchStart={startRecording}
          onTouchEnd={stopRecording}
          className={`p-3 rounded-xl transition-all ${
            isRecording ? 'bg-red-500 text-white scale-110' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Ask me anything..."
          className="flex-1 px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none"
        />
        <button 
          onClick={() => handleSend()}
          className="p-3 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors"
        >
          <Send className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [donations, setDonations] = useState<Donation[]>([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });

    const q = query(collection(db, 'donations'), orderBy('timestamp', 'desc'));
    const unsubDonations = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Donation));
      setDonations(docs);
    });

    return () => {
      unsubscribe();
      unsubDonations();
    };
  }, []);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-12 h-12 text-emerald-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-emerald-600 p-2 rounded-lg">
              <Heart className="text-white w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">Support Sethu</h1>
          </div>
          
          {user ? (
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-2">
                <img src={user.photoURL || ''} alt="" className="w-8 h-8 rounded-full border border-gray-200" />
                <span className="text-sm font-medium">{user.displayName}</span>
              </div>
              <button 
                onClick={handleLogout}
                className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-red-600 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <button 
              onClick={handleLogin}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl transition-colors font-medium"
            >
              <LogIn className="w-4 h-4" />
              Login to Support
            </button>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Info & Form */}
        <div className="lg:col-span-7 space-y-8">
          {/* Hero Section */}
          <section className="bg-gradient-to-br from-emerald-600 to-teal-700 rounded-3xl p-8 text-white shadow-2xl relative overflow-hidden">
            <div className="relative z-10">
              <h2 className="text-4xl font-black mb-4 leading-tight">Help Sethu Build the Future</h2>
              <p className="text-emerald-50 text-lg mb-8 max-w-xl">
                Your donations directly support my creative work and allow me to keep building amazing applications for the community.
              </p>
              <div className="flex flex-wrap gap-4">
                <a 
                  href="https://paypal.me/sethunontsele" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="bg-white text-emerald-700 px-8 py-4 rounded-2xl font-bold text-lg hover:bg-emerald-50 transition-all flex items-center gap-2 shadow-lg"
                >
                  <ExternalLink className="w-5 h-5" />
                  Donate via PayPal
                </a>
                <div className="bg-emerald-500/30 backdrop-blur-md border border-white/20 px-6 py-4 rounded-2xl flex items-center gap-3">
                  <Info className="w-5 h-5" />
                  <span className="font-medium">PayPal: sethunontsele@gmail.com</span>
                </div>
              </div>
            </div>
            {/* Decorative circles */}
            <div className="absolute -top-24 -right-24 w-64 h-64 bg-white/10 rounded-full blur-3xl" />
            <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-emerald-400/20 rounded-full blur-3xl" />
          </section>

          {/* How it works */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { icon: LogIn, title: "1. Login", desc: "Sign in with your Google account." },
              { icon: ExternalLink, title: "2. Send Money", desc: "Use the PayPal link or email." },
              { icon: CheckCircle2, title: "3. Record", desc: "Log your donation in the form." }
            ].map((step, i) => (
              <div key={i} className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
                <step.icon className="text-emerald-600 w-8 h-8 mb-3" />
                <h4 className="font-bold mb-1">{step.title}</h4>
                <p className="text-sm text-gray-500">{step.desc}</p>
              </div>
            ))}
          </section>

          {user ? (
            <DonationForm user={user} />
          ) : (
            <div className="bg-emerald-50 border border-emerald-100 p-8 rounded-3xl text-center">
              <Heart className="w-12 h-12 text-emerald-600 mx-auto mb-4" />
              <h3 className="text-xl font-bold text-emerald-900 mb-2">Ready to support?</h3>
              <p className="text-emerald-700 mb-6">Login to record your donation and leave a message for Sethu.</p>
              <button 
                onClick={handleLogin}
                className="bg-emerald-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-emerald-700 transition-all"
              >
                Login with Google
              </button>
            </div>
          )}

          {/* Recent Donations */}
          <section>
            <h3 className="text-2xl font-bold mb-6 flex items-center gap-2">
              <Heart className="text-red-500 fill-red-500" />
              Recent Supporters
            </h3>
            <div className="space-y-4">
              <AnimatePresence mode="popLayout">
                {donations.length > 0 ? (
                  donations.map((d) => (
                    <motion.div 
                      key={d.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-start gap-4"
                    >
                      <div className="bg-emerald-50 p-3 rounded-xl">
                        <DollarSign className="text-emerald-600 w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between items-start mb-1">
                          <h4 className="font-bold text-gray-900">{d.userName}</h4>
                          <span className="text-emerald-600 font-black text-lg">${d.amount}</span>
                        </div>
                        {d.message && <p className="text-gray-600 italic text-sm">"{d.message}"</p>}
                        <span className="text-xs text-gray-400 mt-2 block">
                          {new Date(d.timestamp?.toDate()).toLocaleDateString()}
                        </span>
                      </div>
                    </motion.div>
                  ))
                ) : (
                  <div className="text-center py-12 bg-gray-100 rounded-3xl border-2 border-dashed border-gray-200">
                    <p className="text-gray-400">No donations recorded yet. Be the first!</p>
                  </div>
                )}
              </AnimatePresence>
            </div>
          </section>
        </div>

        {/* Right Column: AI Assistant */}
        <div className="lg:col-span-5">
          <div className="sticky top-24">
            <div className="mb-6">
              <h3 className="text-2xl font-bold mb-2 flex items-center gap-2">
                <MessageSquare className="text-emerald-600" />
                Ask the Assistant
              </h3>
              <p className="text-gray-500 text-sm">
                Have questions about how to donate or about Sethu? Ask our AI assistant. It can even talk back!
              </p>
            </div>
            <ChatBot />
            
            <div className="mt-8 p-6 bg-white rounded-2xl border border-gray-100 shadow-sm">
              <h4 className="font-bold mb-4 flex items-center gap-2">
                <Info className="text-emerald-600 w-5 h-5" />
                Quick Links
              </h4>
              <ul className="space-y-3 text-sm">
                <li>
                  <a href="mailto:sethunontsele@gmail.com" className="text-emerald-600 hover:underline flex items-center gap-2">
                    <Send className="w-4 h-4" />
                    Contact Sethu via Email
                  </a>
                </li>
                <li>
                  <a href="https://paypal.me/sethunontsele" target="_blank" rel="noopener noreferrer" className="text-emerald-600 hover:underline flex items-center gap-2">
                    <ExternalLink className="w-4 h-4" />
                    Direct PayPal Link
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-white border-t border-gray-200 py-12 mt-12">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <div className="flex justify-center gap-4 mb-6">
            <div className="bg-gray-100 p-2 rounded-lg"><Heart className="text-gray-400 w-5 h-5" /></div>
          </div>
          <p className="text-gray-500 text-sm">© 2026 Sethu Nontsele. All rights reserved.</p>
          <p className="text-gray-400 text-xs mt-2">Built with Google AI Studio & Firebase</p>
        </div>
      </footer>
    </div>
  );
}
