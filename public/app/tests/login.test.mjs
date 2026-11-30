import test from 'node:test';
import assert from 'node:assert/strict';
import { loginWithPassword } from '../login.js';

function fixture({ accepted = 'vault-user', status = 200, rejectFirstToken = false } = {}) {
    const attempts = [];
    let token = 0;
    const fetch = async (path, options) => {
        if (path === '/csrf-token') {
            token += 1;
            if (rejectFirstToken && token === 1) return new Response(null, { status: 403 });
            return Response.json({ token: String(token) });
        }
        assert.equal(options.headers['X-CSRF-Token'], String(token));
        assert.notEqual(path, '/api/users/logout', 'a pending sign-in must preserve the current session');
        const credentials = JSON.parse(options.body);
        attempts.push([path, credentials]);
        return Response.json({ handle: accepted }, { status });
    };
    return { fetch, attempts, tokens: () => token };
}

test('sign-in sends the existing username and password to the native endpoint', async () => {
    const { fetch, attempts } = fixture();
    await loginWithPassword('vault-user', 'fixture-password', fetch);
    assert.deepEqual(attempts, [['/api/users/login', { handle: 'vault-user', password: 'fixture-password' }]]);
});

test('credential rejection and rate limiting never trigger a second login attempt', async () => {
    const wrong = fixture({ status: 403 });
    await assert.rejects(loginWithPassword('vault-user', 'wrong', wrong.fetch), /用户名或密码有误/);
    assert.equal(wrong.attempts.length, 1);
    const limited = fixture({ status: 429 });
    await assert.rejects(loginWithPassword('vault-user', 'limited', limited.fetch), /尝试次数过多/);
    assert.equal(limited.attempts.length, 1);
    const mismatch = fixture({ accepted: 'unrelated' });
    await assert.rejects(loginWithPassword('vault-user', 'fixture', mismatch.fetch), /无法进入该账号/);
});

test('sign-in refreshes an invalidated CSRF cookie before submitting credentials', async () => {
    const session = fixture({ rejectFirstToken: true });
    await loginWithPassword('vault-user', 'fixture-password', session.fetch);
    assert.deepEqual(session.attempts.map(([path]) => path), ['/api/users/login']);
    assert.equal(session.tokens(), 2);
});
