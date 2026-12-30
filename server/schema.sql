CREATE SCHEMA IF NOT EXISTS wall24;
CREATE TABLE IF NOT EXISTS wall24.users(
 id text PRIMARY KEY, email text NOT NULL UNIQUE, hash text NOT NULL,
 created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wall24.sessions(
 token text PRIMARY KEY, uid text NOT NULL REFERENCES wall24.users ON DELETE CASCADE,
 expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON wall24.sessions(expires);
CREATE TABLE IF NOT EXISTS wall24.sets(
 id text PRIMARY KEY, title text NOT NULL, category text NOT NULL, mood text NOT NULL,
 color text NOT NULL, position text NOT NULL, tags text NOT NULL, assets jsonb NOT NULL,
 sample boolean NOT NULL DEFAULT false, hero text, featured boolean NOT NULL DEFAULT false,
 downloads integer NOT NULL DEFAULT 0, created timestamptz NOT NULL DEFAULT now(),
 CHECK (jsonb_typeof(assets)='object' AND assets ?& ARRAY['desktop','laptop','mobile']
 AND jsonb_typeof(assets->'desktop')='object' AND jsonb_typeof(assets->'laptop')='object'
 AND jsonb_typeof(assets->'mobile')='object' AND (assets - ARRAY['desktop','laptop','mobile'])='{}'::jsonb)
);
CREATE TABLE IF NOT EXISTS wall24.likes(
 uid text REFERENCES wall24.users ON DELETE CASCADE,
 sid text REFERENCES wall24.sets ON DELETE CASCADE,
 folder text NOT NULL DEFAULT '', created timestamptz DEFAULT now(),
 PRIMARY KEY(uid,sid)
);
CREATE TABLE IF NOT EXISTS wall24.history(
 uid text REFERENCES wall24.users ON DELETE CASCADE,
 sid text REFERENCES wall24.sets ON DELETE CASCADE,
 device text NOT NULL, created timestamptz DEFAULT now(), PRIMARY KEY(uid,sid,device)
);
CREATE TABLE IF NOT EXISTS wall24.config(
 id int PRIMARY KEY CHECK(id=1), paused boolean NOT NULL DEFAULT false, seeded boolean NOT NULL DEFAULT false
);
INSERT INTO wall24.config(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS wall24.usage(
 cycle text PRIMARY KEY, reads bigint NOT NULL DEFAULT 0, writes bigint NOT NULL DEFAULT 0
);
-- Reserve space before PUTs. Incomplete uploads and deferred removals are retried.
CREATE TABLE IF NOT EXISTS wall24.storage(
 id text PRIMARY KEY, keys jsonb NOT NULL, bytes bigint NOT NULL CHECK(bytes>0),
 state text NOT NULL CHECK(state IN ('staging','live','deleting')),
 changed timestamptz NOT NULL DEFAULT now()
);
