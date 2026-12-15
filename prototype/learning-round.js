// Opening a question and repeating the same answer are idempotent in practice.py.
// Keep the original game, position and choice even if a refresh happens in flight.
export async function submitSessionAction(action, send, stillHere) {
  if (action !== 'question' && action !== 'answer') return send();
  for (const delay of [250, 750]) {
    try {
      return await send();
    } catch (error) {
      if (error.status !== 503 || !stillHere()) throw error;
      await new Promise(resolve => setTimeout(resolve, delay + Math.random() * 200));
      if (!stillHere()) throw error;
    }
  }
  return send();
}
