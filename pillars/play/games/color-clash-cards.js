/*
 * Play Pillar — Color Clash card pictures and names
 * What it does: Gives every card a picture, a readable name, and a shape for its color, so nobody has to tell colors apart.
 * Branch: pillar/play (merges to main)
 * Connects to: ./color-clash.js, ../color-clash-table.js, ./color-clash-rules.js, ../games.css
 */
import { t } from '../i18n.js';
import { colorOf, isWild, valueOf } from './color-clash-rules.js';

export const COLOR_NAMES = { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };
export const COLOR_PAINT = { red: '#d9304c', yellow: '#f2b61c', green: '#23904f', blue: '#2b62d9', wild: '#2a2148' };
export const COLOR_SHAPES = { red: '●', yellow: '▲', green: '■', blue: '◆', wild: '★' };
const SHORT_VALUES = { skip: '⊘', reverse: '⇄', draw2: '+2', draw4: '+4', color: '★' };
const VALUE_NAMES = { skip: 'Skip', reverse: 'Reverse', draw2: '+2' };
const PICTURE_WIDTH = 160;
const PICTURE_HEIGHT = 232;

export const shortValue = (card) => SHORT_VALUES[valueOf(card)] || valueOf(card);

export function cardName(card) {
  if (card === 'wild-color') return t('Pick a color');
  if (card === 'wild-draw4') return `${t('Pick a color')} +4`;
  const value = VALUE_NAMES[valueOf(card)];
  return `${t(COLOR_NAMES[colorOf(card)])} ${value ? t(value) : valueOf(card)}`;
}

function roundedPicture(paint) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: PICTURE_WIDTH, height: PICTURE_HEIGHT });
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, PICTURE_WIDTH, PICTURE_HEIGHT);
  context.fillStyle = paint;
  context.beginPath();
  context.roundRect(9, 9, PICTURE_WIDTH - 18, PICTURE_HEIGHT - 18, 16);
  context.fill();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  return { canvas, context };
}

/* The front of a card: its value in the middle, and the shape for its color in two corners. */
export function drawCardFront(card) {
  const { canvas, context } = roundedPicture(COLOR_PAINT[colorOf(card)]);
  const middleX = PICTURE_WIDTH / 2;
  const middleY = PICTURE_HEIGHT / 2;
  if (isWild(card)) {
    // Wild cards show all four colors.
    Object.keys(COLOR_NAMES).forEach((color, index) => {
      context.fillStyle = COLOR_PAINT[color];
      context.beginPath();
      context.moveTo(middleX, middleY);
      context.arc(middleX, middleY, 62, (index * Math.PI) / 2, ((index + 1) * Math.PI) / 2);
      context.fill();
    });
  } else {
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.ellipse(middleX, middleY, 56, 74, 0.35, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = isWild(card) ? '#ffffff' : '#1d1540';
  context.font = '800 78px system-ui, sans-serif';
  context.fillText(shortValue(card), middleX, middleY + 4, 104);
  context.fillStyle = '#ffffff';
  context.font = '700 32px system-ui, sans-serif';
  const shape = COLOR_SHAPES[colorOf(card)];
  context.fillText(shape, 32, 34);
  context.fillText(shape, PICTURE_WIDTH - 32, PICTURE_HEIGHT - 32);
  return canvas;
}

export function drawCardBack() {
  const { canvas, context } = roundedPicture('#3c2a78');
  Object.keys(COLOR_NAMES).forEach((color, index) => {
    context.fillStyle = COLOR_PAINT[color];
    context.beginPath();
    context.arc(PICTURE_WIDTH / 2 + (index % 2 ? 22 : -22), PICTURE_HEIGHT / 2 + (index < 2 ? -22 : 22), 30, 0, Math.PI * 2);
    context.fill();
  });
  return canvas;
}

/* A small sign with a player's name and how many cards they have. */
export function drawNameSign(words, isTheirTurn) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 288, height: 84 });
  const context = canvas.getContext('2d');
  context.fillStyle = isTheirTurn ? '#ffd34d' : '#ffffff';
  context.beginPath();
  context.roundRect(4, 4, 280, 76, 26);
  context.fill();
  context.fillStyle = '#1d1540';
  context.font = '800 40px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(words, 144, 44, 256);
  return canvas;
}
