import type { Namespace } from 'socket.io';

let chatNamespaceRef: Namespace | null = null;

/** Registers the active `/chat` Socket.IO namespace on server startup. */
export function registerChatNamespace(ns: Namespace): void {
  chatNamespaceRef = ns;
}

/**
 * Broadcasts an authoritative persisted message to everyone currently joined to
 * `conv:<conversationId>`. Safe no-op in unit tests where Socket.IO isn't bound.
 */
export function emitChatMessage(conversationId: string, message: Record<string, unknown>): void {
  if (!chatNamespaceRef) return;
  const room = `conv:${conversationId}`;
  chatNamespaceRef.to(room).emit('chat:message', message);
  // Keep web-app (`ChatPage.tsx`) compatible with `message:new`
  chatNamespaceRef.to(room).emit('message:new', message);
}

/** Broadcasts a read-receipt update to everyone in `conv:<conversationId>`. */
export function emitConversationRead(
  conversationId: string,
  payload: { conversationId: string; readerId: string; readAt: string }
): void {
  if (!chatNamespaceRef) return;
  chatNamespaceRef.to(`conv:${conversationId}`).emit('chat:read', payload);
}

