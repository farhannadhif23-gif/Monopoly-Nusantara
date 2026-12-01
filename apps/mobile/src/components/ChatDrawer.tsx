import { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
import { useGameStore } from '../store/gameStore';

const QUICK_EMOTES = ['🔥 Mantap!', '😂 Ampun Bang!', '🤝 Ayo Deal!', '😱 Waduh!', '🎲 Hoki Banget!'];

export function ChatDrawer() {
  const { showChatDrawer, setShowChatDrawer, chatMessages, sendChat } = useGameStore();
  const [text, setText] = useState('');

  useEffect(() => {
    if (!showChatDrawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowChatDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showChatDrawer, setShowChatDrawer]);

  if (!showChatDrawer) return null;

  const handleSend = () => {
    if (!text.trim()) return;
    sendChat(text);
    setText('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Obrolan Room"
      className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs flex justify-end"
    >
      <div className="w-full max-w-xs h-full bg-[#132623] border-l border-amber-400/20 flex flex-col safe-pad animate-pop-in">
        <div className="p-3.5 border-b border-white/10 flex items-center justify-between">
          <span className="font-display font-bold text-sm text-amber-300">Obrolan Room</span>
          <button
            type="button"
            aria-label="Tutup obrolan"
            onClick={() => setShowChatDrawer(false)}
            className="p-1.5 rounded-lg bg-[#0C1917] hover:bg-[#19332F]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
          {chatMessages.length === 0 && (
            <div className="text-center text-slate-500 mt-10">Belum ada pesan. Kirim sapaan!</div>
          )}
          {chatMessages.map((m) => (
            <div key={m.id} className="bg-[#0C1917]/85 border border-white/10 rounded-xl px-3 py-2">
              <div className="text-[10px] font-bold text-amber-300">{m.senderName}</div>
              <div className="text-slate-100 mt-0.5">{m.text}</div>
            </div>
          ))}
        </div>

        <div className="p-2.5 border-t border-white/10 space-y-2">
          <div className="flex flex-wrap gap-1">
            {QUICK_EMOTES.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => sendChat(e, true)}
                className="px-2 py-1 rounded-lg bg-[#0C1917] hover:bg-[#19332F] border border-white/10 text-[11px]"
              >
                {e}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              aria-label="Ketik pesan obrolan"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ketik pesan..."
              className="flex-1 px-3 py-2 rounded-xl bg-[#0C1917] border border-white/10 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <button type="button" aria-label="Kirim pesan" onClick={handleSend} className="p-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white">
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
