/**
 * What it does: Keeps parsing large or incomplete files off the editor thread.
 * Branch: pillar/create
 * Connects to: ./code-compiler.mjs, ./code-debugger.js
 */
import { compileScript, checkPage } from './code-compiler.mjs';

self.onmessage = event => {
  if (event.origin && event.origin !== self.location.origin) return;
  const { language, code, debug } = event.data;
  try {
    self.postMessage(language === 'html' ? checkPage(code) : compileScript(code, debug));
  } catch (error) {
    self.postMessage({ notices: [{ line: error.loc?.line || error.line, text: error.message, error: true }] });
  }
};
