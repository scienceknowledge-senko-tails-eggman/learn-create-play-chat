/*
 * Chat Pillar — Voice Room Audio Engine
 * What it does: Captures microphone audio and plays back live voice streams
 * for community voice rooms.
 * Branch: pillar/chat (merges to main)
 * Connects to: ./community.js, ./voice-capture.js
 */

const CAMERA_INTERVAL_MS = 200;
const MAX_FRAME_BYTES = 45000;

async function cameraImage(canvas) {
  const frame = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.53));
  if (!frame || frame.size > MAX_FRAME_BYTES) return null;
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(frame);
  });
}

const SAMPLE_RATE = 16000;

const POLL_MS = 115;
const LONGEST_WAIT_MS = 5000;

export class VoiceRoom {
  constructor(request, callbacks) {
    this.request = request;
    this.callbacks = callbacks;
    this.playback = new Map();
    this.peer = null;
    this.after = 0;
    this.cameraAfter = 0;
    this.captionAfter = 0;
    this.stream = null;
    this.timer = null;
    this.active = true;
    this.sending = 0;
    this.failedPolls = 0;
  }

  async join(room) {
    if (!window.AudioContext) throw new Error('Voice rooms need a browser with Web Audio support.');
    this.audio = new AudioContext();
    this.audio.resume().catch(() => this.callbacks.audioBlocked());
    const { peer, cursor, captionCursor, captionsAvailable } = await this.request('/api/voice/join', { room });
    if (!this.active) {
      this.request('/api/voice/leave', { peer }).catch(() => {});
      return;
    }
    this.peer = peer;
    this.after = cursor;
    this.captionAfter = captionCursor;
    this.callbacks.captionsAvailable(captionsAvailable);
    this.poll().catch(() => this.callbacks.connectionError());
  }

  playFrame({ sender, audio }) {
    if (this.audio.state !== 'running') {
      this.callbacks.audioBlocked();
      return;
    }
    const bytes = Uint8Array.from(atob(audio), (character) => character.charCodeAt(0));
    const pcm = new DataView(bytes.buffer);
    const buffer = this.audio.createBuffer(1, bytes.length / 2, SAMPLE_RATE);
    const output = buffer.getChannelData(0);
    for (let index = 0; index < output.length; index += 1) {
      output[index] = pcm.getInt16(index * 2, true) / 32768;
    }
    const now = this.audio.currentTime;
    const next = this.playback.get(sender) || 0;
    const scheduled = next > now + .01 ? next : now + .14;
    if (scheduled > now + .6) return;
    const clip = this.audio.createBufferSource();
    clip.buffer = buffer;
    clip.connect(this.audio.destination);
    clip.onended = () => clip.disconnect();
    clip.start(scheduled);
    this.playback.set(sender, scheduled + buffer.duration);
  }

  async poll() {
    try {
      const result = await this.request('/api/voice/poll', {
        peer: this.peer, after: this.after, cameraAfter: this.cameraAfter, captionAfter: this.captionAfter,
      });
      if (!this.active) return;
      this.failedPolls = 0;
      const { peers, frames, cameras, captions, partial } = result;
      this.after = result.cursor;
      this.cameraAfter = result.cameraCursor;
      this.captionAfter = result.captionCursor;
      this.callbacks.participants(peers, this.peer);
      this.callbacks.cameras(cameras);
      this.callbacks.captions(captions, partial);
      for (const id of this.playback.keys()) {
        if (!peers.some((peer) => peer.id === id)) this.playback.delete(id);
      }
      for (const frame of frames) this.playFrame(frame);
    } catch (error) {
      if (!this.active) return;
      if (error.status === 404) {
        this.close();
        this.callbacks.expired(error.message);
        return;
      }
      this.failedPolls += 1;
      this.callbacks.connectionError();
    } finally {
      // While the connection is down, wait twice as long after each try.
      const wait = Math.min(POLL_MS * 2 ** this.failedPolls, LONGEST_WAIT_MS);
      if (this.active) this.timer = setTimeout(() => this.poll(), wait);
    }
  }

  sendFrame(frame) {
    if (!this.active || !this.stream || this.sending >= 3) return;
    const audio = btoa(String.fromCharCode(...new Uint8Array(frame)));
    this.sending += 1;
    this.request('/api/voice/frame', { peer: this.peer, audio })
      .catch(() => { if (this.active) this.callbacks.connectionError(); })
      .finally(() => { this.sending -= 1; });
  }

  async setMicrophone(enabled) {
    if (!enabled) {
      this.stopCapture();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !this.audio.audioWorklet) {
      throw new Error('Microphone access requires a secure browser preview.');
    }
    if (!this.workletLoaded) {
      await this.audio.audioWorklet.addModule('./voice-capture.js');
      this.workletLoaded = true;
    }
    if (!this.active) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    if (!this.active) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    try {
      this.source = this.audio.createMediaStreamSource(stream);
      this.capture = new AudioWorkletNode(this.audio, 'voice-capture', { numberOfOutputs: 0 });
      this.capture.port.onmessage = ({ data }) => this.sendFrame(data);
      this.source.connect(this.capture);
    } catch (error) {
      this.stopCapture();
      throw error;
    }
  }

  stopCapture() {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.source?.disconnect();
    this.capture?.port.close();
    this.source = null;
    this.capture = null;
  }

  async setCamera(enabled) {
    if (!enabled) {
      this.stopCamera();
      await this.request('/api/voice/camera', { peer: this.peer, enabled: false });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires a secure browser preview.');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 5 } },
      audio: false,
    });
    if (!this.active) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.cameraStream = stream;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
      if (!this.active) return;
      const { camera } = await this.request('/api/voice/camera', { peer: this.peer, enabled: true });
      if (!this.active) return;
      this.callbacks.localCamera(video);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      const scale = Math.min(384 / video.videoWidth, 288 / video.videoHeight, 1);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      let sending = false;
      this.cameraTimer = setInterval(async () => {
        if (!this.cameraStream || sending || document.hidden || video.readyState < 2) return;
        sending = true;
        try {
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = await cameraImage(canvas);
          if (!image || this.cameraStream !== stream || document.hidden) return;
          await this.request('/api/voice/photo', { peer: this.peer, camera, image });
        } catch {
          if (this.cameraStream === stream) this.callbacks.connectionError();
        } finally {
          sending = false;
        }
      }, CAMERA_INTERVAL_MS);
    } catch (error) {
      this.stopCamera();
      throw error;
    }
  }

  stopCamera() {
    clearInterval(this.cameraTimer);
    this.cameraStream?.getTracks().forEach((track) => track.stop());
    this.cameraStream = null;
    this.callbacks.localCamera(null);
  }

  playAudio() {
    return this.audio.resume();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    clearTimeout(this.timer);
    this.stopCapture();
    this.stopCamera();
    this.audio?.close().catch(() => {});
    if (this.peer) this.request('/api/voice/leave', { peer: this.peer }, { keepalive: true }).catch(() => {});
  }
}
