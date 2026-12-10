BEGIN TRANSACTION;

CREATE TABLE dex_battles (
	formatid TEXT NOT NULL,
	day INTEGER NOT NULL,
	battles INTEGER NOT NULL,
	PRIMARY KEY (formatid, day)
);

UPDATE dex_info SET value = '6' WHERE key = 'version';
COMMIT;
