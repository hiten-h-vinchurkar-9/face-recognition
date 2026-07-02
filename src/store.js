// store.js
// Minimal JSON-file storage for registered users + their embeddings.
// Fine for a demo. For production, swap this for MongoDB / PostgreSQL
// (the rest of the code only calls readAll / findByEmail / add).

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'users.json');

function ensure() {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]');
}

function readAll() {
  ensure();
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8') || '[]');
}

function writeAll(users) {
  ensure();
  fs.writeFileSync(DATA_FILE, JSON.stringify(users, null, 2));
}

function findByEmail(email) {
  return readAll().find((u) => u.email.toLowerCase() === String(email).toLowerCase());
}

function add(user) {
  const users = readAll();
  users.push(user);
  writeAll(users);
  return user;
}

module.exports = { readAll, writeAll, findByEmail, add };
