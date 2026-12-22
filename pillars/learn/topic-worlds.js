/*
 * Learn Pillar — Topic world list
 * What it does: Links each of the 14 topics to its living 3D place and its first art style.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./worlds-science.js, ./worlds-people.js, ./worlds-access.js, ./learn-stage.js, ../create/studio-layers.js
 */
import { engineeringWorld, farmingWorld, mathWorld, roboticsWorld, scienceWorld, technologyWorld } from './worlds-science.js';
import { adhdWorld, autismWorld, educationWorld, healthcareWorld, philosophyWorld } from './worlds-people.js';
import { colorVisionWorld, hearingAccessWorld, visionAccessWorld } from './worlds-access.js';

export const TOPIC_WORLDS = {
  technology: { build: technologyWorld, style: 'pixel', name: 'Drone city' },
  robotics: { build: roboticsWorld, style: 'natural', name: 'Mars rover' },
  engineering: { build: engineeringWorld, style: 'cartoon', name: 'Canyon bridge' },
  math: { build: mathWorld, style: 'painting', name: 'Potion island' },
  science: { build: scienceWorld, style: 'natural', name: 'Ice valley' },
  farming: { build: farmingWorld, style: 'natural', name: 'Sunny farm' },
  autism: { build: autismWorld, style: 'dream', name: 'Aurora garden' },
  adhd: { build: adhdWorld, style: 'retro', name: 'Neon mountain' },
  healthcare: { build: healthcareWorld, style: 'cartoon', name: 'Hillside clinic' },
  philosophy: { build: philosophyWorld, style: 'natural', name: 'Cloud temple' },
  education: { build: educationWorld, style: 'natural', name: 'Lantern garden' },
  'color-vision': { build: colorVisionWorld, style: 'natural', name: 'Crystal market' },
  'hearing-access': { build: hearingAccessWorld, style: 'neon', name: 'Harbour show' },
  'vision-access': { build: visionAccessWorld, style: 'sketch', name: 'Foggy lighthouse' },
};

export const worldMaker = (id, level = 'easy') => (renderer) => (TOPIC_WORLDS[id] || TOPIC_WORLDS.technology).build(renderer, level);
