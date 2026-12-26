// Copyright (c) 2026 Calvin (Yuchen) Li. All rights reserved. For reading only: see LICENSE.
// A small part of MADE. MADE itself is private and is not in this repository.

// What a session has changed in its git repo since it started: per-file line
// counts for the Changes view, and a file's unified diff on request.
// Paths are relative to the repo root, as git reports them.

import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ChangedFile } from '../core/events.ts';

export interface Changes {
  files: ChangedFile[];
  added: number;
  removed: number;
  truncated?: boolean;
}

export interface FileDiff {
  path: string;
  status: ChangedFile['status'];
  diff: string;
  truncated?: boolean;
}

const MAX_FILES = 300;
const MAX_DIFF_BYTES = 400_000;
const MAX_COUNTED_BYTES = 2_000_000;

function git(root: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.quotepath=off', '-C', root, ...args], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
}

// The repo root, the commit to compare against, and the branch, or undefined
// when the folder isn't in a git repo with at least one commit.
export function gitBase(cwd: string): { root: string; base: string; branch?: string } | undefined {
  try {
    const root = git(cwd, ['rev-parse', '--show-toplevel']).trim();
    const base = git(cwd, ['rev-parse', 'HEAD']).trim();
    const branch = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    return branch && branch !== 'HEAD' ? { root, base, branch } : { root, base };
  } catch {
    return undefined;
  }
}

// A NUL byte in the first 8 KB means binary, as git itself decides.
function isBinary(file: string): boolean {
  const fd = openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(8192);
    const read = readSync(fd, buffer, 0, buffer.length, 0);
    return buffer.subarray(0, read).includes(0);
  } finally {
    closeSync(fd);
  }
}

function lineCount(text: string): number {
  if (!text) return 0;
  const breaks = text.split('\n').length - 1;
  return text.endsWith('\n') ? breaks : breaks + 1;
}

function untrackedFile(root: string, path: string): ChangedFile {
  const file = join(root, path);
  if (statSync(file).size > MAX_COUNTED_BYTES || isBinary(file)) return { path, status: 'A', added: 0, removed: 0, binary: true };
  return { path, status: 'A', added: lineCount(readFileSync(file, 'utf8')), removed: 0 };
}

export function computeChanges(root: string, base: string): Changes {
  const byPath = new Map<string, ChangedFile>();
  const status = git(root, ['diff', '--name-status', '-z', '--no-renames', base]).split('\0');
  for (let i = 0; i + 1 < status.length; i += 2) {
    const code = status[i]?.[0];
    const path = status[i + 1];
    if (!path) continue;
    byPath.set(path, { path, status: code === 'A' ? 'A' : code === 'D' ? 'D' : 'M', added: 0, removed: 0 });
  }
  for (const record of git(root, ['diff', '--numstat', '-z', '--no-renames', base]).split('\0')) {
    const [added, removed, path] = record.split('\t');
    const file = path ? byPath.get(path) : undefined;
    if (!file) continue;
    if (added === '-') file.binary = true;
    else Object.assign(file, { added: Number(added), removed: Number(removed) });
  }
  for (const path of git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) {
    if (path && !byPath.has(path)) byPath.set(path, untrackedFile(root, path));
  }
  const all = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  const files = all.slice(0, MAX_FILES);
  const changes: Changes = {
    files,
    added: all.reduce((n, f) => n + f.added, 0),
    removed: all.reduce((n, f) => n + f.removed, 0),
  };
  if (all.length > MAX_FILES) changes.truncated = true;
  return changes;
}

function capped(path: string, status: ChangedFile['status'], diff: string): FileDiff {
  if (Buffer.byteLength(diff) <= MAX_DIFF_BYTES) return { path, status, diff };
  return { path, status, diff: Buffer.from(diff).subarray(0, MAX_DIFF_BYTES).toString('utf8'), truncated: true };
}

// Only paths in the session's current change list are served.
export function fileDiff(root: string, base: string, path: string, files: ChangedFile[]): FileDiff | undefined {
  const file = files.find((f) => f.path === path);
  if (!file) return undefined;
  if (file.binary) return { path, status: file.status, diff: 'Binary file, so there is no text diff.' };
  const tracked = git(root, ['diff', '--no-renames', base, '--', path]);
  if (tracked) return capped(path, file.status, tracked);
  // A file git doesn't track yet: every line is an addition.
  const lines = readFileSync(join(root, path), 'utf8').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return capped(path, 'A', [`--- /dev/null`, `+++ b/${path}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`), ''].join('\n'));
}
