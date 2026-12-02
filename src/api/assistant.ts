import { request } from './client';

export type AssistantSurface = 'concierge' | 'planning';
export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

export const assistantApi = {
  chat: (input: {
    surface: AssistantSurface;
    message: string;
    history?: AssistantTurn[];
  }) => request<{ reply: string }>('/assistant/chat', { method: 'POST', body: input, timeout: 18_000 }),
};
