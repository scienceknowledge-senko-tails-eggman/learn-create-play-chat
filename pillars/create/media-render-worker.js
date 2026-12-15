/* global createFFmpegCore */
const formats = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,flac,ogg,aac,jpeg_pipe,png_pipe,webp_pipe,gif';
const options = ['-protocol_whitelist', 'file', '-format_whitelist', formats];
const output = {
  photo: ['jpg', 'image/jpeg'],
  audio: ['mp3', 'audio/mpeg'],
  video: ['mp4', 'video/mp4'],
};
const badMedia = 'This media file could not be processed. Try a different format.';

function probe(core, name) {
  let json = '';
  core.reset();
  core.setLogger(({ type, message }) => { if (type === 'stdout') json += message + '\n'; });
  core.setTimeout(15000);
  core.ffprobe('-v', 'error', ...options, '-show_streams', '-show_format', '-of', 'json', name);
  core.reset();
  try { return JSON.parse(json); }
  catch { throw new Error(badMedia); }
}

function picture(settings, kind) {
  const filters = [];
  if (settings.rotation === 90) filters.push('transpose=clock');
  if (settings.rotation === 180) filters.push('hflip', 'vflip');
  if (settings.rotation === 270) filters.push('transpose=cclock');
  if (settings.crop < 100) {
    const fraction = settings.crop / 100;
    filters.push(`crop=max(2\\,trunc(iw*${fraction}/2)*2):max(2\\,trunc(ih*${fraction}/2)*2)`);
  }
  filters.push(`eq=brightness=${settings.brightness / 100}:contrast=${settings.contrast / 100}:saturation=${settings.saturation / 100}`);
  const cap = kind === 'photo' ? 1600 : 960;
  filters.push(`scale=w='min(${cap},iw)':h='min(${cap},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`, 'setsar=1');
  return filters.join(',');
}

function sound(settings, duration) {
  const filters = [`volume=${settings.volume / 100}`];
  if (settings.noise) filters.unshift('afftdn');
  const fade = Math.min(settings.fade, duration / 2);
  if (fade) filters.push(`afade=t=in:d=${fade}`, `afade=t=out:st=${duration - fade}:d=${fade}`);
  return filters.join(',');
}

async function render(file, kind, settings) {
  const coreURL = new URL('/media-engine/ffmpeg-core.js', self.location.href).href;
  const wasmURL = new URL('/media-engine/ffmpeg-core.wasm', self.location.href).href;
  importScripts(coreURL);
  const core = await createFFmpegCore({ mainScriptUrlOrBlob: coreURL + '#' + btoa(JSON.stringify({ wasmURL })) });
  core.FS.writeFile('input', new Uint8Array(await file.arrayBuffer()));
  const metadata = probe(core, 'input');
  if (!metadata.streams || !metadata.format) throw new Error(badMedia);
  const video = metadata.streams.find(stream => stream.codec_type === 'video' &&
    (kind === 'photo' || !stream.disposition?.attached_pic));
  const audio = metadata.streams.find(stream => stream.codec_type === 'audio');
  if (kind === 'audio' ? !audio : !video) throw new Error('The file does not match the selected media type.');
  if (video && kind !== 'audio' && Math.max(video.width, video.height) > 4096) {
    throw new Error('Use a photo or video up to 4096 pixels on each side.');
  }
  const args = ['-v', 'error', ...options, '-threads', '1'];
  let duration;
  if (kind !== 'photo') {
    const sourceDuration = Number(metadata.format.duration);
    if (!Number.isFinite(sourceDuration) || sourceDuration <= 0 || sourceDuration > 300) {
      throw new Error('Use audio or video up to 5 minutes long.');
    }
    const end = settings.end || sourceDuration;
    if (end <= settings.start || end > sourceDuration + .05) throw new Error('Trim times must fit within the source duration.');
    duration = Math.min(end, sourceDuration) - settings.start;
    args.push('-ss', String(settings.start));
  }
  args.push('-i', 'input', '-map_metadata', '-1', '-map_chapters', '-1');
  if (duration) args.push('-t', String(duration));
  if (kind !== 'audio') args.push('-map', '0:' + video.index, '-vf', picture(settings, kind));
  if (kind === 'photo') args.push('-frames:v', '1', '-q:v', '3');
  else {
    if (audio) args.push('-map', '0:' + audio.index, '-af', sound(settings, duration), '-ac', '2');
    if (kind === 'audio') args.push('-c:a', 'libmp3lame', '-b:a', '128k');
    else args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p',
      '-r', '30', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '96k');
  }
  const [extension, type] = output[kind];
  const name = 'edited.' + extension;
  core.setTimeout(60000);
  core.setLogger(() => {});
  if (core.exec(...args, '-threads', '1', '-fs', '3145728', name)) {
    throw new Error(badMedia);
  }
  const bytes = core.FS.readFile(name);
  if (!bytes.length || bytes.length >= 3145728) throw new Error('The export is too large or empty. Try a shorter clip or smaller image.');
  if (kind === 'video' && !(Number(probe(core, name).format?.duration) >= duration - .25)) {
    throw new Error('The export is too large or empty. Try a shorter clip or smaller image.');
  }
  return new File([bytes], 'edited-' + file.name.replace(/\.[^.]+$/, '') + '.' + extension, { type });
}

self.onmessage = async ({ data }) => {
  try { self.postMessage({ file: await render(data.file, data.kind, data.settings) }); }
  catch (error) { self.postMessage({ error: error.message }); }
};
