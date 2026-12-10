export function gatewayBinding(key) {
  if (!key) return undefined;
  return {
    async run(model, { messages, max_tokens }) {
      const result = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, max_tokens }),
        signal: AbortSignal.timeout(20000),
      });
      if (!result.ok) throw new Error('AI Gateway request failed.');
      const body = await result.json();
      return { response: body.choices?.[0]?.message?.content };
    },
  };
}
