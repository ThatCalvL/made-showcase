// Copyright (c) 2026 Calvin (Yuchen) Li. All rights reserved. For reading only: see LICENSE.
// A small part of MADE. MADE itself is private and is not in this repository.

// Who settles a card: a rule at once, then the overseer within its limits, then
// the user. A card from the overseer's own session always goes to the user, and so
// does one from an agent in Bypass permissions past your rules: that agent acts on any
// answer at once. A step that can't judge a card passes it on to the next step, never allows it.

import type { Ask, Reply } from '../sessions/decisions.ts';
import { editInWorktree, overseerMayAllow } from './limits.ts';
import type { Rule, RuleStore } from './rules.ts';

export const OVERSEER_WINDOW_MS = 60_000;

export interface RouteInput {
  isOverseer: boolean;
  overseerReady: boolean;
  project?: string;
  worktree?: string;
  cwd: string;
  mode?: string;
}

export type Route = { to: 'rule'; reply: Reply; reason: string } | { to: 'overseer' } | { to: 'user' };

// Input nested too deep for the rules to read throws; that counts as no rule.
function userRule(rules: RuleStore, project: string, ask: Ask): Rule | undefined {
  try {
    return rules.match(project, ask.tool, ask.input);
  } catch {
    return undefined;
  }
}

export function route(input: RouteInput, ask: Ask, rules: RuleStore): Route {
  if (input.isOverseer) return { to: 'user' };
  const kind = ask.kind ?? 'permission';
  // Rules are made from permission cards only, and a rule's allow carries no
  // answers, so a question or a plan never goes to one.
  if (kind === 'permission') {
    const rule = input.project === undefined ? undefined : userRule(rules, input.project, ask);
    if (rule) return { to: 'rule', reply: { decision: 'allow' }, reason: `Your rule: ${rule.label}` };
    if (rules.editRule && editInWorktree(input.worktree, ask.tool, ask.input, input.cwd)) {
      return { to: 'rule', reply: { decision: 'allow' }, reason: 'An edit inside its own worktree' };
    }
  }
  if (input.mode === 'bypassPermissions') return { to: 'user' };
  if (input.overseerReady && overseerMayAllow(kind, input.worktree, ask.tool, ask.input, input.cwd)) return { to: 'overseer' };
  return { to: 'user' };
}
