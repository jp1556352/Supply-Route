/* Device-local player profiles. No password or encryption key is stored. */
(function () {
  'use strict';
  const prefix = 'supply-route:profile:v1:';
  const encoder = new TextEncoder();
  const encode = bytes => btoa(Array.from(new Uint8Array(bytes), b => String.fromCharCode(b)).join(''));
  const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  function username(value) {
    const name = String(value || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,24}$/.test(name)) throw new Error('Use 3–24 letters, numbers, underscores or hyphens.');
    return name;
  }
  function checkPassword(password) {
    if (typeof password !== 'string' || password.length < 8 || password.length > 128)
      throw new Error('Use a passphrase between 8 and 128 characters.');
  }
  async function derive(password, salt) {
    if (!window.crypto || !window.crypto.subtle) throw new Error('Local profiles require a secure browser context.');
    const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function save(session, snapshot) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv,
      additionalData: encoder.encode(session.name) }, session.key, encoder.encode(snapshot));
    localStorage.setItem(prefix + session.name, JSON.stringify({
      salt: encode(session.salt), iv: encode(iv), ciphertext: encode(ciphertext)
    }));
  }
  async function create(name, password, snapshot) {
    name = username(name); checkPassword(password);
    if (localStorage.getItem(prefix + name)) throw new Error('That local profile already exists.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await derive(password, salt);
    const session = { name, salt, key };
    await save(session, snapshot);
    return session;
  }
  async function signIn(name, password) {
    name = username(name); checkPassword(password);
    const stored = localStorage.getItem(prefix + name);
    if (!stored) throw new Error('Profile or passphrase not recognised on this device.');
    try {
      const entry = JSON.parse(stored);
      const salt = decode(entry.salt);
      const key = await derive(password, salt);
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(entry.iv),
        additionalData: encoder.encode(name) }, key, decode(entry.ciphertext));
      return { session: { name, salt, key }, snapshot: new TextDecoder().decode(plaintext) };
    } catch {
      throw new Error('Profile or passphrase not recognised on this device.');
    }
  }
  window.SupplyRouteAccounts = { create, signIn, save };
})();
