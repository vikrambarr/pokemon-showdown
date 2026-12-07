CREATE TABLE IF NOT EXISTS dexes (
	dexid TEXT PRIMARY KEY,
	ownerid TEXT NOT NULL,
	ownername TEXT NOT NULL,
	name TEXT NOT NULL,
	mod TEXT NOT NULL,
	species JSONB NOT NULL,
	removed JSONB NOT NULL,
	parents JSONB NOT NULL,
	official BOOLEAN NOT NULL,
	visibility TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	effectlists JSONB NOT NULL DEFAULT '{}',
	created BIGINT NOT NULL,
	updated BIGINT NOT NULL
);

ALTER TABLE dexes ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE dexes ADD COLUMN IF NOT EXISTS effectlists JSONB NOT NULL DEFAULT '{}';
ALTER TABLE dexes DROP COLUMN IF EXISTS pool;
ALTER TABLE dexes ADD COLUMN IF NOT EXISTS password TEXT;
UPDATE dexes SET password = replace(gen_random_uuid()::text, '-', '') WHERE visibility = 'private' AND password IS NULL;

CREATE INDEX IF NOT EXISTS dexes_ownerid ON dexes (ownerid);

CREATE TABLE IF NOT EXISTS dex_editors (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE,
	accountid TEXT NOT NULL,
	name TEXT NOT NULL,
	added BIGINT NOT NULL,
	PRIMARY KEY (dexid, accountid)
);

CREATE INDEX IF NOT EXISTS dex_editors_accountid ON dex_editors (accountid);

CREATE TABLE IF NOT EXISTS dex_species (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE,
	speciesid TEXT NOT NULL,
	num INTEGER NOT NULL,
	inheritsfrom TEXT,
	data JSONB NOT NULL,
	learnset JSONB NOT NULL,
	sprites JSONB NOT NULL,
	origin JSONB,
	trackdex TEXT,
	trackid TEXT,
	pinned JSONB,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, speciesid)
);

ALTER TABLE dex_species DROP COLUMN IF EXISTS locked;
ALTER TABLE dex_species ADD COLUMN IF NOT EXISTS pinned JSONB;
CREATE INDEX IF NOT EXISTS dex_species_track ON dex_species (trackdex, trackid);

CREATE TABLE IF NOT EXISTS dex_formats (
	formatid TEXT PRIMARY KEY,
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE,
	data JSONB NOT NULL,
	updated BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS dex_formats_dexid ON dex_formats (dexid);

CREATE TABLE IF NOT EXISTS dex_snapshots (
	hash TEXT PRIMARY KEY,
	dexid TEXT NOT NULL,
	data JSONB NOT NULL,
	created BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS dex_sprites (
	sha TEXT PRIMARY KEY,
	width INTEGER NOT NULL,
	height INTEGER NOT NULL,
	format TEXT NOT NULL,
	data BYTEA NOT NULL,
	created BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS dex_effects (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE,
	effecttable TEXT NOT NULL,
	effectid TEXT NOT NULL,
	num INTEGER NOT NULL,
	inheritsfrom TEXT,
	data JSONB NOT NULL,
	slots JSONB NOT NULL,
	events JSONB NOT NULL,
	sprites JSONB NOT NULL,
	origin JSONB,
	trackdex TEXT,
	trackid TEXT,
	pinned JSONB,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, effecttable, effectid)
);

ALTER TABLE dex_effects DROP COLUMN IF EXISTS locked;
ALTER TABLE dex_effects ADD COLUMN IF NOT EXISTS pinned JSONB;
CREATE INDEX IF NOT EXISTS dex_effects_track ON dex_effects (trackdex, effecttable, trackid);

CREATE TABLE IF NOT EXISTS dex_sprite_uploads (
	uploadid TEXT PRIMARY KEY,
	sha TEXT NOT NULL,
	kind TEXT NOT NULL,
	accountid TEXT NOT NULL,
	uploadername TEXT NOT NULL,
	dexid TEXT NOT NULL,
	dexname TEXT NOT NULL,
	artist TEXT,
	display JSONB NOT NULL,
	created BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS dex_sprite_uploads_sha ON dex_sprite_uploads (sha);
CREATE INDEX IF NOT EXISTS dex_sprite_uploads_accountid ON dex_sprite_uploads (accountid);

CREATE TABLE IF NOT EXISTS dex_layers (
	hash TEXT PRIMARY KEY,
	dexid TEXT NOT NULL,
	data JSONB NOT NULL,
	created BIGINT NOT NULL
);

ALTER TABLE dex_sprite_uploads ADD COLUMN IF NOT EXISTS credited BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS dex_credits (
	uploadid TEXT NOT NULL,
	position INTEGER NOT NULL,
	accountid TEXT,
	name TEXT NOT NULL,
	addedby TEXT NOT NULL,
	added BIGINT NOT NULL,
	PRIMARY KEY (uploadid, position)
);

CREATE INDEX IF NOT EXISTS dex_credits_accountid ON dex_credits (accountid);
CREATE INDEX IF NOT EXISTS dex_credits_addedby ON dex_credits (addedby);

UPDATE dex_formats SET data = (dex_formats.data - 'engine') ||
	jsonb_build_object('mod', 'champions' || substring(dexes.mod FROM 5))
	FROM dexes WHERE dex_formats.dexid = dexes.dexid AND dex_formats.data ? 'engine';
