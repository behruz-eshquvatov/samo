const OPENROUTER_API_KEY =
  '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';
const OPENROUTER_MODEL = 'openrouter/free';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

/**
 * Send a conversation to Gemma via OpenRouter and return the assistant reply.
 */
export async function askGemma(messages: ChatMessage[]): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENROUTER_MODEL,
      messages: [
        {
          role: 'system',
          content:
            'You are Samo, a warm, knowledgeable AI travel guide for Uzbekistan. Keep answers concise, helpful, and friendly. Write in plain conversational text without markdown formatting.',
        },
        ...messages,
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenRouter error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content?.trim() || 'No response from Gemma.';
}
