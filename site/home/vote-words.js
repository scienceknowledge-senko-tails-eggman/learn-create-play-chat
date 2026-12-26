/*
 * Home — Easy words for votes
 * What it does: Picks the easy title and text of a change in the reader's language, and says who made it.
 * Branch: main
 * Connects to: ./governance.js, ./i18n.js, community/governance.py
 */
import { appLanguage, t } from './i18n.js';

// A picture in GitHub text, like ![words](address).
const PICTURE = /!\[[^[\]]*\]\([^()]*\)/g;
// A link in GitHub text, like [words](address). The words stay.
const LINK = /\[([^[\]]*)\]\([^()]*\)/g;
// GitHub's own robot. It offers newer versions of code from other projects.
const UPDATE_ROBOT = 'dependabot[bot]';

/** The easy words were written by the author of the change, or by us for the robot. "isEasy" says that the original words are somewhere else, so the page can offer them too. */
export function wordsFor(proposal) {
  const easy = proposal.plainWords?.[appLanguage] || proposal.plainWords?.en;
  if (easy) return { ...easy, isEasy: true };
  if (isByRobot(proposal)) {
    return {
      title: t('Update for code made by others'),
      text: t('A robot found a newer version of code that this project uses. Updates often fix mistakes and safety problems.'),
      isEasy: true,
    };
  }
  return { title: proposal.title, text: withoutMarks(proposal.summary), isEasy: false };
}

/** Takes out the signs GitHub uses for pictures, links, bold words (**) and code (`). */
export function withoutMarks(words = '') {
  return words.replaceAll(PICTURE, '').replaceAll(LINK, '$1').replaceAll(/\*\*|`/g, '').trim();
}

/** How far the vote is, like "Open for community vote (2/10 approve · 0/10 reject)". */
export function stageOf({ stage = '', approvals, rejections, threshold }) {
  const counts = `(${approvals}/${threshold} approve · ${rejections}/${threshold} reject)`;
  if (stage !== `Open for community vote ${counts}`) return t(stage);
  return t('Open for votes ({approvals}/{threshold} yes · {rejections}/{threshold} no)', { approvals, rejections, threshold });
}

export const isByRobot = (proposal) => proposal.attribution?.requester === UPDATE_ROBOT;

export function madeBy({ privacy, requester, ai, label } = {}) {
  if (requester === UPDATE_ROBOT) return t('Automatic update');
  if (privacy !== 'both' || !requester) return label || t('Community member');
  const asked = t('Requested by {name}', { name: requester });
  return `${asked} · ${ai ? t('AI: {name}', { name: ai }) : t('Made by a person')}`;
}
