// Copyright (c) 2026 Calvin (Yuchen) Li. All rights reserved. For reading only: see LICENSE.
// A small part of MADE. MADE itself is private and is not in this repository.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { route, type RouteInput } from '../src/overseer/routing.ts';
import { RuleStore } from '../src/overseer/rules.ts';
import type { Ask } from '../src/sessions/decisions.ts';

const made: string[] = [];

after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

// An agent's worktree in a new temp folder, and a rules file beside it with the edit rule on.
function scene(): { wt: string; rules: RuleStore } {
  const tmp = realpathSync.native(mkdtempSync(join(tmpdir(), 'made-routing-')));
  made.push(tmp);
  const wt = join(tmp, 'wt');
  mkdirSync(wt);
  return { wt, rules: new RuleStore(join(tmp, 'rules.json')) };
}

// A card from an agent working in its worktree `wt`, in the project /p, with the overseer ready.
function from(wt: string, change: Partial<RouteInput> = {}): RouteInput {
  return { isOverseer: false, overseerReady: true, project: '/p', worktree: wt, cwd: wt, ...change };
}

function deep(): unknown {
  let value: unknown = [];
  for (let i = 0; i < 100_000; i += 1) value = [value];
  return value;
}

const command = (text: string): Ask => ({ agentId: 'main', tool: 'Bash', input: { command: text, description: 'Run it' } });
const edit = (wt: string, path = 'src/total.ts'): Ask => ({ agentId: 'main', tool: 'Write', input: { file_path: join(wt, path), content: 'x' } });
const QUESTIONS = [{ question: 'Which rounding mode?', header: 'Rounding', options: [{ label: 'Half-even' }, { label: 'Half-up' }], multiSelect: false }];
const question: Ask = { agentId: 'main', tool: 'AskUserQuestion', input: { questions: QUESTIONS }, kind: 'question', questions: QUESTIONS };
const plan: Ask = { agentId: 'main', tool: 'ExitPlanMode', input: { plan: '# Plan\n1. Round once' }, kind: 'plan', plan: '# Plan\n1. Round once' };

const TO_USER = { to: 'user' };
const TO_OVERSEER = { to: 'overseer' };
const BY_EDIT_RULE = { to: 'rule', reply: { decision: 'allow' }, reason: 'An edit inside its own worktree' };

test('a card from the overseer itself always goes to you', () => {
  const { wt, rules } = scene();
  rules.add('/p', 'Bash', { command: 'npm test' });
  for (const ask of [command('npm test'), edit(wt), question]) {
    assert.notDeepEqual(route(from(wt), ask, rules), TO_USER, `from an agent, ${ask.tool} would not come to you`);
    assert.deepEqual(route(from(wt, { isOverseer: true }), ask, rules), TO_USER, ask.tool);
  }
});

test('a remembered command is settled by the rule', () => {
  const { wt, rules } = scene();
  rules.add('/p', 'Bash', { command: 'npm test' });
  assert.deepEqual(route(from(wt), command('npm test'), rules), { to: 'rule', reply: { decision: 'allow' }, reason: 'Your rule: npm test' });
  assert.deepEqual(route(from(wt), command('npm run build'), rules), TO_USER, 'a command with no rule comes to you, never to the overseer');
  assert.deepEqual(route(from(wt, { project: '/q' }), command('npm test'), rules), TO_USER, 'a rule is for its own project');
});

test('a worktree edit is settled by the edit rule, unless the rule is off', () => {
  const { wt, rules } = scene();
  assert.deepEqual(route(from(wt), edit(wt), rules), BY_EDIT_RULE);
  assert.deepEqual(route(from(wt), edit(wt, '.claude/settings.json'), rules), TO_USER, 'never in a protected path');
  rules.setEditRule(false);
  assert.deepEqual(route(from(wt), edit(wt), rules), TO_OVERSEER, 'with the rule off, the overseer may allow it');
  assert.deepEqual(route(from(wt, { overseerReady: false }), edit(wt), rules), TO_USER);
});

test('with no worktree, an edit goes to you', () => {
  const { wt, rules } = scene();
  assert.deepEqual(route(from(wt, { worktree: undefined }), edit(wt), rules), TO_USER);
});

test('a question goes to the overseer when it is ready, otherwise to you', () => {
  const { wt, rules } = scene();
  assert.deepEqual(route(from(wt), question, rules), TO_OVERSEER);
  assert.deepEqual(route(from(wt, { worktree: undefined }), question, rules), TO_OVERSEER, 'a question needs no worktree');
  assert.deepEqual(route(from(wt, { overseerReady: false }), question, rules), TO_USER);
});

test('a plan, a web fetch, an edit outside the worktree or a command with no rule goes to you', () => {
  const { wt, rules } = scene();
  const others: Ask[] = [plan, { agentId: 'main', tool: 'WebFetch', input: { url: 'https://example.com' } }, edit(wt, '../outside.ts'), command('npm test')];
  for (const ask of others) assert.deepEqual(route(from(wt), ask, rules), TO_USER, ask.tool);
});

test('a rule settles only a permission request, never a question or a plan', () => {
  const { wt, rules } = scene();
  rules.add('/p', question.tool, question.input);
  rules.add('/p', plan.tool, plan.input);
  assert.deepEqual(route(from(wt), { ...plan, kind: 'permission' }, rules), { to: 'rule', reply: { decision: 'allow' }, reason: 'Your rule: ExitPlanMode' }, 'the rule matches its input');
  assert.deepEqual(route(from(wt), question, rules), TO_OVERSEER);
  assert.deepEqual(route(from(wt), plan, rules), TO_USER);
});

test('a request too deep to compare with the rules goes on to the next step', () => {
  const { wt, rules } = scene();
  const fetch: Ask = { agentId: 'main', tool: 'WebFetch', input: { url: 'https://example.com', extra: deep() } };
  const write: Ask = { agentId: 'main', tool: 'Write', input: { file_path: join(wt, 'a.ts'), content: deep() } };
  for (const ask of [fetch, write]) assert.throws(() => rules.match('/p', ask.tool, ask.input), RangeError, `${ask.tool}: the rules cannot read it`);
  assert.deepEqual(route(from(wt), fetch, rules), TO_USER, 'never an allow');
  assert.deepEqual(route(from(wt), write, rules), BY_EDIT_RULE, 'the edit rule still applies');
});

test('with no project, no rule applies', () => {
  const { wt, rules } = scene();
  rules.add('/p', 'Bash', { command: 'npm test' });
  rules.add('', 'Bash', { command: 'npm test' });
  assert.deepEqual(route(from(wt, { project: undefined }), command('npm test'), rules), TO_USER);
});

// Bypass permissions runs everything without a card, so a word from the overseer would
// act at once. Only the user answers such an agent's cards; your rules still apply.
test("a Bypass agent's card goes to you, never to the overseer", () => {
  const { wt, rules } = scene();
  const bypass = from(wt, { mode: 'bypassPermissions' });
  assert.deepEqual(route(bypass, question, rules), TO_USER);
  assert.deepEqual(route(bypass, command('npm test'), rules), TO_USER);
  assert.deepEqual(route(bypass, edit(wt), rules), BY_EDIT_RULE);
  assert.deepEqual(route(from(wt, { mode: 'auto' }), question, rules), TO_OVERSEER);
});
