import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertLocalTarget } from './local-target.ts';

const allowed = [
  'http://localhost:3300',
  'http://127.0.0.1:3300',
  'http://[::1]:3300',
  'http://gitea:3300',
];

const rejected = [
  'https://gitea.com',
  'http://gitea.com',
  'http://localhost.example.com',
  'http://localhost@example.com',
  'http://127.0.0.1.example.com',
  'http://192.168.0.10:3300',
  'https://localhost:3300',
  'file:///etc/passwd',
  'localhost:3300',
  '',
];

for (const url of allowed) {
  test(`accepts ${url}`, () => {
    assert.equal(assertLocalTarget(url).origin, url);
  });
}

for (const url of rejected) {
  test(`rejects "${url}"`, () => {
    assert.throws(() => assertLocalTarget(url), /Refusing to run|not a valid URL/);
  });
}
