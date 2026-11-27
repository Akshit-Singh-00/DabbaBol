import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, parseCommand, resolveCustomer, previewChanges, commitChanges, quantities, controlIntent, validState } from '../dist/engine.js';

const today = '2026-11-27';
function proposal(text) {
  return { ...parseCommand(text, today, today), revision: 0 };
}

test('the submitted Hinglish flow clarifies Meera, applies both changes, and preserves total', () => {
  const state = freshState();
  const draft = proposal('Aaj Meera ka ek dabba kam, Arjun ka ek extra');
  assert.equal(draft.actions[0].id, null);
  assert.ok(previewChanges(draft, state).error);
  draft.actions[0].id = resolveCustomer('Shah wali', draft.actions[0].candidates);
  const saved = commitChanges(state, draft, 'turn-1');
  assert.deepEqual(quantities(saved, today), { 'meera-shah': 1, 'meera-rao': 1, 'arjun-das': 2 });
  assert.deepEqual(quantities(saved, '2026-11-28'), { 'meera-shah': 2, 'meera-rao': 1, 'arjun-das': 1 });
  assert.equal(saved.history[0].changes.length, 2);
  assert.deepEqual(state, freshState());
  assert.equal(commitChanges(saved, draft, 'turn-1'), saved);
});

test('Hindi and mixed scripts produce the same proposal', () => {
  const draft = proposal('आज मीरा शाह का एक डब्बा कम और अर्जुन का एक extra');
  assert.equal(previewChanges(draft, freshState()).total, 4);
  assert.equal(draft.actions[1].id, 'arjun-das');
});

test('spoken correction replaces the first operation', () => {
  const draft = proposal('Meera Shah ke do cancel arre Meera Shah ka ek cancel');
  assert.equal(draft.actions.length, 1);
  assert.equal(previewChanges(draft, freshState()).changes[0].after, 1);
});

test('a missing quantity and an unknown customer prevent a partial commit', () => {
  assert.ok(previewChanges(proposal('Meera Shah ka ek kam Arjun ka extra'), freshState()).error);
  assert.ok(proposal('Arjun ka ek extra aur Rahul ka extra').error);
  assert.ok(proposal('Rahul ka ek extra Arjun ka ek extra').error);
});

test('negative counts and out of scope meals are rejected', () => {
  assert.ok(previewChanges(proposal('Arjun ke do kam'), freshState()).error);
  assert.ok(proposal('Arjun dinner ek extra').error);
  assert.ok(proposal('Aaj aur kal Arjun ek extra').error);
});

test('a conflicting save fails and stored records validate', () => {
  const state = freshState();
  const draft = proposal('Arjun ka ek extra');
  const saved = commitChanges(state, draft, 'first');
  assert.throws(() => commitChanges(saved, draft, 'second'), /another tab/);
  assert.equal(validState(saved), true);
  saved.days[today]['arjun-das'] = -1;
  assert.equal(validState(saved), false);
});

test('set quantities and tomorrow resolve without cumulative additions', () => {
  const draft = proposal('Kal Meera Shah ke sirf do dabbe aur Arjun ke sirf ३ dabbe');
  assert.equal(draft.date, '2026-11-28');
  assert.equal(draft.actions[0].operation, 'set');
  assert.equal(previewChanges(draft, freshState()).total, 6);
  assert.equal(controlIntent('Haan!'), 'confirm');
  assert.equal(controlIntent('रहने दो'), 'cancel');
});
