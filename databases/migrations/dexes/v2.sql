DO $$
DECLARE
	old RECORD;
	fresh TEXT;
BEGIN
	IF (SELECT value::int FROM dex_info WHERE key = 'version') >= 2 THEN
		RETURN;
	END IF;

	ALTER TABLE dex_editors DROP CONSTRAINT IF EXISTS dex_editors_dexid_fkey,
		ADD CONSTRAINT dex_editors_dexid_fkey FOREIGN KEY (dexid) REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE;
	ALTER TABLE dex_species DROP CONSTRAINT IF EXISTS dex_species_dexid_fkey,
		ADD CONSTRAINT dex_species_dexid_fkey FOREIGN KEY (dexid) REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE;
	ALTER TABLE dex_formats DROP CONSTRAINT IF EXISTS dex_formats_dexid_fkey,
		ADD CONSTRAINT dex_formats_dexid_fkey FOREIGN KEY (dexid) REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE;
	ALTER TABLE dex_effects DROP CONSTRAINT IF EXISTS dex_effects_dexid_fkey,
		ADD CONSTRAINT dex_effects_dexid_fkey FOREIGN KEY (dexid) REFERENCES dexes (dexid) ON DELETE CASCADE ON UPDATE CASCADE;

	FOR old IN SELECT dexid FROM dexes WHERE dexid ~ '^d[0-9a-f]{10}$' ORDER BY created, dexid LOOP
		fresh := 'd' || nextval('dex_ids');
		UPDATE dexes SET dexid = fresh WHERE dexid = old.dexid;
		UPDATE dexes SET parents = (
			SELECT jsonb_agg(CASE WHEN parent = to_jsonb(old.dexid) THEN to_jsonb(fresh) ELSE parent END)
			FROM jsonb_array_elements(parents) AS parent
		) WHERE parents ? old.dexid;
		UPDATE dex_species SET trackdex = fresh WHERE trackdex = old.dexid;
		UPDATE dex_effects SET trackdex = fresh WHERE trackdex = old.dexid;
		UPDATE dex_species SET origin = jsonb_set(origin, '{dexid}', to_jsonb(fresh)) WHERE origin->>'dexid' = old.dexid;
		UPDATE dex_effects SET origin = jsonb_set(origin, '{dexid}', to_jsonb(fresh)) WHERE origin->>'dexid' = old.dexid;
		UPDATE dex_snapshots SET dexid = fresh WHERE dexid = old.dexid;
		UPDATE dex_layers SET dexid = fresh WHERE dexid = old.dexid;
		UPDATE dex_sprite_uploads SET dexid = fresh WHERE dexid = old.dexid;
	END LOOP;

	INSERT INTO dex_parents (dexid, position, parentid)
		SELECT dexes.dexid, parent.position - 1, parent.parentid
		FROM dexes, jsonb_array_elements_text(dexes.parents) WITH ORDINALITY AS parent (parentid, position)
		WHERE EXISTS (SELECT 1 FROM dexes AS found WHERE found.dexid = parent.parentid);
	ALTER TABLE dexes DROP COLUMN parents;

	ALTER TABLE dex_species ADD COLUMN origindex TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE;
	ALTER TABLE dex_effects ADD COLUMN origindex TEXT REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE;
	UPDATE dex_species SET origindex = origin->>'dexid' WHERE EXISTS (SELECT 1 FROM dexes WHERE dexes.dexid = origin->>'dexid');
	UPDATE dex_effects SET origindex = origin->>'dexid' WHERE EXISTS (SELECT 1 FROM dexes WHERE dexes.dexid = origin->>'dexid');
	UPDATE dex_species SET origin = origin - 'dexid' WHERE origin ? 'dexid';
	UPDATE dex_effects SET origin = origin - 'dexid' WHERE origin ? 'dexid';

	UPDATE dex_species SET trackdex = NULL WHERE trackdex IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dexes WHERE dexes.dexid = trackdex);
	UPDATE dex_effects SET trackdex = NULL WHERE trackdex IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dexes WHERE dexes.dexid = trackdex);
	ALTER TABLE dex_species ADD CONSTRAINT dex_species_trackdex_fkey
		FOREIGN KEY (trackdex) REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE;
	ALTER TABLE dex_effects ADD CONSTRAINT dex_effects_trackdex_fkey
		FOREIGN KEY (trackdex) REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE;

	ALTER TABLE dex_sprite_uploads ALTER COLUMN dexid DROP NOT NULL;
	UPDATE dex_sprite_uploads SET dexid = NULL WHERE NOT EXISTS (SELECT 1 FROM dexes WHERE dexes.dexid = dex_sprite_uploads.dexid);
	ALTER TABLE dex_sprite_uploads ADD CONSTRAINT dex_sprite_uploads_dexid_fkey
		FOREIGN KEY (dexid) REFERENCES dexes (dexid) ON DELETE SET NULL ON UPDATE CASCADE;

	INSERT INTO dex_snapshot_sprites (hash, sha)
		SELECT DISTINCT dex_snapshots.hash, split_part(image.value->>'file', '.', 1)
		FROM dex_snapshots, jsonb_each(dex_snapshots.data->'images') AS image
		WHERE jsonb_typeof(dex_snapshots.data->'images') = 'object'
		ON CONFLICT DO NOTHING;

	DELETE FROM dex_sprite_uploads AS uploads WHERE NOT EXISTS (
		SELECT 1 FROM dex_species, jsonb_each_text(
			sprites || CASE WHEN jsonb_typeof(pinned->'sprites') = 'object' THEN pinned->'sprites' ELSE '{}' END
		) AS used WHERE used.value = uploads.uploadid
	) AND NOT EXISTS (
		SELECT 1 FROM dex_effects, jsonb_each_text(
			sprites || CASE WHEN jsonb_typeof(pinned->'sprites') = 'object' THEN pinned->'sprites' ELSE '{}' END
		) AS used WHERE used.value = uploads.uploadid
	);
	DELETE FROM dex_credits WHERE NOT EXISTS (SELECT 1 FROM dex_sprite_uploads WHERE dex_sprite_uploads.uploadid = dex_credits.uploadid);
	ALTER TABLE dex_credits ADD CONSTRAINT dex_credits_uploadid_fkey
		FOREIGN KEY (uploadid) REFERENCES dex_sprite_uploads (uploadid) ON DELETE CASCADE;
	DELETE FROM dex_sprites AS images WHERE NOT EXISTS (SELECT 1 FROM dex_sprite_uploads WHERE dex_sprite_uploads.sha = images.sha)
		AND NOT EXISTS (SELECT 1 FROM dex_snapshot_sprites WHERE dex_snapshot_sprites.sha = images.sha);

	UPDATE dex_info SET value = '2' WHERE key = 'version';
END $$;
