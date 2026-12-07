import { api } from './api.js';
import { brainPayload } from './brain.js';
import { chat as localChat } from './localModel.js';

/**
 * Send one lesson turn to whichever brain this browser uses.
 *   hosted / key: one request to the server, which answers.
 *   local: the server first returns the prompt (relay), this browser asks the user's own model, then the same
 *          request is sent again with `localReply`, and the server applies its normal rules to that reply.
 */
export async function sendChat(body) {
  const brain = brainPayload();
  if (brain.mode !== 'local') return api('/api/chat', { ...body, brain });
  const first = await api('/api/chat', { ...body, brain });
  if (!first.relay) return first;
  const localReply = await localChat(brain.model, first.messages);
  return api('/api/chat', { ...body, brain, localReply });
}
