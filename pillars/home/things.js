/*
 * Home Pillar — All things
 * What it does: Runs the buttons above the list of all things on the home page: All, Calm, Quick, With people and more.
 * Branch: main (Home pillar)
 * Connects to: ./index.html, ./things.css, ../things.json, ../../tools/build_hosted_assets.py
 */
const tagButtons = [...document.querySelectorAll('.things-tags [data-tag]')];
const things = [...document.querySelectorAll('#things-wall [data-thing]')];

function showOnly(tag) {
  for (const button of tagButtons) button.setAttribute('aria-pressed', String(button.dataset.tag === tag));
  for (const thing of things) thing.toggleAttribute('data-filtered', Boolean(tag) && !thing.dataset.tags.split(' ').includes(tag));
}

for (const button of tagButtons) button.addEventListener('click', () => showOnly(button.dataset.tag));
