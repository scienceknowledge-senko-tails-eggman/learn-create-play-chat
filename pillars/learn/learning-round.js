/**
 * Shared Quiz Round Retry Helper.
 * Pillar: Learn (branch: pillar/learn).
 * Safely retries temporary 503 busy errors when two learners answer at the same time.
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
