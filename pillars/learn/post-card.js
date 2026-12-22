/*
 * Learn Pillar — Post card
 * What it does: The same card for every topic and post, in Explore and in My work.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./library.js, ../create/media.js, ./posts.css
 */
import { appLanguage, t } from './i18n.js';
import { makeElement } from './learn-stage.js';
import { postKind } from './post-format.js';

const short = new Intl.NumberFormat(appLanguage, { notation: 'compact' });

export function postCard(entry, { href, badge = '', cover = '' }) {
  const kind = postKind(entry.kind);
  const card = makeElement('article', undefined, 'post-card');
  card.dataset.kind = kind.id;
  const link = makeElement('a', undefined, 'post-card-link');
  link.href = href;
  const art = makeElement('span', undefined, 'post-card-art');
  art.setAttribute('aria-hidden', 'true');
  const address = cover || (entry.cover ? './api/uploads/media/' + encodeURIComponent(entry.cover) : '');
  if (address) {
    const image = makeElement('img');
    Object.assign(image, { alt: '', loading: 'lazy', decoding: 'async', width: 640, height: 360, src: address });
    image.addEventListener('error', () => image.replaceWith(makeElement('b', kind.icon)));
    art.append(image);
  } else art.append(makeElement('b', kind.icon));
  const words = makeElement('span', undefined, 'post-card-words');
  const title = makeElement('strong', entry.topic);
  title.dir = 'auto';
  const under = makeElement('small', [entry.subject, badge].filter(Boolean).join(' · '));
  under.dir = 'auto';
  words.append(makeElement('span', `${kind.icon} ${t(kind.name)}`, 'post-card-kind'), title, under);
  if (entry.likes) words.append(makeElement('small', '♥ ' + short.format(entry.likes), 'post-card-likes'));
  link.append(art, words);
  card.append(link);
  return card;
}
