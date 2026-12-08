DO $$
BEGIN
	IF (SELECT value::int FROM dex_info WHERE key = 'version') >= 3 THEN
		RETURN;
	END IF;

	ALTER TABLE dex_formats DROP CONSTRAINT dex_formats_pkey;
	UPDATE dex_formats SET formatid = regexp_replace(lower(data->>'name'), '[^a-z0-9]', '', 'g');
	ALTER TABLE dex_formats ADD PRIMARY KEY (dexid, formatid);
	DROP INDEX IF EXISTS dex_formats_dexid;

	UPDATE dex_info SET value = '3' WHERE key = 'version';
END $$;
