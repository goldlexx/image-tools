import test from 'node:test';
import assert from 'node:assert/strict';
import { referrerOrigin } from '../src/core/referrer.ts';
test('only HTTP origins are eligible for initial referrer attribution', () => {
  for (const value of ['', '/private', 'file:///secret.pdf', 'about:blank', 'data:text/plain,secret']) {
    assert.equal(referrerOrigin(value), '');
  }
  assert.equal(referrerOrigin('https://user:password@source.test:8443/share/private.pdf?token=example#part'), 'https://source.test:8443');
  assert.equal(referrerOrigin('http://source.test/path'), 'http://source.test');
});
