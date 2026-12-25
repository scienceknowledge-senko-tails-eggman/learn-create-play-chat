/**
 * What it does: Sends an Android app in small pieces and stops if the connection stalls.
 * Branch: pillar/create
 * Connects to: ./computer.js
 */
// The session accepts messages up to 64 KB.
const UPLOAD_CHUNK_BYTES = 60 * 1024;
const UPLOAD_QUEUE_BYTES = 1024 * 1024;
const UPLOAD_LIMIT_MS = 180000;
const QUEUE_CHECK_MS = 50;

async function sendFile(socket, token, file, setStatus, stopped) {
  socket.send(token);
  let lastPercent = 0;
  for (let start = 0; start < file.size; start += UPLOAD_CHUNK_BYTES) {
    while (socket.bufferedAmount > UPLOAD_QUEUE_BYTES) {
      if (stopped()) return;
      await new Promise(resolve => { setTimeout(resolve, QUEUE_CHECK_MS); });
    }
    if (stopped()) return;
    const end = Math.min(start + UPLOAD_CHUNK_BYTES, file.size);
    const bytes = await file.slice(start, end).arrayBuffer();
    if (stopped()) return;
    socket.send(bytes);
    const percent = Math.round(end * 100 / file.size);
    if (percent !== lastPercent) setStatus(`Uploading ${file.name}… ${percent}%`);
    lastPercent = percent;
  }
  socket.send('done');
  setStatus('Installing ' + file.name + '…');
}

// The same deadline covers opening, draining the queue and waiting for installation.
export async function uploadApk(url, token, file, setStatus) {
  const socket = new WebSocket(url + '/install');
  socket.binaryType = 'arraybuffer';
  let timer;
  let stopped = false;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('The upload took too long.')), UPLOAD_LIMIT_MS);
      const fail = () => reject(new Error('The upload stopped.'));
      socket.addEventListener('error', fail, { once: true });
      socket.addEventListener('close', fail, { once: true });
      socket.addEventListener('message', message => {
        try {
          resolve(JSON.parse(message.data));
        } catch {
          reject(new Error('The app session sent an unreadable answer.'));
        }
      }, { once: true });
      socket.addEventListener('open', () => {
        if (!stopped) sendFile(socket, token, file, setStatus, () => stopped).catch(reject);
      }, { once: true });
    });
  } finally {
    stopped = true;
    clearTimeout(timer);
    socket.close();
  }
}
