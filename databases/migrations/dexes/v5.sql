BEGIN TRANSACTION;

UPDATE dex_formats SET data = jsonb_set(data, '{ruleset}', (
	SELECT jsonb_agg(CASE
		WHEN regexp_replace(lower(split_part(rule, '=', 1)), '[^a-z0-9]', '', 'g') = 'restrictability'
		THEN to_jsonb('-' || trim(substr(rule, strpos(rule, '=') + 1)) || ' > 1')
		ELSE to_jsonb(rule)
	END ORDER BY position) FROM jsonb_array_elements_text(data->'ruleset') WITH ORDINALITY AS rules (rule, position)
)) WHERE EXISTS (
	SELECT 1 FROM jsonb_array_elements_text(data->'ruleset') AS rule
	WHERE regexp_replace(lower(split_part(rule, '=', 1)), '[^a-z0-9]', '', 'g') = 'restrictability'
);

UPDATE dex_formats SET data = jsonb_set(dex_formats.data, '{mod}', to_jsonb(substr(dex_formats.data->>'mod', length(dexes.mod) + 1) || dexes.mod))
FROM dexes WHERE dexes.dexid = dex_formats.dexid AND left(dex_formats.data->>'mod', length(dexes.mod)) = dexes.mod
	AND substr(dex_formats.data->>'mod', length(dexes.mod) + 1) IN (
		'biomechmons', 'fullpotential', 'gen1jpn', 'gen1stadium', 'gen3colosseum', 'gen6infinity', 'gen6insurgence', 'gen6uranium',
		'gen7infinitefusion', 'gen9chaos', 'gen9infinitefusion', 'gen9infinity', 'gen9insurgence', 'gen9mariomon', 'gen9pokeathlon',
		'gen9soulstones', 'gen9uranium', 'linked', 'mixandmega', 'monkeyspaw', 'partnersincrime', 'passiveaggressive', 'pokebilities',
		'pokemoves', 'randomroulette', 'sharedpower', 'sharingiscaring', 'teraoverride', 'trademarked'
	);

UPDATE dex_info SET value = '5' WHERE key = 'version';
COMMIT;
