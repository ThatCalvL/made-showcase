// Copyright (c) 2026 Calvin (Yuchen) Li. All rights reserved. For reading only: see LICENSE.
// A small part of MADE. MADE itself is private and is not in this repository.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { computeChanges, fileDiff, gitBase } from '../src/sessions/changes.ts';

function repo(): string {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'made-changes-')));
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'total.ts'), 'const a = 1;\nconst b = 2;\nexport { a, b };\n');
  writeFileSync(join(dir, 'old.txt'), 'remove me\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@made.invalid', ...args], { cwd, stdio: 'ignore' });
}

test('reports edits, new files and deletions since the session started, with line counts', () => {
  const dir = repo();
  const start = gitBase(dir);
  assert.ok(start);
  writeFileSync(join(dir, 'total.ts'), 'const a = 1;\nconst b = 3;\nconst c = 4;\nexport { a, b, c };\n');
  writeFileSync(join(dir, 'new.ts'), 'one\ntwo\n');
  rmSync(join(dir, 'old.txt'));
  const changes = computeChanges(start.root, start.base);
  assert.deepEqual(changes.files, [
    { path: 'new.ts', status: 'A', added: 2, removed: 0 },
    { path: 'old.txt', status: 'D', added: 0, removed: 1 },
    { path: 'total.ts', status: 'M', added: 3, removed: 2 },
  ]);
  assert.deepEqual({ added: changes.added, removed: changes.removed }, { added: 5, removed: 3 });
});

test('changes the agent committed still count against where the session started', () => {
  const dir = repo();
  const start = gitBase(dir)!;
  writeFileSync(join(dir, 'total.ts'), 'const a = 1;\n');
  git(dir, 'commit', '-q', '-am', 'agent commit');
  assert.deepEqual(computeChanges(start.root, start.base).files, [{ path: 'total.ts', status: 'M', added: 0, removed: 2 }]);
});

test('a binary file is marked binary instead of counted', () => {
  const dir = repo();
  const start = gitBase(dir)!;
  writeFileSync(join(dir, 'logo.bin'), Buffer.from([0x89, 0x50, 0x00, 0x01, 0x02]));
  assert.deepEqual(computeChanges(start.root, start.base).files, [{ path: 'logo.bin', status: 'A', added: 0, removed: 0, binary: true }]);
});

test("serves a changed file's diff, and nothing outside the changes", () => {
  const dir = repo();
  const start = gitBase(dir)!;
  writeFileSync(join(dir, 'total.ts'), 'const a = 1;\nconst b = 3;\nexport { a, b };\n');
  writeFileSync(join(dir, 'new.ts'), 'hello\n');
  const { files } = computeChanges(start.root, start.base);
  const edited = fileDiff(start.root, start.base, 'total.ts', files);
  assert.equal(edited?.status, 'M');
  assert.match(edited?.diff ?? '', /^-const b = 2;$/m);
  assert.match(edited?.diff ?? '', /^\+const b = 3;$/m);
  const added = fileDiff(start.root, start.base, 'new.ts', files);
  assert.match(added?.diff ?? '', /^\+hello$/m);
  assert.equal(fileDiff(start.root, start.base, '../outside.txt', files), undefined);
  assert.equal(fileDiff(start.root, start.base, 'old.txt', files), undefined, 'an unchanged file is not served');
});

test('a folder that is not a git repo has nothing to track', () => {
  assert.equal(gitBase(realpathSync.native(mkdtempSync(join(tmpdir(), 'made-plain-')))), undefined);
});
