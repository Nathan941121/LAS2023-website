CREATE TABLE IF NOT EXISTS shows (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, subtitle TEXT NOT NULL, description TEXT NOT NULL,
 start INTEGER NOT NULL, opened INTEGER NOT NULL DEFAULT 0, policy TEXT NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO shows(id,title,subtitle,description,start)
VALUES('newyear','새해, 세해','LAS2023 3주년 기념 신년음악회','성악 앙상블 〈클래식, 오월〉의 두 소프라노와 피아노가 모차르트, 슈만, 포레, 라흐마니노프의 작품을 들려드립니다.',0);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, concert TEXT NOT NULL REFERENCES shows(id), name TEXT NOT NULL, phone TEXT NOT NULL,
 seats TEXT NOT NULL, amount INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN('holding','applying','review','paid','refunding','cancelled','expired')),
 mode TEXT NOT NULL, payment TEXT UNIQUE, ticket TEXT UNIQUE NOT NULL, paid_at INTEGER, cancel_request INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS by_guest ON orders(name,phone);
CREATE INDEX IF NOT EXISTS by_status ON orders(concert,status,expires);
CREATE TABLE IF NOT EXISTS seats (
 concert TEXT NOT NULL REFERENCES shows(id), seat TEXT NOT NULL, booking TEXT REFERENCES orders(id), PRIMARY KEY(concert,seat)
);
CREATE TABLE IF NOT EXISTS notices (
 booking TEXT NOT NULL REFERENCES orders(id), kind TEXT CHECK(kind IN('receipt','reminder')),
 due INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued', ref TEXT, PRIMARY KEY(booking,kind)
);
CREATE INDEX IF NOT EXISTS pending ON notices(state,due);
CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, until INTEGER NOT NULL, n INTEGER NOT NULL);
