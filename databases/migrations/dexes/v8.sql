BEGIN TRANSACTION;

CREATE TABLE dex_randbats (
	dexid TEXT NOT NULL REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE,
	gametype TEXT NOT NULL,
	speciesid TEXT NOT NULL,
	sets JSONB NOT NULL,
	updated BIGINT NOT NULL,
	PRIMARY KEY (dexid, gametype, speciesid)
);

UPDATE dex_info SET value = '8' WHERE key = 'version';
COMMIT;
