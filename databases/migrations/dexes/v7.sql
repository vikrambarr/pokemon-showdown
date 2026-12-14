BEGIN TRANSACTION;

ALTER TABLE dexes ADD COLUMN unlimited BOOLEAN NOT NULL DEFAULT false;

UPDATE dex_info SET value = '7' WHERE key = 'version';
COMMIT;
