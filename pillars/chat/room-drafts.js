/*
 * What it does: Keeps unfinished messages separate while switching rooms in one tab.
 * Branch: pillar/chat
 * Connects to: community.js
 */
export function roomDrafts(input) {
  const saved = new Map();
  let active;
  return {
    open(id) {
      if (active && input.value) saved.set(active, input.value);
      active = id;
      input.value = saved.get(id) || '';
      saved.delete(id);
    },
    // Sending can finish after the writer has moved on to another room or draft.
    sent(id, text) {
      if (active === id) {
        if (input.value === text) input.value = '';
      } else if (saved.get(id) === text) saved.delete(id);
    },
  };
}

export function insertAtCursor(input, text) {
  const selected = input.selectionEnd - input.selectionStart;
  if (input.value.length - selected + text.length > input.maxLength) return false;
  input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
