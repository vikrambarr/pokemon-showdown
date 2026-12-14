CREATE TABLE dex_info (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);

INSERT INTO dex_info VALUES ('version', '8');

CREATE SEQUENCE dex_ids;

CREATE TABLE dexes (
	dexid TEXT PRIMARY KEY,
	ownerid TEXT NOT NULL,
	ownername TEXT NOT NULL,
	name TEXT NOT NULL,
	mod TEXT NOT NULL,
	species JSONB NOT NULL,
	removed JSONB NOT NULL,
	official BOOLEAN NOT NULL,
	unlimited BOOLEAN NOT NULL DEFAULT false,
	visibility TEXT NOT NULL,
	password TEXT,
	description TEXT NOT NULL DEFAULT '',
	effectlists JSONB NOT NULL DEFAULT '{}',
	created BIGINT NOT NULL,
	updated BIGINT NOT NULL
);

CREATE INDEX dexes_ownerid ON dexes (ownerid);

CREATE TABLE dex_parents (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	position INTEGER NOT NULL,
	parentid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE RESTRICT ON UPDATE CASCADE,
	PRIMARY KEY (dexid, position)
);

CREATE INDEX dex_parents_parentid ON dex_parents (parentid);

CREATE TABLE dex_editors (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	accountid TEXT NOT NULL,
	name TEXT NOT NULL,
	added BIGINT NOT NULL,
	PRIMARY KEY (dexid, accountid)
);

CREATE INDEX dex_editors_accountid ON dex_editors (accountid);

CREATE TABLE dex_species (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	speciesid TEXT NOT NULL,
	num INTEGER NOT NULL,
	inheritsfrom TEXT,
	data JSONB NOT NULL,
	learnset JSONB NOT NULL,
	sprites JSONB NOT NULL,
	origin JSONB,
	origindex TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE,
	trackdex TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE,
	trackid TEXT,
	pinned JSONB,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, speciesid)
);

CREATE INDEX dex_species_track ON dex_species (trackdex, trackid);

CREATE TABLE dex_formats (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	formatid TEXT NOT NULL,
	data JSONB NOT NULL,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, formatid)
);

CREATE TABLE dex_randbats (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	gametype TEXT NOT NULL,
	speciesid TEXT NOT NULL,
	sets JSONB NOT NULL,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, gametype, speciesid)
);

CREATE TABLE dex_effects (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	effecttable TEXT NOT NULL,
	effectid TEXT NOT NULL,
	num INTEGER NOT NULL,
	inheritsfrom TEXT,
	data JSONB NOT NULL,
	slots JSONB NOT NULL,
	events JSONB NOT NULL,
	sprites JSONB NOT NULL,
	origin JSONB,
	origindex TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE,
	trackdex TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE,
	trackid TEXT,
	pinned JSONB,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, effecttable, effectid)
);

CREATE INDEX dex_effects_track ON dex_effects (trackdex, effecttable, trackid);

CREATE TABLE dex_sprites (
	sha TEXT PRIMARY KEY,
	width INTEGER NOT NULL,
	height INTEGER NOT NULL,
	format TEXT NOT NULL,
	bytes INTEGER NOT NULL,
	created BIGINT NOT NULL
);

CREATE TABLE dex_sprite_uploads (
	uploadid TEXT PRIMARY KEY,
	sha TEXT NOT NULL,
	kind TEXT NOT NULL,
	accountid TEXT NOT NULL,
	uploadername TEXT NOT NULL,
	dexid TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE,
	dexname TEXT NOT NULL,
	artist TEXT,
	display JSONB NOT NULL,
	credited BOOLEAN NOT NULL DEFAULT false,
	created BIGINT NOT NULL
);

CREATE INDEX dex_sprite_uploads_sha ON dex_sprite_uploads (sha);
CREATE INDEX dex_sprite_uploads_accountid ON dex_sprite_uploads (accountid);

CREATE TABLE dex_credits (
	uploadid TEXT NOT NULL REFERENCES dex_sprite_uploads (uploadid) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	accountid TEXT,
	name TEXT NOT NULL,
	addedby TEXT NOT NULL,
	added BIGINT NOT NULL,
	PRIMARY KEY (uploadid, position)
);

CREATE INDEX dex_credits_accountid ON dex_credits (accountid);
CREATE INDEX dex_credits_addedby ON dex_credits (addedby);

CREATE TABLE dex_snapshots (
	hash TEXT PRIMARY KEY,
	dexid TEXT NOT NULL,
	data JSONB NOT NULL,
	created BIGINT NOT NULL
);

CREATE TABLE dex_snapshot_sprites (
	hash TEXT NOT NULL REFERENCES dex_snapshots (hash) ON DELETE CASCADE,
	sha TEXT NOT NULL,
	PRIMARY KEY (hash, sha)
);

CREATE INDEX dex_snapshot_sprites_sha ON dex_snapshot_sprites (sha);

CREATE TABLE dex_layers (
	hash TEXT PRIMARY KEY,
	dexid TEXT NOT NULL,
	data JSONB NOT NULL,
	created BIGINT NOT NULL
);

CREATE TABLE dex_battles (
	formatid TEXT NOT NULL,
	day INTEGER NOT NULL,
	battles INTEGER NOT NULL,
	PRIMARY KEY (formatid, day)
);
