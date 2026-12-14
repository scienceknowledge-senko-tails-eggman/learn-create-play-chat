'use strict';

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const parentPid = Number.parseInt(process.argv[2] || '', 10);
const targetBundle = process.argv[3] || '';
const sourceBundle = process.argv[4] || '';
const workDir = process.argv[5] || '';

if (!targetBundle.endsWith('.app') || !sourceBundle.endsWith('.app') || !workDir) {
  process.exit(1);
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function waitForExit(attemptsLeft = 150) {
  if (attemptsLeft > 0 && isPidAlive(parentPid)) {
    setTimeout(() => waitForExit(attemptsLeft - 1), 200);
    return;
  }
  swapAndLaunch();
}

function swapAndLaunch() {
  const backupBundle = `${targetBundle}.lcpc-backup`;
  try {
    fs.rmSync(backupBundle, { recursive: true, force: true });
    if (fs.existsSync(targetBundle)) {
      fs.renameSync(targetBundle, backupBundle);
    }
    fs.renameSync(sourceBundle, targetBundle);
    fs.rmSync(backupBundle, { recursive: true, force: true });
    try {
      execFileSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', targetBundle], { timeout: 10_000 });
    } catch {
      // Ignore when quarantine attribute is absent.
    }
    execFileSync('/usr/bin/open', ['-n', targetBundle], { timeout: 15_000 });
  } catch {
    try {
      if (fs.existsSync(backupBundle) && !fs.existsSync(targetBundle)) {
        fs.renameSync(backupBundle, targetBundle);
      }
    } catch {
      // Best-effort rollback.
    }
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // Temp directory cleanup is best-effort.
    }
  }
}

waitForExit();
