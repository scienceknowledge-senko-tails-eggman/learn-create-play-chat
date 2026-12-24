/*
 * What it does: Shows Pip's running poses, then rests until clicked.
 * Branch: main
 * Connects to: ./pip.html, ./pip.cjs
 */
const frames = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const image = document.querySelector('img');
document.querySelector('button').onclick = () => window.close();
image.src = frames[0];

function walk(backwards) {
  image.style.transform = backwards ? 'scaleX(-1)' : '';
  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    const jumping = tick > 16 && tick < 32;
    if (tick === 48) {
      image.src = frames[3];
      clearInterval(timer);
      setTimeout(() => walk(!backwards), 14000);
    } else {
      image.src = frames[jumping ? 2 : tick % 2];
    }
  }, 90);
}
if (frames.length > 1) walk(false);
