/*
 * Home — Easy words for votes
 * What it does: Picks the easy title and text of a change in the reader's language, and says who made it.
 * Branch: main
 * Connects to: ./governance.js, ./i18n.js, community/plain_words.py
 */
import { appLanguage, t } from './i18n.js';

// GitHub's own robot. It offers newer versions of code from other projects.
const UPDATE_ROBOT = 'dependabot[bot]';

/** "isEasy" says that the original words are somewhere else, so the page can offer them too. */
export function wordsFor(proposal) {
  const easy = proposal.plainWords?.[appLanguage] || proposal.plainWords?.en;
  if (easy) return { ...easy, isEasy: true };
  if (proposal.attribution?.requester === UPDATE_ROBOT) {
    return {
      title: t('Update for code made by others'),
      text: t('A robot found a newer version of code that this project uses. Updates often fix mistakes and safety problems.'),
      isEasy: true,
    };
  }
  return { title: proposal.title, text: withoutMarks(proposal.summary), isEasy: false };
}

/** GitHub marks bold words and code with ** and `. */
export function withoutMarks(words = '') {
  return words.replaceAll(/\*\*|`/g, '');
}

export function madeBy({ privacy, requester, ai, label } = {}) {
  if (requester === UPDATE_ROBOT) return t('Automatic update');
  if (privacy !== 'both' || !requester) return label || t('Community member');
  const asked = t('Requested by {name}', { name: requester });
  return `${asked} · ${ai ? t('AI: {name}', { name: ai }) : t('Made by a person')}`;
}
