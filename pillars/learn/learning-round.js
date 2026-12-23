/*
 * Learn Pillar — Quiz answers that try again
 * What it does: Sends a quiz answer again when the server is busy because two learners answered at the same time.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./sessions.js
 */
export async function submitSessionAction(action, sendAction, isStillOnRound) {
  if (action !== 'question' && action !== 'answer') return sendAction();
  for (const waitMs of [250, 750]) {
    try {
      return await sendAction();
    } catch (error) {
      if (error.status !== 503 || !isStillOnRound()) throw error;
      await new Promise(resolve => setTimeout(resolve, waitMs + Math.random() * 200));
      if (!isStillOnRound()) throw error;
    }
  }
  return sendAction();
}
