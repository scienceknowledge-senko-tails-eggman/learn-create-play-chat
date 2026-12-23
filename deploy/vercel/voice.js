/*
 * Chat Pillar — Live voice and camera rooms
 * What it does: Connects people in a voice room, with microphone, camera and captions.
 * Branch: pillar/chat (merges to main)
 * Connects to: pillars/chat/voice.js, community/hosted_voice.py
 */
import { Room, RoomEvent, Track } from 'livekit-client';
import { appLanguage } from '../../pillars/shared/i18n.js';

const captionTopic = 'lcpc-caption';
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export class VoiceRoom {
  constructor(request, callbacks) {
    this.request = request;
    this.callbacks = callbacks;
    this.room = new Room({ adaptiveStream: true, dynacast: true });
    this.media = new Map();
    this.active = true;
    this.shareCaptions = false;
    this.microphoneOn = false;
  }

  async join(roomId) {
    const { url, token } = await this.request('/api/voice/token', { room: roomId });
    if (!this.active) return;
    this.room
      .on(RoomEvent.ParticipantConnected, () => this.updatePeople())
      .on(RoomEvent.ParticipantDisconnected, () => this.updatePeople())
      .on(RoomEvent.ParticipantNameChanged, () => this.updatePeople())
      .on(RoomEvent.TrackSubscribed, (track, _publication, person) => this.attach(track, person))
      .on(RoomEvent.TrackUnsubscribed, track => this.detach(track))
      .on(RoomEvent.TrackMuted, () => this.updateCameras())
      .on(RoomEvent.TrackUnmuted, () => this.updateCameras())
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (!this.room.canPlaybackAudio) this.callbacks.audioBlocked();
      })
      .on(RoomEvent.Reconnecting, () => this.callbacks.connectionError())
      .on(RoomEvent.Disconnected, () => {
        if (this.active) this.callbacks.expired('Your voice session ended. Join again to reconnect.');
      })
      .on(RoomEvent.DataReceived, (bytes, person, _kind, topic) => {
        if (topic !== captionTopic || !person || bytes.length > 1600) return;
        this.showCaption(person, new TextDecoder().decode(bytes));
      });
    let deadline;
    try {
      await Promise.race([
        this.room.connect(url, token),
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error(
            'The voice connection timed out. Try rejoining, or use the room’s text chat.'
          )), 25000);
        }),
      ]);
    } finally {
      clearTimeout(deadline);
    }
    if (!this.active) {
      await this.room.disconnect();
      return;
    }
    this.updatePeople();
    this.callbacks.captionsAvailable(true, Boolean(SpeechRecognition));
  }

  updatePeople() {
    const self = this.room.localParticipant;
    const people = [self, ...this.room.remoteParticipants.values()].map(person => ({
      id: person.identity, name: person.name || 'Guest',
    }));
    this.callbacks.participants(people, self.identity);
    this.updateCameras();
  }

  attach(track, person) {
    if (track.kind !== Track.Kind.Audio && track.source !== Track.Source.Camera) return;
    const element = track.attach();
    if (track.kind === Track.Kind.Audio) {
      element.hidden = true;
      document.body.append(element);
    } else {
      element.muted = true;
      element.playsInline = true;
    }
    this.media.set(track, { element, person });
    this.updateCameras();
  }

  detach(track) {
    const media = this.media.get(track);
    if (media) {
      track.detach(media.element);
      media.element.remove();
      this.media.delete(track);
      this.updateCameras();
    }
  }

  updateCameras() {
    const cameras = [];
    for (const [track, { element, person }] of this.media) {
      if (track.kind === Track.Kind.Video && !track.isMuted) {
        cameras.push({ id: person.identity, name: person.name || 'Guest', video: element });
      }
    }
    this.callbacks.cameras(cameras);
  }

  async setMicrophone(enabled) {
    await this.room.localParticipant.setMicrophoneEnabled(enabled);
    if (!this.active) return;
    this.microphoneOn = enabled;
    if (enabled) this.startCaptions();
    else this.stopCaptions();
  }

  setCaptionSharing(enabled) {
    this.shareCaptions = enabled;
    if (enabled) this.startCaptions();
    else this.stopCaptions();
  }

  showCaption(person, words) {
    const text = words.trim().slice(0, 350);
    if (text) this.callbacks.captions([{ name: person.name || 'Guest', text }], []);
  }

  startCaptions() {
    if (!this.shareCaptions || !this.microphoneOn || !this.active || !SpeechRecognition || this.recognition) return;
    const recognition = new SpeechRecognition();
    this.recognition = recognition;
    recognition.lang = appLanguage;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      const person = this.room.localParticipant;
      for (const result of Array.from(event.results).slice(event.resultIndex)) {
        if (!result.isFinal || !this.shareCaptions || !this.microphoneOn) continue;
        const words = result[0].transcript.trim().slice(0, 350);
        if (!words) continue;
        this.showCaption(person, words);
        person.publishData(new TextEncoder().encode(words), { reliable: true, topic: captionTopic }).catch(() => {});
      }
    };
    recognition.onerror = ({ error }) => {
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(error)) {
        this.stopCaptions();
      }
    };
    recognition.onend = () => {
      if (this.recognition !== recognition) return;
      this.recognition = null;
      if (this.shareCaptions && this.microphoneOn && this.active) {
        this.captionTimer = setTimeout(() => this.startCaptions(), 750);
      }
    };
    try {
      recognition.start();
    } catch {
      this.recognition = null;
    }
  }

  stopCaptions() {
    clearTimeout(this.captionTimer);
    const recognition = this.recognition;
    this.recognition = null;
    recognition?.abort();
  }

  async setCamera(enabled) {
    this.localCameraTrack?.detach(this.localVideo);
    this.localCameraTrack = null;
    this.localVideo = null;
    this.callbacks.localCamera(null);
    const publication = await this.room.localParticipant.setCameraEnabled(enabled);
    if (!enabled || !this.active || !publication?.track) return;
    this.localCameraTrack = publication.track;
    this.localVideo = this.localCameraTrack.attach();
    this.localVideo.muted = true;
    this.localVideo.playsInline = true;
    this.callbacks.localCamera(this.localVideo);
  }

  playAudio() {
    return this.room.startAudio();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.stopCaptions();
    this.localCameraTrack?.detach(this.localVideo);
    for (const track of this.media.keys()) this.detach(track);
    this.room.disconnect().catch(() => {});
  }
}
