DO $$
DECLARE
	old RECORD;
	fresh TEXT;
BEGIN
	IF (SELECT value::int FROM dex_info WHERE key = 'version') >= 4 THEN
		RETURN;
	END IF;

	DROP TABLE IF EXISTS custom_species_sprites, custom_species, custom_formats;

	FOR old IN SELECT dexid FROM dexes WHERE dexid !~ '^d[0-9]+$' ORDER BY created, dexid LOOP
		fresh := 'd' || nextval('dex_ids');
		UPDATE dexes SET dexid = fresh WHERE dexid = old.dexid;
		UPDATE dex_snapshots SET dexid = fresh WHERE dexid = old.dexid;
		UPDATE dex_layers SET dexid = fresh WHERE dexid = old.dexid;
	END LOOP;

	ALTER TABLE dex_sprites ADD COLUMN bytes INTEGER;
	UPDATE dex_sprites SET bytes = octet_length(data);
	ALTER TABLE dex_sprites ALTER COLUMN bytes SET NOT NULL, DROP COLUMN data;

	UPDATE dex_info SET value = '4' WHERE key = 'version';
END $$;
