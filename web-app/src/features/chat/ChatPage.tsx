import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { io, Socket } from 'socket.io-client';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage, SOCKET_URL } from '@/lib/api';
import { commsService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';
import type { ChatMessage } from '@/types/api';

export function ChatPage() {
  const [params] = useSearchParams();
  const { user, accessToken } = useAuthStore();
  const [selectedId, setSelectedId] = useState<string>(params.get('conversationId') || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const convsQ = useQuery({ queryKey: ['conversations'], queryFn: commsService.getConversations });

  useEffect(() => {
    if (!selectedId && convsQ.data && convsQ.data.length > 0) {
      setSelectedId(convsQ.data[0].id);
    }
  }, [convsQ.data, selectedId]);

  const msgsQ = useQuery({
    queryKey: ['conversation-messages', selectedId],
    queryFn: () => commsService.getMessages(selectedId),
    enabled: Boolean(selectedId)
  });

  useEffect(() => {
    if (msgsQ.data) setMessages(msgsQ.data);
  }, [msgsQ.data]);

  useEffect(() => {
    if (!accessToken || !selectedId) return;
    const socket = io(`${SOCKET_URL}/chat`, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling']
    });
    socketRef.current = socket;
    socket.on('connect', () => {
      socket.emit('conversation:join', selectedId);
    });
    socket.on('message:new', (incoming: ChatMessage) => {
      if (incoming.conversationId === selectedId) {
        setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
      }
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [accessToken, selectedId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !body.trim()) return;
    setErrMsg(null);
    try {
      const sent = await commsService.sendMessage(selectedId, {
        body: body.trim(),
        imageUrl: imageUrl.trim() || undefined
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      socketRef.current?.emit('message:send', {
        conversationId: selectedId,
        body: body.trim(),
        imageUrl: imageUrl.trim() || undefined
      });
      setBody('');
      setImageUrl('');
    } catch (err) {
      setErrMsg(getApiErrorMessage(err));
    }
  };

  if (convsQ.isLoading) return <LoadingState label="Loading your messages..." />;
  const conversations = convsQ.data ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-slate-900">Messages</h1>
      {errMsg && <FeedbackBanner type="error" message={errMsg} />}

      {conversations.length === 0 ? (
        <EmptyState title="No conversations yet" description="Open a job or order and click Message to start chatting." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardContent className="divide-y divide-slate-100 p-2">
              {conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full rounded-lg p-3 text-left transition-colors ${
                    selectedId === c.id ? 'bg-navy text-white' : 'hover:bg-slate-100'
                  }`}
                >
                  <p className="font-bold">{c.job.title}</p>
                  <p className={`text-xs ${selectedId === c.id ? 'text-slate-200' : 'text-slate-500'}`}>
                    {c.messages[0]?.body || 'No messages yet'}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="flex h-[540px] flex-col lg:col-span-8">
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {msgsQ.isLoading ? (
                <LoadingState label="Loading messages..." />
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-4 py-2.5 text-sm ${
                          mine ? 'bg-navy text-white' : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        <p>{m.body}</p>
                        {m.imageUrl && (
                          <a href={m.imageUrl} target="_blank" rel="noreferrer" className="mt-1 block underline text-xs">
                            View Attached Image
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="space-y-2 border-t border-slate-200 p-3">
              <div className="flex gap-2">
                <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Type your message..." />
                <Button type="submit" variant="accent">
                  <Send className="h-4 w-4" /> Send
                </Button>
              </div>
              <Input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Optional site photo URL (https://...)"
                className="min-h-[36px] text-xs"
              />
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
