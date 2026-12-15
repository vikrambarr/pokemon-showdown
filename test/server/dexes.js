'use strict';

const assert = require('assert').strict;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const Dexes = require('../../dist/server/dexes');
const Files = require('../../dist/server/dexes/files');
const { Monitor } = require('../../dist/server/monitor');
const { TeamValidatorAsync } = require('../../dist/server/team-validator-async');
const { makeUser } = require('../users-utils');

const OWNER = '111111111111111111';
const EDITOR = '222222222222222222';

function png(width, height) {
	const data = Buffer.alloc(33);
	Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).copy(data);
	data.write('IHDR', 12, 'latin1');
	data.writeUInt32BE(width, 16);
	data.writeUInt32BE(height, 20);
	return data.toString('base64');
}

function gif(width, height) {
	const data = Buffer.alloc(13);
	data.write('GIF89a', 0, 'latin1');
	data.writeUInt16LE(width, 6);
	data.writeUInt16LE(height, 8);
	return data.toString('base64');
}

const byName = name => {
	const loaded = [...Dexes.dexes.values()].find(each => toID(each.row.name) === toID(name)) || Dexes.findDex(name);
	if (!loaded) throw new Error(`No dex called ${name}`);
	return loaded;
};
const id = name => byName(name).row.dexid;
const repoOf = name => `${Files.folderOf(byName(name).row)}/repo`;
const git = (name, ...args) => execFileSync('git', ['-C', repoOf(name), ...args], { encoding: 'utf8' }).trim();
const SETTINGS = ['dexes', 'nofswriting', 'logchallenges', 'logsdir', 'dexpath', 'dexspritepath', 'dexsnapshotpath', 'dexdatapath'];
const formatOf = (dex, name) => [...byName(dex).formats].find(([, data]) => toID(data.name) === toID(name))[0];
const slotsOf = (loaded, table, name, from, to) => Object.fromEntries(Dexes.effectEditor(loaded, table, name).handlers.flatMap(
	handler => handler.slots.filter(slot => slot.value === from).map(slot => [`${handler.path}:${slot.index}`, to])
));

const team = species => Teams.pack([{
	species, ability: 'Static', moves: ['thunderbolt', 'protect'],
	evs: { hp: 4 }, nature: 'Modest',
}]);

describe('Dexes', () => {
	let owner, editor, saved, root, request;

	before(() => {
		request = LoginServer.request;
		saved = Object.fromEntries(SETTINGS.map(key => [key, Config[key]]));
		root = fs.mkdtempSync(path.join(os.tmpdir(), 'dexes-'));
		fs.mkdirSync(`${root}/logs`);
		Object.assign(Config, {
			dexes: ' ', nofswriting: false, logchallenges: true, logsdir: `${root}/logs`, dexpath: `${root}/dexes`,
			dexspritepath: `${root}/sprites`, dexsnapshotpath: `${root}/snapshots`, dexdatapath: `${root}/data`,
		});
		owner = makeUser('Dex Owner');
		editor = makeUser('Dex Editor');
		owner.registered = editor.registered = true;
		Dexes.setAccount(owner.id, OWNER);
		Dexes.setAccount(editor.id, EDITOR);
	});

	after(() => {
		if (request) LoginServer.request = request;
		if (saved) Object.assign(Config, saved);
		if (root) fs.rmSync(root, { recursive: true, force: true });
		owner?.destroy();
		editor?.destroy();
	});

	async function effectsFixture() {
		let loaded = byName('mochadex');
		for (const [table, input] of [
			['Moves', { name: 'Scorch Soak', inheritsFrom: 'Soak', type: 'Fire' }],
			['Moves', { name: 'Volt Jab', type: 'Electric', category: 'Physical', basePower: 70 }],
			['Moves', { name: 'Shield', inheritsFrom: 'Protect' }],
			['Items', { name: 'Volt Orb', inheritsFrom: 'Light Ball' }],
			['Items', { name: 'Choice Scarf', events: { onModifySpe: 'atk' } }],
		]) ({ loaded } = await Dexes.putEffect(loaded, table, input));
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', {
			name: 'Scorch Soak', slots: slotsOf(loaded, 'Moves', 'Scorch Soak', 'Water', 'Fire'),
		}));
		({ loaded } = await Dexes.putEffect(loaded, 'Abilities', {
			name: 'Intimidate', slots: slotsOf(loaded, 'Abilities', 'Intimidate', -1, -2),
		}));
		await Dexes.putEntry(loaded, { name: 'Voltlet', learnset: { voltjab: ['9L1'], scorchsoak: ['9M'] } });
	}

	async function copiesFixture() {
		const source = byName('mochadex');
		for (const name of ['Copy Dex', 'Whole Copy']) {
			const copy = await Dexes.createDex(editor, name, 'gen9');
			await Dexes.forkEntry(copy, source, 'Pokedex', 'Voltlet');
		}
	}

	async function fixture({ sprites = false, editorAccess = false, effects = false, copies = false, copy = false } = {}) {
		let loaded = await Dexes.createDex(owner, 'Mocha Dex', 'gen9');
		({ loaded } = await Dexes.putEntry(loaded, {
			name: 'Voltlet', inheritsFrom: 'Pikachu', types: ['Electric', 'Steel'], learnset: { protect: ['9M'] },
		}));
		({ loaded } = await Dexes.putFormat(loaded, { name: 'OU', ruleset: ['Standard'] }));
		if (sprites) loaded = await Dexes.setSprite(owner, loaded, 'Voltlet', 'front', png(96, 96));
		if (editorAccess) {
			LoginServer.request = async () => [{ discordid: EDITOR }];
			await Dexes.setEditor(loaded, editor.name, true);
			LoginServer.request = request;
		}
		if (effects) await effectsFixture();
		if (copies) await copiesFixture();
		if (copy) await Dexes.createDex(editor, 'Copy Dex', 'gen9');
	}

	afterEach(async () => {
		LoginServer.request = request;
		for (const loaded of Dexes.dexes.values()) {
			const folder = Files.folderOf(loaded.row);
			assert.equal(execFileSync('git', ['-C', `${folder}/repo`, 'status', '--porcelain'], { encoding: 'utf8' }), '');
			const { row, editors } = await Files.readDex(folder);
			const stored = await Files.loadDex(row, `${folder}/repo`, async () => {});
			assert.deepEqual({ ...row, updated: 0, password: row.password || null }, { ...loaded.row, updated: 0, password: loaded.row.password || null });
			assert.deepEqual(editors, loaded.editors);
			assert.deepEqual(stored.uploads, new Map([...loaded.uploads].filter(([, upload]) => upload.dexid === row.dexid)));
			assert.deepEqual([...stored.formats.values()], [...loaded.formats.values()].filter(data => data.name !== Dexes.LOCKED_FORMAT));
			assert.deepEqual(stored.randbats, loaded.randbats);
			assert.deepEqual(stored.entries, loaded.entries);
			const plain = effects => JSON.stringify(Object.entries(effects).map(([table, map]) => [table, [...map].sort()]), (key, value) => (key === 'nth' ? undefined : value));
			assert.deepEqual(JSON.parse(plain(stored.effects)), JSON.parse(plain(loaded.effects)));
			const uploads = new Map([...loaded.uploads].map(([uploadid, upload]) => [uploadid, stored.uploads.get(uploadid) || upload]));
			const made = Dexes.make(row, editors, stored.entries, stored.formats, stored.effects, uploads, stored.randbats, false);
			require('../../dist/sim/dex-custom').releaseDex(made.dex);
			assert.equal(made.data.hash, loaded.data.hash, `${loaded.row.name} reads back from its folder`);
		}
		while (Dexes.dexes.size) {
			const leaf = [...Dexes.dexes.values()].find(loaded => ![...Dexes.dexes.values()]
				.some(other => other.row.parents.includes(loaded.row.dexid)));
			await Dexes.deleteDex(leaf);
		}
		assert.deepEqual([...Files.folders()], []);
	});


	it('should add, reset and delete many entries in one edit, skipping only the ones that fail', async () => {
		let source = await Dexes.createDex(owner, 'Source Dex', 'gen9');
		for (const name of ['Bulk One', 'Bulk Two']) ({ loaded: source } = await Dexes.putEffect(source, 'Moves', { name, type: 'Fire' }));
		({ loaded: source } = await Dexes.putEntry(source, { name: 'Bulkmon', inheritsFrom: 'Pikachu', learnset: { bulktwo: ['9L1'] } }));
		({ loaded: source } = await Dexes.putEntry(source, { name: 'Okmon', inheritsFrom: 'Pikachu' }));
		source = await Dexes.setOfficial(source, true);
		let target = await Dexes.createDex(owner, 'Target Dex', 'gen9');
		({ loaded: target } = await Dexes.putEffect(target, 'Moves', { name: 'Bulk Two', type: 'Water' }));
		for (const name of ['Tackle', 'Surf']) ({ loaded: target } = await Dexes.putEffect(target, 'Moves', { name, basePower: 77 }));
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const edit = input => crqHandlers.dexedit.call({ connection: {} }, `${target.row.dexid}, ${JSON.stringify(input)}`, owner);
		const added = await edit({ addpokemon: { from: source.row.dexid, names: ['Bulkmon', 'Okmon'] } });
		assert.equal(added.skipped.length, 1);
		assert.match(added.skipped[0], /^Bulkmon: .*own version/);
		assert(byName('targetdex').entries.has('okmon') && !byName('targetdex').entries.has('bulkmon'));
		assert.equal((await edit({ addmove: { from: source.row.dexid, names: ['Bulk One', 'Bulk Two'] } })).skipped.length, 1);
		const moves = () => byName('targetdex').effects.Moves;
		assert(moves().has('bulkone'));
		const reset = await edit({ resetmove: ['Tackle', 'Surf'] });
		assert.equal(reset.error, undefined);
		assert(!moves().has('tackle') && !moves().has('surf'));
		assert.equal(reset.hash, byName('targetdex').data.hash);
		assert.equal(reset.dex.hash, reset.hash);
		assert(reset.entries.Moves.includes('bulkone'));
		assert(reset.dexes.some(summary => summary.id === target.row.dexid && summary.hash === reset.hash));
		assert.equal((await edit({ deletemove: ['Bulk One', 'Bulk Two'] })).error, undefined);
		assert.equal(moves().size, 0);
		const before = byName('targetdex');
		const rejected = await edit({ pokemon: [{ name: 'Pikachu', weightkg: 99 }, { name: 'Eevee', types: ['Fire'] }], move: [{ name: 'Tackle', basePower: 60 }, { name: 'Surf', basePower: -5 }] });
		assert.match(rejected.error, /^Surf: /);
		assert.equal(byName('targetdex'), before);
		await Dexes.refresh(before.row.dexid);
		assert.equal(byName('targetdex').dex.species.get('Pikachu').weightkg, 6);
		assert(!byName('targetdex').entries.has('eevee'));
		const saved = await edit({ pokemon: [{ name: 'Pikachu', weightkg: 99 }, { name: 'Eevee', types: ['Fire'] }], move: [{ name: 'Tackle', basePower: 60 }, { name: 'Surf', basePower: 80 }] });
		assert.equal(saved.error, undefined);
		assert.equal(byName('targetdex').dex.species.get('Pikachu').weightkg, 99);
		assert.deepEqual(byName('targetdex').dex.species.get('Eevee').types, ['Fire']);
		assert.equal(byName('targetdex').dex.moves.get('Surf').basePower, 80);
	});

	it('should make a dex with every Pokemon in its base mod', async () => {
		const loaded = await Dexes.createDex(owner, 'Mocha Dex', 'gen9');
		assert.equal(loaded.row.ownerid, OWNER);
		assert(loaded.row.species.includes('pikachu'));
		assert(!loaded.row.species.includes('pikachuworld') || Dex.species.get('Pikachu-World').isNonstandard === null);
		assert.match(loaded.row.dexid, /^d\d+$/);
		const twin = await Dexes.createDex(owner, 'mocha dex', 'gen9');
		assert.notEqual(twin.row.dexid, loaded.row.dexid);
		const official = await Dexes.setOfficial(twin, true);
		await assert.rejects(Dexes.setOfficial(byName('Mocha Dex'), true), /already an official dex/);
		await Dexes.deleteDex(await Dexes.setOfficial(official, false));
		await assert.rejects(Dexes.createDex(owner, 'Other', 'nosuchmod'), /isn't a world/);
	});

	it('should let an account own any number of dexes that fit in its data storage', async () => {
		const size = Dexes.dataSize(await Dexes.createDex(owner, 'Dex 0', 'gen9'));
		const fit = Math.floor(Dexes.MAX_DATA_STORAGE / size);
		for (let i = 1; i < fit; i++) await Dexes.createDex(owner, `Dex ${i}`, 'gen9');
		assert.equal(Dexes.dataUsed(OWNER), fit * size);
		await assert.rejects(Dexes.createDex(owner, 'One Too Many', 'gen9'), /dex data storage/);
		const banlist = Dex.species.all().filter(species => !species.isNonstandard && species.name === species.baseSpecies).map(species => species.name);
		let formats = 0;
		await assert.rejects((async () => {
			for (; ; formats++) await Dexes.putFormat(byName('Dex 0'), { name: `Format ${formats}`, banlist });
		})(), /dex data storage/);
		assert(Dexes.dataUsed(OWNER) <= Dexes.MAX_DATA_STORAGE);
		assert.equal(byName('Dex 0').formats.size, formats + 1);
		assert.equal(Dexes.dexes.size, fit);
		assert.equal(Dexes.dataUsed(EDITOR), 0);
		const { formatid } = await Dexes.putFormat(await Dexes.createDex(editor, 'Editor Dex', 'gen9'), { name: 'Bans', banlist });
		assert(banlist.length > 512);
		assert.equal(Dex.formats.get(formatid).banlist.length, banlist.length);
	});

	it('should take Pokemon out of a dex and put them back from its world, with their formes', async () => {
		await fixture();
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const mocha = id('Mocha Dex');
		const entries = await crqHandlers.dexentries.call(null, mocha, owner);
		assert(entries.world.includes('rotomwash') && entries.world.includes('charizardmegax') && entries.world.includes('syclant'));
		assert(entries.needed.includes('par') && entries.needed.includes('raindance'));
		const edit = input => crqHandlers.dexedit.call({ connection: {} }, `${mocha}, ${JSON.stringify(input)}`, owner);
		assert.equal((await edit({ deletepokemon: ['Rotom', 'Charizard', 'Pikachu-Alola'] })).error, undefined);
		const removed = byName('mochadex').data.species;
		assert(!removed.includes('rotom') && !removed.includes('rotomwash') && !removed.includes('pikachualola'));
		assert(removed.includes('pikachu'));
		assert.match((await edit({ addpokemon: { names: ['Nosuchmon'] } })).skipped[0], /isn't in/);
		assert.deepEqual((await edit({ addpokemon: { names: ['Rotom', 'Pikachu-Alola', 'Pikachu'] } })).skipped, ['Pikachu is already in Mocha Dex']);
		const added = byName('mochadex').data.species;
		assert(added.includes('rotomwash') && added.includes('pikachualola') && !added.includes('charizard'));
		assert.equal((await edit({ addpokemon: { from: 'gen1', names: ['Charizard'] } })).error, undefined);
		const charizard = byName('mochadex').dex.species.get('Charizard');
		assert.equal(charizard.baseStats.spa, 85);
		assert(byName('mochadex').data.species.includes('charizard') && !byName('mochadex').data.species.includes('charizardmegax'));
		assert.equal((await edit({ resetpokemon: 'Charizard' })).error, undefined);
		assert.equal(byName('mochadex').dex.species.get('Charizard').baseStats.spa, 109);
		assert.match((await edit({ addpokemon: { from: id('mochadex'), names: ['Pikachu'] } })).error, /main games and official dexes/);
		assert.match((await edit({ pokemon: { name: 'Pikachu', evos: ['Pikachu'] } })).error, /Pikachu can't evolve into itself/);
		assert.equal((await edit({ deletemove: ['Thunderbolt'], deleteitem: 'Leftovers' })).error, undefined);
		assert.deepEqual(byName('mochadex').data.lists, { Moves: { added: [], removed: ['thunderbolt'] }, Items: { added: [], removed: ['leftovers'] } });
		const listed = await crqHandlers.dexentries.call(null, mocha, owner);
		assert(!listed.Moves.includes('thunderbolt') && listed.Moves.includes('thundershock'));
		assert.match((await edit({ deletecondition: 'par' })).error, /comes with/);
		assert.deepEqual((await edit({ addmove: { names: ['Thunderbolt', 'Hidden Power', 'Tackle'] }, additem: { names: ['Leftovers'] } })).skipped,
			['Hidden Power is already in Mocha Dex', 'Tackle is already in Mocha Dex']);
		assert.equal(byName('mochadex').data.lists, undefined);
		assert.equal(byName('mochadex').dex.moves.get('Hidden Power').isNonstandard, 'Past');
		assert.deepEqual((await edit({ addmove: { from: 'gen1', names: ['Bite'] } })).skipped, ['Bite is already in Mocha Dex']);
		assert.equal((await edit({ deletemove: 'Bite' })).error, undefined);
		assert.equal((await edit({ addmove: { from: 'gen1', names: ['Bite'] } })).error, undefined);
		assert.equal(byName('mochadex').dex.moves.get('Bite').type, 'Normal');
		assert.equal((await edit({ resetmove: 'Bite' })).error, undefined);
		assert.equal(byName('mochadex').data.lists, undefined);
		assert.deepEqual((await crqHandlers.dexsource.call(null, `${mocha}, gen1, move`, owner)).species.length, 168);
		const uranium = await Dexes.createDex(editor, 'Uranium Test', 'gen9uranium');
		const geiger = await Dexes.forkEntry(byName('mochadex'), uranium, 'Abilities', 'Geiger Sense');
		assert.deepEqual(geiger.copied, ['ability Geiger Sense']);
		const wind = await Dexes.forkEntry(byName('mochadex'), uranium, 'Moves', 'Nuclear Wind');
		assert.deepEqual(wind.copied, ['move Nuclear Wind', 'condition Fallout']);
		const forked = byName('mochadex');
		assert.equal(forked.effects.Abilities.get('geigersense').inheritsfrom, 'gen9uranium:geigersense');
		assert.equal(typeof forked.dex.abilities.get('Geiger Sense').onSwitchIn, 'function');
		assert.equal(forked.dex.conditions.get('fallout').effectType, 'Weather');
		await Dexes.deleteEffects(forked, 'Moves', ['Nuclear Wind']);
		await Dexes.deleteEffects(byName('mochadex'), 'Abilities', ['Geiger Sense']);
		await Dexes.deleteEffects(byName('mochadex'), 'Conditions', ['Fallout']);
		await Dexes.deleteDex(byName('uraniumtest'));
		assert.match((await edit({ pokemon: { name: 'Pichu', prevo: 'Raichu' } })).error, /evolve into each other in a loop/);
		assert.deepEqual((await crqHandlers.dexsource.call(null, `${mocha}, gen1`, owner)).species.length, 152);
		assert.match((await crqHandlers.dexedit.call({ connection: {} }, `${mocha}, ${JSON.stringify({ addpokemon: { names: ['Charizard'] } })}`, editor)).error, /edit/);
	});

	it('should make custom Pokemon, edit existing ones, and play them in its formats', async () => {
		await fixture();
		let loaded = await Dexes.editable(owner, id('mochadex'));
		({ loaded } = await Dexes.putEntry(loaded, {
			name: 'Voltlet', inheritsFrom: 'Pikachu', types: ['Electric', 'Steel'],
			learnset: { protect: ['9M'] },
		}));
		({ loaded } = await Dexes.putEntry(loaded, {
			name: 'Pikachu', baseStats: { hp: 255, atk: 255, def: 255, spa: 255, spd: 255, spe: 255 },
		}));
		await assert.rejects(Dexes.putEntry(loaded, {
			name: 'Pikachu', baseStats: { hp: 256, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
		}), /from 0 to 255/);
		await assert.rejects(Dexes.putEntry(loaded, { name: 'Bad', types: ['Electric'] }), /is required/);
		await assert.rejects(Dexes.putEntry(loaded, { name: 'Bad', inheritsFrom: 'Pikachu', speed: 1 }), /isn't something/);

		const voltlet = loaded.entries.get('voltlet');
		assert(voltlet.num <= -10001);
		assert(loaded.data.species.includes('voltlet'));
		assert.equal(loaded.data.Pokedex.voltlet.baseStats.spe, Dex.species.get('Pikachu').baseStats.spe);
		assert.equal(loaded.data.Pokedex.pikachu.num, 25);
		assert(loaded.data.Learnsets.voltlet.learnset.thunderbolt);

		let formatid;
		({ loaded, formatid } = await Dexes.putFormat(loaded, { name: 'OU', ruleset: ['Standard'] }));
		assert.equal(formatid, `mochadexou${id('Mocha Dex')}`);
		const renamed = await Dexes.putFormat(loaded, { id: formatid, name: 'Over Used' });
		assert.equal(renamed.formatid, `mochadexoverused${id('Mocha Dex')}`);
		assert.equal(Dex.formats.get(formatid).exists, false);
		({ loaded, formatid } = await Dexes.putFormat(renamed.loaded, { id: renamed.formatid, name: 'OU' }));
		assert.equal(loaded.formats.size, 2);
		assert(Dex.formats.get(formatOf('Mocha Dex', 'Custom Game')).debug);
		await assert.rejects(Dexes.putFormat(loaded, { name: 'Custom Game', ruleset: ['Standard'] }), /can't be changed/);
		await assert.rejects(Dexes.putFormat(loaded, { id: formatOf('Mocha Dex', 'Custom Game'), name: 'Free' }), /can't be changed/);
		await assert.rejects(Dexes.deleteFormat(loaded, 'Custom Game'), /can't be deleted/);
		await assert.rejects(Dexes.createDex(owner, 'Gen 9 Remix', 'gen9'), /can't start with a generation/);
		assert.equal(Dex.formats.get(formatid).name, '[Mocha Dex] OU');
		assert.equal(Dexes.battleData(formatid).format.name, '[Mocha Dex] OU');
		assert.equal(Dexes.battleData('gen9ou'), undefined);
		({ loaded } = await Dexes.putFormat(loaded, { name: 'OU', gameType: 'doubles' }));
		assert.equal(Dex.formats.get(formatid).gameType, 'doubles');
		({ loaded } = await Dexes.putFormat(loaded, { name: 'OU', gameType: 'singles' }));
		assert.equal(Dex.formats.get(formatid).gameType, 'singles');
		await assert.rejects(Dexes.putFormat(loaded, { name: 'Broken', ruleset: ['No Such Rule'] }), /doesn't work/);

		const validator = TeamValidatorAsync.get(formatid);
		assert.equal((await validator.validateTeam(team('Voltlet'))).charAt(0), '1');
		await Dexes.setSpecies(byName('mochadex'), Dexes.findSpecies(loaded, ['Pikachu']), false);
		const result = await TeamValidatorAsync.get(formatid).validateTeam(team('Pikachu'));
		assert(result.startsWith('0') && result.includes(`isn't in this dex`), result);
		await Dexes.deleteEffects(byName('mochadex'), 'Moves', ['Thunderbolt']);
		const removed = await TeamValidatorAsync.get(formatid).validateTeam(team('Voltlet'));
		assert(removed.startsWith('0') && removed.includes(`Thunderbolt isn't in this dex`), removed);
		await Dexes.addEffects(byName('mochadex'), 'Moves', '', ['Thunderbolt']);
		assert.equal((await TeamValidatorAsync.get(formatid).validateTeam(team('Voltlet'))).charAt(0), '1');
	});

	it('should let only its owner and editors change it', async () => {
		await fixture();
		await assert.rejects(Dexes.editable(editor, id('mochadex')), /can't edit/);
		LoginServer.request = async (action, { userid }) => [userid === 'nobody' ? { names: [] } : { discordid: EDITOR }];
		await assert.rejects(Dexes.setEditor(byName('mochadex'), 'Nobody', true), /hasn't logged in/);
		let loaded = await Dexes.setEditor(byName('mochadex'), 'Dex Editor', true);
		assert.deepEqual([...loaded.editors], [[EDITOR, 'Dex Editor']]);
		assert(await Dexes.editable(editor, id('mochadex')));
		loaded = await Dexes.setEditor(loaded, 'Dex Editor', false);
		await assert.rejects(Dexes.editable(editor, id('mochadex')), /can't edit/);
		await assert.rejects(Dexes.setEditor(loaded, 'Dex Editor', false), /isn't an editor/);
		LoginServer.request = async () => [{ discordid: OWNER }];
		await assert.rejects(Dexes.setEditor(loaded, 'Dex Owner', true), /owns/);
		LoginServer.request = async () => [{ discordid: EDITOR }];
		await Dexes.setEditor(loaded, 'Dex Editor', true);
		assert(await Dexes.editable(editor, id('mochadex')));
		LoginServer.request = request;
	});

	it('should keep sprites by their contents', async () => {
		await fixture({ sprites: true });
		const loaded = await Dexes.setSprite(owner, byName('mochadex'), 'Voltlet', 'front', png(96, 96));
		const image = loaded.uploads.get(loaded.entries.get('voltlet').sprites.front);
		assert.match(image.sha, /^[0-9a-f]{64}$/);
		assert.deepEqual(image.credits, [{ account: OWNER, name: 'Dex Owner' }]);
		assert.deepEqual([image.dexid, image.path, image.width], [id('mochadex'), 'front/voltlet.png', 96]);
		assert.equal(fs.readFileSync(`${repoOf('mochadex')}/sprites/front/voltlet.png`).length, image.bytes);
		assert.equal(git('mochadex', 'log', '-1', '--format=%an|%s'), 'Dex Owner|set Voltlet front sprite');
		assert.deepEqual(Dexes.clientData(loaded).sprites.voltlet, { front: image.uploadid });
		assert.equal(Dexes.clientData(loaded).images[image.uploadid].file, `${image.sha}.png`);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'icon', png(96, 96)), /at most 40x40/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'front', 'bm90IGEgcG5n'), /PNG or GIF/);
		const used = Dexes.spritesUsed(OWNER);
		assert(used >= image.bytes && image.bytes > 0);
		let again = await Dexes.setSprite(owner, loaded, 'Voltlet', 'front-shiny', png(96, 96));
		assert.equal(Dexes.spritesUsed(OWNER), 2 * used);
		again = await Dexes.setSprite(owner, again, 'Voltlet', 'back-shiny', png(80, 80));
		assert(Dexes.spritesUsed(OWNER) > used);
		const back = again.uploads.get(again.entries.get('voltlet').sprites['back-shiny']);
		const stored = () => fs.existsSync(`${repoOf('mochadex')}/sprites/${back.path}`);
		assert(stored());
		again = await Dexes.setSprite(owner, again, 'Voltlet', 'back-shiny', null);
		assert(!stored());
		await Dexes.setSprite(owner, again, 'Voltlet', 'front-shiny', null);
		assert.equal(Dexes.spritesUsed(OWNER), used);
	});

	it('should keep GIFs of any size up to the limit, with their settings', async () => {
		await fixture();
		const settings = { artist: 'Mocha Artist' };
		const loaded = await Dexes.setSprite(owner, byName('mochadex'), 'Voltlet', 'back', gif(160, 150), settings);
		const uploadid = loaded.entries.get('voltlet').sprites.back;
		const image = Dexes.clientData(loaded).images[uploadid];
		assert.equal(image.file, `${loaded.uploads.get(uploadid).sha}.gif`);
		assert.equal(image.width, 160);
		assert.equal(image.height, 150);
		assert.equal(image.artist, 'Mocha Artist');
		assert(image.pixelated);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'back', gif(193, 96)), /at most 192x192/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'back', gif(96, 96), { y: -16 }), /isn't a sprite setting/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'back', gif(96, 96), { flip: true }), /isn't a sprite setting/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'back', gif(96, 96), { size: 2 }), /isn't a sprite setting/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Voltlet', 'back', gif(96, 96), { constructor: 2 }), /isn't a sprite setting/);
		const cleared = await Dexes.setSprite(owner, loaded, 'Voltlet', 'back', null);
		assert.equal(cleared.entries.get('voltlet').sprites.back, undefined);
	});

	it('should edit base Pokemon and items that get sprites', async () => {
		await fixture({ sprites: true });
		let loaded = await Dexes.createDex(owner, 'Sprite Dex', 'gen9');
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Leftovers', 'item', png(24, 24), { gen: 3 }), /isn't a sprite setting/);
		assert(!loaded.effects.Items.has('leftovers'));
		loaded = await Dexes.setSprite(owner, loaded, 'Leftovers', 'item', png(24, 24));
		assert.deepEqual(loaded.effects.Items.get('leftovers').data, { name: 'Leftovers' });
		assert.equal(Dexes.clientData(loaded).itemSprites.leftovers, loaded.effects.Items.get('leftovers').sprites.item);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Leftovers', 'item', png(65, 65)), /at most 64x64/);
		loaded = await Dexes.setSprite(owner, loaded, 'Pikachu', 'icon', png(40, 30));
		assert.deepEqual(loaded.entries.get('pikachu').data, { name: 'Pikachu' });
		assert.equal(loaded.data.Pokedex.pikachu.baseStats.spe, Dex.species.get('Pikachu').baseStats.spe);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Gastrodon-East', 'front-f', png(96, 96)), /Only official dexes/);
		loaded = await Dexes.setUnlimited(loaded, true);
		loaded = await Dexes.setSprite(owner, loaded, 'Gastrodon-East', 'front-f', png(96, 96));
		assert(!loaded.row.official);
		loaded = await Dexes.setUnlimited(loaded, false);
		loaded = await Dexes.setOfficial(loaded, true);
		loaded = await Dexes.setSprite(owner, loaded, 'Pikachu', 'front', png(400, 400), { y: -16, gen: 3 });
		const big = Dexes.clientData(loaded).images[loaded.entries.get('pikachu').sprites.front];
		assert.deepEqual([big.width, big.y, big.gen], [400, -16, 3]);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Pikachu', 'front', png(96, 96), { y: 200 }), /"y" must be/);
		loaded = await Dexes.setSprite(owner, loaded, 'Gastrodon-East', 'front-f', png(96, 96));
		assert.deepEqual(Object.keys(loaded.entries.get('gastrodon').sprites), ['gastrodoneast:front-f']);
		assert.deepEqual(Object.keys(Dexes.clientData(loaded).sprites.gastrodoneast), ['front-f']);
		assert.equal(Dexes.clientData(loaded).sprites.gastrodon, undefined);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Gastrodon', 'front-f', null), /has no front-f sprite/);
		loaded = await Dexes.setSprite(owner, loaded, 'Gastrodon-East', 'afd-front', png(96, 96));
		loaded = await Dexes.setSprite(owner, loaded, 'Gastrodon-East', 'front-f', null);
		assert.deepEqual(Object.keys(loaded.entries.get('gastrodon').sprites), ['gastrodoneast:afd-front']);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'No Such Item', 'item', png(24, 24)), /has no item called/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Raichu', 'front', null), /has no custom or edited/);
		await Dexes.deleteDex(loaded);
	});

	it('should make and edit moves, abilities and items, including values in their code', async () => {
		await fixture();
		let loaded = byName('mochadex');
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', inheritsFrom: 'Soak', type: 'Fire' }));
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', slots: slotsOf(loaded, 'Moves', 'Scorch Soak', 'Water', 'Fire') }));
		let editor = Dexes.effectEditor(loaded, 'Moves', 'Scorch Soak');
		const onHit = editor.handlers.find(handler => handler.path === 'onHit');
		assert(onHit.slots.length && onHit.slots.every(slot => slot.value === 'Fire' && slot.original === 'Water' && slot.edited));
		assert.equal(editor.data.shortDesc, `Changes the target's type to Water.`);
		assert.equal(Dexes.clientData(loaded).Moves.scorchsoak.type, 'Fire');

		({ loaded } = await Dexes.putEffect(loaded, 'Items', { name: 'Choice Band', slots: { 'onModifyAtk:1': 3 } }));
		assert(Dexes.effectEditor(loaded, 'Items', 'Choice Band').data.shortDesc.startsWith(`Holder's Attack is 1.5×`));
		({ loaded } = await Dexes.putEffect(loaded, 'Items', { name: 'Volt Orb', inheritsFrom: 'Light Ball' }));
		({ loaded } = await Dexes.putEffect(loaded, 'Items', { name: 'Volt Orb', slots: slotsOf(loaded, 'Items', 'Volt Orb', 'Pikachu', 'Voltlet') }));
		assert.equal(Dexes.effectEditor(loaded, 'Items', 'Volt Orb').data.shortDesc,
			'If held by a Pikachu, its Attack and Sp. Atk are doubled.');
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', {
			name: 'Volt Jab', type: 'Electric', category: 'Physical', basePower: 70, flags: { contact: 1 },
			secondary: { chance: 30, status: 'par' },
		}));
		assert(loaded.effects.Moves.get('voltjab').num <= -10002);
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', { name: 'Shield', inheritsFrom: 'Protect' }));
		editor = Dexes.effectEditor(loaded, 'Moves', 'Shield');
		assert.equal(loaded.dex.moves.get('Shield').volatileStatus, 'shield');
		assert.equal(loaded.dex.moves.get('Shield').countsAs, 'protect');
		assert.equal(loaded.dex.moves.get('Volt Jab').countsAs, undefined);

		({ loaded } = await Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Copy', inheritsFrom: 'Scorch Soak' }));
		const copy = loaded.effects.Moves.get('scorchcopy');
		assert.deepEqual([copy.inheritsfrom, copy.data.name, copy.data.type], ['soak', 'Scorch Copy', 'Fire']);
		assert.deepEqual(copy.slots, loaded.effects.Moves.get('scorchsoak').slots);
		({ loaded } = await Dexes.putEntry(loaded, { name: 'Voltcopy', inheritsFrom: 'Voltlet' }));
		assert.deepEqual(loaded.dex.species.get('Voltcopy').types, loaded.dex.species.get('Voltlet').types);
		assert.deepEqual(loaded.dex.data.Learnsets.voltcopy.learnset, loaded.dex.data.Learnsets.voltlet.learnset);
		await assert.rejects(Dexes.putEffect(loaded, 'Abilities', { name: 'Blank Ability' }), /needs to be based on another ability/);
		await assert.rejects(Dexes.putEffect(loaded, 'Items', { name: 'Blank Item' }), /needs to be based on another item/);
		await assert.rejects(Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', slots: { 'onHit:0': 'Fyre' } }), /isn't a type/);
		await assert.rejects(Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', onHit: 1 }), /only be changed in official dexes/);
		await assert.rejects(Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', basePower: 'lots' }), /whole number/);
		await assert.rejects(Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', speed: 1 }), /only be changed in official dexes/);
		await assert.rejects(Dexes.putEffect(loaded, 'Moves', { name: 'Scorch Soak', type: null }), /can't be removed/);

		({ loaded } = await Dexes.putEffect(loaded, 'Items', { name: 'Choice Scarf', events: { onModifySpe: 'atk' } }));
		assert.equal(loaded.dex.items.get('Choice Scarf').onModifySpe, undefined);
		assert(Dexes.effectEditor(loaded, 'Items', 'Choice Scarf').data.shortDesc.startsWith(`Holder's Speed is 1.5×`));
		await assert.rejects(Dexes.putEffect(loaded, 'Items', { name: 'Choice Scarf', events: { onModifySpe: 'hp' } }), /can become/);
		({ loaded } = await Dexes.putEffect(loaded, 'Abilities', { name: 'Intimidate', slots: slotsOf(loaded, 'Abilities', 'Intimidate', -1, -2) }));
		assert(loaded.dex.abilities.get('Intimidate').onStart.toString().includes('atk: (-2)'));

		({ loaded } = await Dexes.putEntry(loaded, { name: 'Voltlet', learnset: { voltjab: ['9L1'], scorchsoak: ['9M'] } }));
		const result = await TeamValidatorAsync.get(formatOf('Mocha Dex', 'OU')).validateTeam(Teams.pack([{
			species: 'Voltlet', ability: 'Static', item: 'Volt Orb', moves: ['voltjab', 'scorchsoak'], evs: { hp: 4 }, nature: 'Adamant',
		}]));
		assert.equal(result.charAt(0), '1', result);

		loaded = await Dexes.resetEntries(loaded, 'Items', ['Choice Band']);
		assert(Dex.mod(loaded.data.mod).items.get('choiceband').exists);
		assert.equal(loaded.data.effects.Items.choiceband, undefined);
	});

	it("should count sprites toward the storage of the dex's owner, whoever uploads them", async () => {
		await fixture({ editorAccess: true });
		const loaded = await Dexes.setSprite(editor, byName('mochadex'), 'Voltlet', 'front', png(96, 96));
		const image = loaded.uploads.get(loaded.entries.get('voltlet').sprites.front);
		assert.deepEqual(image.credits, [{ account: EDITOR, name: 'Dex Editor' }]);
		assert.equal(Dexes.spritesUsed(OWNER), image.bytes);
		assert.equal(Dexes.spritesUsed(EDITOR), 0);
	});

	it('should hide private dexes from lists and searches, but not from their exact names', async () => {
		await fixture({ editorAccess: true });
		let loaded = byName('mochadex');
		assert.deepEqual(Dexes.search('mocha', null).map(dex => dex.row.dexid), [id('Mocha Dex')]);
		loaded = await Dexes.setVisibility(loaded, 'private');
		assert.deepEqual(Dexes.search('mocha', null), []);
		assert.deepEqual(Dexes.search('mocha', EDITOR).map(dex => dex.row.dexid), [id('Mocha Dex')]);
		assert.equal(byName('Mocha Dex').row.visibility, 'private');
		assert.match(loaded.row.password, /^[0-9a-z]{31}$/);
		await assert.rejects(Dexes.setVisibility(loaded, 'locked'), /public or private/);
		await Dexes.setVisibility(loaded, 'public');
	});

	it('should ladder the formats of public dexes that validate teams, and find formats by name', async () => {
		await fixture({ editorAccess: true });
		let loaded = byName('mochadex');
		({ loaded } = await Dexes.putFormat(loaded, { name: 'Sandbox', from: 'gen9customgame' }));
		const ou = formatOf('Mocha Dex', 'OU');
		assert.equal(Dex.formats.get(ou).searchShow, true);
		assert(Dex.formats.get(ou).rated);
		assert.equal(Dex.formats.get(formatOf('Mocha Dex', 'Sandbox')).searchShow, false);
		assert.deepEqual(Dexes.searchFormats('mochadexou', null), [{ id: ou, name: '[Mocha Dex] OU', dexid: id('Mocha Dex'), dex: 'Mocha Dex', ladder: true }]);
		assert.deepEqual(Dexes.searchFormats('sandbox', null).map(format => format.name), ['[Mocha Dex] Sandbox']);
		loaded = await Dexes.setVisibility(loaded, 'private');
		assert.equal(Dex.formats.get(ou).searchShow, false);
		assert.deepEqual(Dexes.searchFormats('mochadexou', null), []);
		assert.deepEqual(Dexes.searchFormats('mochadexou', EDITOR).map(format => format.id), [ou]);
		await Dexes.setVisibility(loaded, 'public');
		assert.equal(Dex.formats.get(ou).searchShow, true);
	});

	it('should count saved battle logs by format, leaving out private dexes', async () => {
		await fixture({ editorAccess: true });
		let loaded = byName('mochadex');
		const ou = formatOf('Mocha Dex', 'OU');
		const logBattle = (format, days, battle) => {
			const day = Chat.toTimestamp(new Date(Date.now() - days * 24 * 60 * 60 * 1000)).split(' ')[0];
			const folder = Monitor.logPath(`${day.slice(0, 7)}/${Dex.formats.get(format).id}/${day}`).path;
			fs.mkdirSync(folder, { recursive: true });
			fs.writeFileSync(`${folder}/${battle}.log.json`, '{}');
		};
		logBattle(ou, 0, 'battle-1');
		logBattle(ou, 13, 'battle-2');
		logBattle(ou, 14, 'battle-3');
		logBattle('gen9ou', 1, 'battle-4');
		logBattle('gen9ou@@@!teampreview', 2, 'battle-5');
		const popular = await Dexes.popularFormats();
		assert.deepEqual(popular.find(format => format.id === ou), { id: ou, name: '[Mocha Dex] OU', battles: 2, dexid: id('Mocha Dex'), dex: 'Mocha Dex', ladder: true });
		assert.deepEqual(popular.find(format => format.id === 'gen9ou'), { id: 'gen9ou', name: '[Gen 9] OU', battles: 2 });
		loaded = await Dexes.setVisibility(loaded, 'private');
		assert(!(await Dexes.popularFormats()).some(format => format.id === ou));
		await Dexes.setVisibility(loaded, 'public');
	});

	it('should fork entries with what they need, following their originals with their own edits on top', async () => {
		await fixture({ sprites: true, effects: true });
		let source = byName('mochadex');
		let copy = await Dexes.createDex(editor, 'Copy Dex', 'gen9');
		let result = await Dexes.forkEntry(copy, source, 'Pokedex', 'Voltlet');
		copy = result.loaded;
		assert(result.copied.includes('Pokemon Voltlet'));
		assert(result.copied.includes('move Volt Jab'));
		assert(result.copied.includes('move Scorch Soak'));
		const voltlet = copy.entries.get('voltlet');
		assert.equal(voltlet.trackdex, id('Mocha Dex'));
		assert.deepEqual(voltlet.origin, { dexid: id('Mocha Dex'), dex: id('Mocha Dex'), name: 'Voltlet' });
		assert.equal(Dexes.originName(voltlet.origin), 'Mocha Dex');
		assert.equal(Dexes.clientData(copy).sprites.voltlet.front, source.entries.get('voltlet').sprites.front);
		assert(copy.dex.moves.get('Volt Jab').exists);

		({ loaded: source } = await Dexes.putEntry(source, { name: 'Voltlet', types: ['Electric', 'Fairy'] }));
		copy = byName('copydex');
		assert.deepEqual(copy.data.Pokedex.voltlet.types, ['Electric', 'Fairy']);
		({ loaded: copy } = await Dexes.putEntry(copy, { name: 'Voltlet', types: ['Electric'] }));
		assert.equal(copy.entries.get('voltlet').trackdex, id('Mocha Dex'));
		assert.deepEqual(copy.entries.get('voltlet').data, { name: 'Voltlet', types: ['Electric'] });
		await Dexes.putEntry(source, { name: 'Voltlet', types: ['Electric', 'Dragon'], weightkg: 12 });
		copy = byName('copydex');
		assert.deepEqual(copy.data.Pokedex.voltlet.types, ['Electric']);
		assert.equal(copy.data.Pokedex.voltlet.weightkg, 12);

		result = await Dexes.forkEntry(copy, byName('mochadex'), 'Pokedex', 'Voltlet');
		assert.deepEqual(result.loaded.data.Pokedex.voltlet.types, ['Electric']);
		await assert.rejects(Dexes.forkEntry(byName('mochadex'), byName('copydex'), 'Moves', 'Volt Jab'),
			/already has its own version of the move Volt Jab. Delete it first/);

		const whole = await Dexes.createDex(editor, 'Whole Copy', 'gen9');
		result = await Dexes.forkEntry(whole, byName('mochadex'), 'Pokedex', 'Voltlet');
		result = await Dexes.forkEntry(result.loaded, byName('mochadex'), 'Items', 'Volt Orb');
		assert.equal(result.loaded.entries.get('voltlet').trackdex, id('Mocha Dex'));
		assert.deepEqual(result.loaded.data.Pokedex.voltlet.types, ['Electric', 'Dragon']);

		({ loaded: source } = await Dexes.putEffect(byName('mochadex'), 'Items', { name: 'Volt Orb', spriteFrom: 'Leftovers' }));
		assert.equal(source.dex.items.get('Volt Orb').spritenum, Dex.items.get('Leftovers').spritenum);
		assert.equal(byName('wholecopy').dex.items.get('Volt Orb').spritenum, Dex.items.get('Leftovers').spritenum);
	});

	it('should build a copy from its original as it is now, with only its own edits on top, until it is made static', async () => {
		await fixture({ effects: true });
		let source = byName('mochadex');
		({ loaded: source } = await Dexes.putEntry(source, {
			name: 'Voltlet', baseStats: { hp: 40, atk: 60, def: 40, spa: 60, spd: 50, spe: 90 }, abilities: { 0: 'Static', H: 'Lightning Rod' },
		}));
		let copy = (await Dexes.forkEntry(await Dexes.createDex(editor, 'Copy Dex', 'gen9'), source, 'Pokedex', 'Voltlet')).loaded;
		const follower = (await Dexes.forkEntry(await Dexes.createDex(editor, 'Follower Dex', 'gen9'), source, 'Pokedex', 'Voltlet')).loaded;
		assert.equal(follower.entries.get('voltlet').trackdex, id('Mocha Dex'));
		({ loaded: copy } = await Dexes.putEntry(copy, {
			name: 'Voltlet', baseStats: { hp: 40, atk: 120, def: 40, spa: 60, spd: 50, spe: 90 }, learnset: { protect: null },
		}));
		({ loaded: copy } = await Dexes.putEffect(copy, 'Moves', { name: 'Volt Jab', basePower: 90 }));
		assert.deepEqual(copy.entries.get('voltlet').data.baseStats, { atk: 120 });
		({ loaded: source } = await Dexes.putEntry(source, {
			name: 'Voltlet', baseStats: { hp: 40, atk: 60, def: 40, spa: 60, spd: 50, spe: 130 }, abilities: { 0: 'Static' },
			learnset: { thunderbolt: ['9M'] },
		}));
		({ loaded: source } = await Dexes.putEffect(source, 'Moves', { name: 'Volt Jab', type: 'Steel' }));
		copy = byName('copydex');
		const voltlet = copy.dex.species.get('Voltlet');
		assert.deepEqual([voltlet.baseStats.atk, voltlet.baseStats.spe, voltlet.abilities.H], [120, 130, undefined]);
		assert(copy.dex.data.Learnsets.voltlet.learnset.thunderbolt);
		assert(!copy.dex.data.Learnsets.voltlet.learnset.protect);
		assert.deepEqual([copy.dex.moves.get('Volt Jab').type, copy.dex.moves.get('Volt Jab').basePower], ['Steel', 90]);

		copy = await Dexes.resetEntries(copy, 'Pokedex', ['Voltlet']);
		assert.equal(copy.entries.get('voltlet').trackdex, id('Mocha Dex'));
		assert.equal(copy.dex.species.get('Voltlet').baseStats.atk, 60);
		({ loaded: copy } = await Dexes.putEntry(copy, { name: 'Voltlet', weightkg: 50 }));
		copy = await Dexes.freeze(copy, 'Pokedex', ['Voltlet']);
		assert.deepEqual([copy.entries.get('voltlet').trackdex, copy.entries.get('voltlet').origin.dexid], [null, id('Mocha Dex')]);
		assert.equal(git('copydex', 'log', '-1', '--format=%s'), 'make Voltlet static');
		await Dexes.putEntry(byName('mochadex'), { name: 'Voltlet', types: ['Water'] });
		const frozen = byName('copydex').dex.species.get('Voltlet');
		assert.deepEqual([frozen.types, frozen.weightkg, frozen.baseStats.spe], [['Electric', 'Steel'], 50, 130]);
		assert(byName('copydex').dex.data.Learnsets.voltlet.learnset.thunderbolt);
		await assert.rejects(Dexes.freeze(byName('copydex'), 'Pokedex', ['Voltlet']), /follows another dex/);
		copy = await Dexes.resetEntries(byName('copydex'), 'Pokedex', ['Voltlet']);
		assert(!copy.entries.has('voltlet'));

		let still = await Dexes.createDex(editor, 'Static Copy', 'gen9');
		still = (await Dexes.forkEntry(still, byName('mochadex'), 'Pokedex', 'Voltlet', true)).loaded;
		assert.equal(still.entries.get('voltlet').trackdex, null);
		assert.equal(Dexes.originName(still.entries.get('voltlet').origin), 'Mocha Dex');
		await Dexes.putEntry(byName('mochadex'), { name: 'Voltlet', types: ['Fire'] });
		assert.deepEqual(byName('staticcopy').dex.species.get('Voltlet').types, ['Water']);

		await Dexes.resetEntries(byName('mochadex'), 'Pokedex', ['Voltlet']);
		const kept = byName('followerdex');
		assert.deepEqual([kept.entries.get('voltlet').trackdex, kept.entries.get('voltlet').origin.dexid], [null, id('Mocha Dex')]);
		assert.equal(git('followerdex', 'log', '-1', '--format=%s'), 'keep Voltlet from Mocha Dex');
		assert.deepEqual(kept.dex.species.get('Voltlet').types, ['Fire']);
		await Dexes.deleteDex(byName('mochadex'));
		assert.deepEqual(byName('staticcopy').dex.species.get('Voltlet').types, ['Water']);
	});

	it('should keep only changed stats and ability slots of a Pokemon from its world', async () => {
		await fixture();
		let loaded = byName('mochadex');
		const pikachu = Dex.species.get('Pikachu');
		({ loaded } = await Dexes.putEntry(loaded, {
			name: 'Pikachu', baseStats: { ...pikachu.baseStats, atk: 99 }, abilities: { 0: 'Static' },
		}));
		assert.deepEqual(loaded.entries.get('pikachu').data.baseStats, { atk: 99 });
		assert.deepEqual(loaded.entries.get('pikachu').data.abilities, { H: null });
		const edited = loaded.dex.species.get('Pikachu');
		assert.deepEqual(edited.baseStats, { ...pikachu.baseStats, atk: 99 });
		assert.deepEqual(edited.abilities, { 0: 'Static' });
	});

	it('should add copies from an official dex that follow it, or static ones', async () => {
		let source = await Dexes.createDex(owner, 'Source Dex', 'gen9');
		({ loaded: source } = await Dexes.putEntry(source, { name: 'Okmon', inheritsFrom: 'Pikachu' }));
		({ loaded: source } = await Dexes.putEffect(source, 'Moves', { name: 'Ok Move', type: 'Fire' }));
		({ loaded: source } = await Dexes.putEffect(source, 'Moves', { name: 'Yes Move', type: 'Water' }));
		source = await Dexes.setOfficial(source, true);
		const target = await Dexes.createDex(owner, 'Target Dex', 'gen9');
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const edit = input => crqHandlers.dexedit.call({ connection: {} }, `${target.row.dexid}, ${JSON.stringify(input)}`, owner);
		const added = await edit({ addpokemon: { from: source.row.dexid, names: ['Okmon'], static: true }, addmove: { from: source.row.dexid, names: ['Ok Move'] } });
		assert.equal(added.error, undefined);
		assert.deepEqual(added.entries.copies.Pokedex.okmon, { dex: 'Source Dex', follows: false, edited: false });
		assert.deepEqual(added.entries.copies.Moves.okmove, { dex: 'Source Dex', follows: true, edited: false });
		const edited = await edit({ move: { name: 'Ok Move', basePower: 40 } });
		assert.deepEqual(edited.entries.copies.Moves.okmove, { dex: 'Source Dex', follows: true, edited: true });
		const frozen = await edit({ freezemove: ['Ok Move'] });
		assert.deepEqual(frozen.entries.copies.Moves.okmove, { dex: 'Source Dex', follows: false, edited: false });
		assert.equal(byName('targetdex').dex.moves.get('Ok Move').basePower, 40);
		const followed = await edit({ addmove: { from: source.row.dexid, names: ['Yes Move'] } });
		assert.equal(followed.entries.copies.Moves.yesmove.follows, true);
		await Dexes.setSprite(owner, byName('sourcedex'), 'Okmon', 'front', png(72, 72));
		const front = Dexes.clientData(byName('targetdex')).sprites.okmon?.front;
		await Dexes.deleteDex(await Dexes.setOfficial(byName('sourcedex'), false));
		const kept = byName('targetdex');
		assert.equal(kept.dex.moves.get('Yes Move').type, 'Water');
		assert.equal(kept.effects.Moves.get('yesmove').trackdex, null);
		assert.equal(kept.entries.get('okmon').origin.dexid, null);
		assert.equal(kept.dex.species.get('Okmon').exists, true);
		assert(front);
		assert.equal(Dexes.clientData(kept).sprites.okmon?.front, undefined);
		assert.deepEqual(kept.stale, ["Okmon's sprites from a deleted dex are missing."]);
		assert.deepEqual(Dexes.clientData(kept).missingSprites, { Pokedex: ['okmon'] });
		const cleared = await Dexes.setSprite(owner, kept, 'Okmon', 'front', null);
		assert.deepEqual([cleared.stale, cleared.entries.get('okmon').sprites, Dexes.clientData(cleared).missingSprites], [[], {}, undefined]);
		await assert.rejects(Dexes.setSprite(owner, cleared, 'Okmon', 'front', null), /has no front sprite/);
	});

	it('should not let dexes follow each other, or a dex set in them', async () => {
		let alpha = await Dexes.createDex(owner, 'Alpha Dex', 'gen9');
		({ loaded: alpha } = await Dexes.putEntry(alpha, { name: 'Alphamon', inheritsFrom: 'Pikachu' }));
		let beta = await Dexes.createDex(owner, 'Beta Dex', 'gen9');
		({ loaded: beta } = await Dexes.putEntry(beta, { name: 'Betamon', inheritsFrom: 'Eevee' }));
		await Dexes.forkEntry(beta, alpha, 'Pokedex', 'Alphamon');
		await Dexes.putEntry(byName('alphadex'), { name: 'Alphamon', types: ['Ghost'] });
		assert.deepEqual(byName('betadex').dex.species.get('Alphamon').types, ['Ghost']);
		await assert.rejects(Dexes.forkEntry(byName('alphadex'), byName('betadex'), 'Pokedex', 'Betamon'), /can't follow that/);
		alpha = (await Dexes.forkEntry(byName('alphadex'), byName('betadex'), 'Pokedex', 'Betamon', true)).loaded;
		assert(alpha.dex.species.get('Betamon').exists);
		await assert.rejects(Dexes.setBase(byName('alphadex'), id('Beta Dex')), /would loop/);
		let gamma = await Dexes.createDex(owner, 'Gamma Dex', id('Alpha Dex'));
		({ loaded: gamma } = await Dexes.putEntry(gamma, { name: 'Gammamon', inheritsFrom: 'Pikachu' }));
		await assert.rejects(Dexes.forkEntry(byName('alphadex'), gamma, 'Pokedex', 'Gammamon'), /can't follow that/);
		const still = await Dexes.forkEntry(byName('alphadex'), byName('gammadex'), 'Pokedex', 'Gammamon', true);
		assert.equal(still.loaded.entries.get('gammamon').trackdex, null);
	});

	it('should delete a sprite from the dexes that follow it or refer to it', async () => {
		await fixture({ sprites: true, effects: true, copies: true });
		const uploadid = byName('mochadex').entries.get('voltlet').sprites.front;
		const front = dexid => Dexes.clientData(byName(dexid)).sprites.voltlet?.front;
		assert.equal(front('copydex'), uploadid);
		await Dexes.freeze(byName('wholecopy'), 'Pokedex', ['Voltlet']);
		assert.equal(front('wholecopy'), uploadid);
		assert(!fs.existsSync(`${repoOf('wholecopy')}/sprites`));
		await assert.rejects(Dexes.setSprite(editor, byName('copydex'), 'Voltlet', 'front', null), /comes from Mocha Dex/);
		await Dexes.setSprite(owner, byName('mochadex'), 'Voltlet', 'front', null);
		assert.deepEqual([front('mochadex'), front('copydex'), front('wholecopy')], [undefined, undefined, undefined]);
		assert.deepEqual(byName('wholecopy').stale, []);
		assert(!fs.existsSync(`${repoOf('mochadex')}/sprites/front/voltlet.png`));
		const loaded = await Dexes.setSprite(owner, byName('mochadex'), 'Voltlet', 'front', png(96, 96));
		assert.equal(loaded.entries.get('voltlet').sprites.front, uploadid);
		assert.deepEqual([front('copydex'), front('wholecopy')], [uploadid, uploadid]);
		await Dexes.deletePokemon(byName('mochadex'), ['Voltlet']);
		const pinned = byName('copydex').entries.get('voltlet');
		assert.deepEqual([pinned.trackdex, pinned.sprites, byName('copydex').stale], [null, {}, []]);
		assert.deepEqual(byName('wholecopy').stale, ["Voltlet's sprites from Mocha Dex are missing."]);
		await Dexes.setSprite(editor, byName('wholecopy'), 'Voltlet', 'back', null);
		assert.deepEqual([byName('wholecopy').entries.get('voltlet').sprites, byName('wholecopy').stale], [{}, []]);
	});

	it('should never read a deleted dex\'s name as a dex number', async () => {
		let source = await Dexes.createDex(owner, 'remix-2', 'gen9');
		({ loaded: source } = await Dexes.putEntry(source, { name: 'Remixmon', inheritsFrom: 'Pikachu' }));
		const target = await Dexes.createDex(owner, 'Target Dex', 'gen9');
		await Dexes.forkEntry(target, source, 'Pokedex', 'Remixmon', true);
		await Dexes.deleteDex(byName('remix2'));
		assert.match(fs.readFileSync(`${repoOf('targetdex')}/pokedex.ts`, 'utf8'), /origin: \{\s*dex: "remix-2",?\s*\}/);
		const folder = Files.folderOf(byName('targetdex').row);
		const stored = await Files.loadDex(byName('targetdex').row, `${folder}/repo`, async () => {});
		assert.deepEqual(stored.entries.get('remixmon').origin, { dexid: null, dex: 'remix-2', name: 'Remixmon' });
	});

	it('should refer to sprites in other dexes by name and number, through chains, and warn when they go missing', async () => {
		await fixture({ sprites: true, effects: true, copies: true });
		const mocha = byName('mochadex').row.dexid;
		const ref = `mochadex-${mocha.slice(1)}/voltlet`;
		assert.deepEqual([Dexes.refTarget(ref), Dexes.refTarget('d17'), Dexes.refTarget('Remix-2')], [[mocha, 'voltlet'], ['d17', undefined], [null, undefined]]);
		let loaded = await Dexes.setSprite(owner, byName('mochadex'), 'Volt Orb', 'item', png(24, 24));
		const orb = loaded.effects.Items.get('voltorb').sprites.item;
		await Dexes.freeze(byName('wholecopy'), 'Pokedex', ['Voltlet']);
		const chain = await Dexes.createDex(editor, 'Chain Dex', 'gen9');
		await Dexes.forkEntry(chain, byName('wholecopy'), 'Pokedex', 'Voltlet', true);
		await Dexes.forkEntry(byName('chaindex'), byName('mochadex'), 'Items', 'Volt Orb', true);
		const sprites = name => JSON.parse(fs.readFileSync(`${repoOf(name)}/sprites.json`, 'utf8'));
		assert.equal(sprites('wholecopy').voltlet, ref);
		assert.equal(sprites('chaindex').voltlet, `wholecopy-${id('wholecopy').slice(1)}/voltlet`);
		assert.deepEqual(sprites('chaindex').voltorb, { item: `mochadex-${mocha.slice(1)}/voltorb` });
		const front = dexid => Dexes.clientData(byName(dexid)).sprites.voltlet?.front;
		assert.equal(front('chaindex'), byName('mochadex').entries.get('voltlet').sprites.front);
		loaded = await Dexes.setSprite(owner, byName('mochadex'), 'Voltlet', 'front', png(64, 64));
		assert.deepEqual([front('wholecopy'), front('chaindex')], [loaded.entries.get('voltlet').sprites.front, loaded.entries.get('voltlet').sprites.front]);
		assert.equal(Dexes.clientData(byName('chaindex')).itemSprites.voltorb, orb);
		assert.equal(Dexes.spritesUsed(EDITOR), 0);
		const commits = git('wholecopy', 'rev-list', '--count', 'HEAD');
		await Dexes.setName(byName('mochadex'), 'Latte Dex');
		assert.equal(git('wholecopy', 'rev-list', '--count', 'HEAD'), commits);
		assert.equal(sprites('wholecopy').voltlet, ref);
		const folder = Files.folderOf(byName('wholecopy').row);
		const stored = await Files.loadDex((await Files.readDex(folder)).row, `${folder}/repo`, async () => {});
		assert.equal(stored.entries.get('voltlet').sprites['*'], `${mocha}/voltlet`);
		assert.equal(front('chaindex'), loaded.entries.get('voltlet').sprites.front);
		loaded = await Dexes.setSprite(owner, byName('lattedex'), 'Volt Orb', 'item', null);
		assert.equal(loaded.effects.Items.get('voltorb').sprites.item, undefined);
		assert.equal(Dexes.clientData(byName('chaindex')).itemSprites?.voltorb, undefined);
		assert.deepEqual(byName('chaindex').stale, ["Volt Orb's item sprite from Latte Dex is missing."]);
		assert.deepEqual(Dexes.clientData(byName('chaindex')).missingSprites, { Items: ['voltorb'] });
		await Dexes.setSprite(editor, byName('chaindex'), 'Volt Orb', 'item', null);
		assert.deepEqual([byName('chaindex').effects.Items.get('voltorb').sprites, byName('chaindex').stale], [{}, []]);
		const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dexref-'));
		fs.cpSync(`${folder}/repo`, scratch, { recursive: true });
		fs.writeFileSync(`${scratch}/sprites.json`, JSON.stringify({ voltlet: 'mochadex/voltlet' }));
		await assert.rejects(Files.loadDex(byName('wholecopy').row, scratch, async () => {}), /write mochadex-N\./);
		fs.rmSync(scratch, { recursive: true });
	});

	it('should list a dex\'s custom and modified entries, count them, and answer every request about it', async () => {
		await fixture({ sprites: true, effects: true });
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const mocha = id('Mocha Dex');
		const entries = await crqHandlers.dexentries.call(null, mocha, owner);
		assert.equal(entries.query, mocha);
		assert.deepEqual(entries.custom.Moves.sort(), ['scorchsoak', 'shield', 'voltjab']);
		assert.deepEqual(entries.modified.Moves, []);
		assert.deepEqual(entries.modified.Abilities, ['intimidate']);
		assert.deepEqual(entries.custom.Items, ['voltorb']);
		assert.deepEqual(entries.modified.Items, ['choicescarf']);
		assert(entries.Moves.includes('voltjab') && entries.Moves.includes('thunderbolt'));
		assert.equal(await crqHandlers.dexentries.call(null, mocha, owner).then(again => again.Moves), entries.Moves);

		const [dex] = await crqHandlers.dexes.call({ connection: {} }, 'mocha dex', owner);
		const moves = dex.counts.find(count => count.table === 'Moves');
		assert.deepEqual([moves.custom, moves.modified, moves.total], [3, 0, entries.Moves.length]);
		assert.equal(moves.customIds, undefined);

		assert.deepEqual(await crqHandlers.dexentries.call(null, 'nosuchdex', owner), { query: 'nosuchdex', missing: true });
		const effect = await crqHandlers.dexeffect.call(null, `${mocha}, move, protect`, owner);
		assert.equal(effect.query, `${mocha}, move, protect`);
		assert.equal(effect.dexid, mocha);
		assert(effect.source.some(([path, code]) => path === 'condition.onTryHit' && code.startsWith('onTryHit(')));
		const scorch = await crqHandlers.dexeffect.call(null, `${mocha}, move, scorchsoak`, owner);
		assert(scorch.source.find(([path]) => path === 'onHit')[1].includes('"Fire"'));

		const crashlog = Monitor.crashlog;
		Dexes.dexes.set('dbroken', { row: { dexid: 'dbroken', name: 'Broken' } });
		Monitor.crashlog = () => {};
		try {
			assert.deepEqual(await crqHandlers.dexentries.call(null, 'dbroken', owner), {
				query: 'dbroken', error: 'Something went wrong. Try again.',
			});
		} finally {
			Dexes.dexes.delete('dbroken');
			Object.assign(Monitor, { crashlog });
		}
	});

	it('should edit conditions only through what needs them, and copy a Pokemon\'s own condition with it', async () => {
		await fixture();
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const mocha = id('Mocha Dex');
		const edit = input => crqHandlers.dexedit.call({ connection: {} }, `${mocha}, ${JSON.stringify(input)}`, owner);
		const [dex] = await crqHandlers.dexes.call({ connection: {} }, 'mocha dex', owner);
		assert(!dex.counts.some(count => count.table === 'Conditions'));

		const wisp = await crqHandlers.dexeffect.call(null, `${mocha}, move, willowisp`, owner);
		assert(wisp.conditions.brn.users.includes('Will-O-Wisp') && wisp.conditions.brn.users.includes('Scald'));
		assert(wisp.conditions.brn.handlers.length);
		const burn = await crqHandlers.dexeffect.call(null, `${mocha}, condition, brn`, owner);
		assert.deepEqual(burn.users, wisp.conditions.brn.users);
		assert.equal(burn.conditions, undefined);

		assert.match((await edit({ condition: { name: 'Hot Sauce', duration: 3 } })).error, /come with what needs them/);
		assert.equal((await edit({ condition: { name: 'brn', noCopy: true } })).error, undefined);

		assert.equal((await edit({ pokemon: { name: 'Arceon', inheritsFrom: 'Arceus' } })).error, undefined);
		let loaded = byName(mocha);
		assert.equal(loaded.dex.data.Conditions.arceon.name, 'Arceon');
		assert.equal(typeof loaded.dex.species.get('Arceon').onType, 'function');
		const arceon = await crqHandlers.dexeffect.call(null, `${mocha}, condition, arceon`, owner);
		assert(arceon.handlers.some(handler => handler.path === 'onType'));
		assert.equal((await edit({ pokemon: { name: 'Arceon', types: ['Fire'] } })).error, undefined);
		assert.equal((await edit({ deletepokemon: ['Arceon'] })).error, undefined);
		loaded = byName(mocha);
		assert.equal(loaded.dex.data.Conditions.arceon, undefined);
		assert(!loaded.effects.Conditions.has('arceon'));
	});

	it('should credit accounts and names on a sprite, letting only its dex\'s editors change them', async () => {
		await fixture({ sprites: true, editorAccess: true });
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const mocha = id('Mocha Dex');
		const loaded = await Dexes.setSprite(owner, byName(mocha), 'Voltlet', 'back', png(96, 96), { artist: 'Old Artist' });
		const { front, back } = loaded.entries.get('voltlet').sprites;
		const profile = account => ({
			discordid: account, name: account === OWNER ? 'Dex Owner' : 'Dex Editor', names: [], username: 'handle',
			globalname: null, avatar: `https://cdn.example/${account}.png`,
		});
		LoginServer.request = async (action, data) => {
			if (action === 'discord/profiles') return [{ profiles: data.ids.split(',').filter(each => [OWNER, EDITOR].includes(each)).map(profile) }];
			if (action === 'discord/search') return [{ profiles: /edit/i.test(data.query) ? [profile(EDITOR)] : [] }];
			if (action === 'discord/names') return [{ discordid: EDITOR }];
			return [null];
		};
		try {
			const call = (cmd, target, who = owner) => crqHandlers[cmd].call({ connection: {} }, target, who);
			const set = (credits, who) => call('dexsetcredits', `${front}, ${JSON.stringify({ credits })}`, who);
			const listed = await call('dexcredits', `${front},${back}`);
			const ownerCredit = { account: OWNER, name: 'Dex Owner', username: 'handle', avatar: `https://cdn.example/${OWNER}.png` };
			assert.deepEqual(listed.credits, { [front]: [ownerCredit], [back]: [{ name: 'Old Artist' }] });
			assert.deepEqual([listed.account, listed.editable], [OWNER, { [front]: true, [back]: true }]);
			assert.deepEqual((await call('dexcredits', front, editor)).editable, { [front]: true });

			const editorCredit = { account: EDITOR, name: 'Dex Editor', username: 'handle', avatar: `https://cdn.example/${EDITOR}.png` };
			const saved = await set([{ account: EDITOR }, { name: 'Some Artist' }, { name: 'some artist' }, { account: EDITOR }]);
			assert.deepEqual(saved.credits, [editorCredit, { name: 'Some Artist' }]);
			assert.deepEqual((await call('dexcredits', front)).credits[front], saved.credits);
			assert.match((await set([{ account: '999' }])).error, /doesn't exist/);
			assert.match((await set([{ name: '  ' }])).error, /needs an account/);
			assert.match((await set(new Array(9).fill({ name: 'X' }).map((each, i) => ({ name: `X${i}` })))).error, /at most 8/);
			assert.equal(git(mocha, 'log', '-1', '--format=%an|%s'), 'Dex Owner|credit front/voltlet.png');
			await Dexes.setEditor(byName(mocha), 'Dex Editor', false);
			assert.deepEqual((await call('dexcredits', front, editor)).editable, { [front]: false });
			assert.match((await set([{ name: 'Someone Else' }], editor)).error, /Only editors of Mocha Dex/);
			assert.deepEqual((await set([{ name: 'Some Artist' }], editor)).credits, [{ name: 'Some Artist' }]);
			assert.equal(git(mocha, 'log', '-1', '--format=%an|%s'), 'Dex Editor|credit front/voltlet.png');
			assert.match((await set([], editor)).error, /Only editors of Mocha Dex/);
			await Dexes.setEditor(byName(mocha), 'Dex Editor', true);

			assert.deepEqual((await set([], owner)).credits, []);
			assert.deepEqual((await call('dexcredits', back)).credits[back], [{ name: 'Old Artist' }]);
			const suggested = (await call('dexcreditsearch', `${mocha}, `)).profiles.map(each => each.account);
			assert.deepEqual(suggested.sort(), [OWNER, EDITOR].sort());
			assert.deepEqual((await call('dexcreditsearch', `${mocha}, Editor`)).profiles, [editorCredit]);
			assert.deepEqual((await call('dexeditors', mocha)).people.map(each => each.account), [OWNER, EDITOR]);
		} finally {
			LoginServer.request = request;
		}
	});

	it('should count only what exists in a dex\'s generation, and tell outright bans from tag bans', async () => {
		await fixture();
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		let loaded = await Dexes.createDex(owner, 'Old Dex', 'gen7');
		const entries = await crqHandlers.dexentries.call(null, loaded.row.dexid, owner);
		assert(entries.Items.includes('leftovers'));
		assert(!entries.Items.includes('heavydutyboots'));
		assert(!entries.Moves.includes('dynamaxcannon'));

		({ loaded } = await Dexes.putFormat(loaded, { name: 'OU', ruleset: ['Standard'], banlist: ['Uber', 'Pikachu'] }));
		const details = Dexes.formatDetails(formatOf('Old Dex', 'OU'));
		assert(details.outright.includes('pikachu'));
		assert(details.banned.pokemon.includes('mewtwo'));
		assert(!details.outright.includes('mewtwo'));
		assert(details.legal.pokemon.includes('bulbasaur'));

		({ loaded } = await Dexes.putType(loaded, { name: 'Cosmic', damageTaken: { Dark: 2 } }));
		await assert.rejects(Dexes.putType(loaded, { name: 'Cosmic', color: '#3b3f8f' }), /isn't something you can set/);
		await assert.rejects(Dexes.putType(loaded, { name: 'Cosmic', removed: true }), /Delete Cosmic instead/);

		({ loaded } = await Dexes.putType(loaded, { name: 'Fairy', attacks: { Cosmic: 2 }, removed: true }));
		assert(!loaded.dex.types.names().includes('Fairy'));
		assert.equal(loaded.dex.getEffectiveness('Fairy', 'Dragon'), 0);
		assert.equal(loaded.dex.getEffectiveness('Dragon', 'Fairy'), 0);
		assert.equal(loaded.dex.getImmunity('Dragon', 'Fairy'), true);
		assert.equal(loaded.dex.getEffectiveness('Fairy', 'Cosmic'), 0);
		assert(!('Cosmic' in loaded.dex.types.get('Fairy').damageTaken));
		({ loaded } = await Dexes.putType(loaded, { name: 'Fairy', removed: null }));
		assert(loaded.dex.types.names().includes('Fairy'));
		assert.equal(loaded.dex.getEffectiveness('Fairy', 'Dragon'), 1);
		assert.equal(loaded.dex.getEffectiveness('Fairy', 'Cosmic'), 1);
		loaded = await Dexes.resetEntries(loaded, 'TypeChart', ['Fairy']);
		assert.equal(loaded.dex.getEffectiveness('Fairy', 'Cosmic'), 0);

		loaded = await Dexes.setSprite(owner, loaded, 'water', 'type', png(32, 14));
		const water = Dexes.clientData(loaded);
		assert(water.images[water.typeSprites.water]);
		({ loaded } = await Dexes.putType(loaded, { name: 'Water', damageTaken: { Fire: 1 } }));
		assert(Dexes.clientData(loaded).typeSprites.water);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Shadow', 'type', png(32, 14)), /has no type called/);
		await assert.rejects(Dexes.setSprite(owner, loaded, 'Water', 'type', png(65, 14)), /must be 32x14/);
		loaded = await Dexes.setSprite(owner, loaded, 'Water', 'type', null);
		assert(!Dexes.clientData(loaded).typeSprites);
		await Dexes.deleteDex(byName('olddex'));
	});

	it('should make chained formes, types, many Pokemon at once, and formats from existing ones', async () => {
		await fixture({ copy: true });
		let loaded = await Dexes.createDex(owner, 'Forme Dex', 'gen9');
		({ loaded } = await Dexes.putType(loaded, {
			name: 'Cosmic', damageTaken: { Dark: 2, sandstorm: 0 }, attacks: { Steel: 0.5 },
		}));
		assert.equal(loaded.dex.getEffectiveness('Dark', 'Cosmic'), 1);
		assert.equal(loaded.dex.getEffectiveness('Cosmic', 'Steel'), -1);
		assert(loaded.dex.types.get('Cosmic').damageTaken.sandstorm === 3);
		await assert.rejects(Dexes.putType(loaded, { name: 'Cosmic', attacks: { Steel: 3 } }), /must be one of/);

		({ loaded } = await Dexes.putEntries(loaded, [
			{
				name: 'Venusaur-Delta', baseSpecies: 'Venusaur', inheritsFrom: 'Venusaur', types: ['Fairy', 'Cosmic'],
				learnset: { protect: ['9M'], moonblast: ['9M'] },
			},
			{ name: 'Venusaur-Delta-Mega', baseSpecies: 'Venusaur-Delta', inheritsFrom: 'Venusaur-Mega', types: ['Fairy', 'Cosmic'] },
		]));
		loaded = await Dexes.setOfficial(loaded, true);
		({ loaded } = await Dexes.putEffect(loaded, 'Items', {
			name: 'Delta Venusaurite', inheritsFrom: 'Venusaurite', megaStone: { 'Venusaur-Delta': 'Venusaur-Delta-Mega' },
		}));
		await assert.rejects(Dexes.putEntry(loaded, { name: 'Bulbasaur-X', baseSpecies: 'Venusaur' }), /like "Venusaur-/);
		await assert.rejects(Dexes.putEntry(loaded, { name: 'Venusaur', baseSpecies: 'Bulbasaur' }), /can't change/);
		await assert.rejects(Dexes.resetEntries(loaded, 'TypeChart', ['Cosmic']), /isn't in this dex/);
		await assert.rejects(Dexes.resetEntries(loaded, 'Pokedex', ['Venusaur-Delta']), /isn't in this dex/);

		const { dex } = loaded;
		assert.deepEqual(dex.items.get('Delta Venusaurite').megaStone, { 'Venusaur-Delta': 'Venusaur-Delta-Mega' });
		const mega = dex.species.get('Venusaur-Delta-Mega');
		assert.deepEqual([mega.num, mega.forme, mega.battleOnly, mega.requiredItem], [3, 'Mega', 'Venusaur-Delta', 'Delta Venusaurite']);
		assert.deepEqual(dex.species.get('Venusaur').formeOrder.slice(-2), ['Venusaur-Delta', 'Venusaur-Delta-Mega']);
		assert(dex.species.get('Venusaur').otherFormes.includes('Venusaur-Delta'));
		assert.deepEqual(dex.species.get('Venusaur-Delta').otherFormes, ['Venusaur-Delta-Mega']);
		assert.equal(Dex.species.get('Venusaur').formeOrder.includes('Venusaur-Delta'), false);

		let formatid;
		({ loaded, formatid } = await Dexes.putFormat(loaded, { name: 'OU', from: 'gen9ou' }));
		assert.deepEqual(loaded.formats.get(formatid).ruleset, Dex.formats.get('gen9ou').ruleset);
		assert.deepEqual(loaded.formats.get(formatid).banlist, Dex.formats.get('gen9ou').banlist);
		assert.deepEqual(Dexes.formatDetails(formatid).tiercolumns, ['singles']);
		assert.equal(Dexes.formatDetails(formatid).tierview, '');
		({ loaded } = await Dexes.putFormat(loaded, { name: 'OU', tierview: 'dexorder' }));
		assert.equal(Dexes.formatDetails(formatid).tierview, 'dexorder');
		await assert.rejects(Dexes.putFormat(loaded, { name: 'OU', tierview: 'ubers' }), /"tierview" must be one of/);
		({ loaded } = await Dexes.putFormat(loaded, { name: 'OU', tierview: null }));
		assert.equal(loaded.formats.get(formatid).tierview, undefined);
		await assert.rejects(Dexes.putFormat(loaded, { name: 'Random', from: 'gen9randombattle' }), /isn't a random battle/);
		const delta = { species: 'Venusaur-Delta', ability: 'Overgrow', moves: ['moonblast'], evs: { hp: 4 }, nature: 'Modest' };
		const validator = TeamValidatorAsync.get(formatid);
		assert.equal((await validator.validateTeam(Teams.pack([{ ...delta, item: 'Delta Venusaurite' }]))).charAt(0), '1');
		const clause = await validator.validateTeam(Teams.pack([delta, { ...delta, species: 'Venusaur', moves: ['gigadrain'] }]));
		assert(clause.includes('Species Clause'));
		const battle = new (require('../../dist/sim/battle').Battle)({ formatid, seed: [1, 2, 3, 4] });
		battle.setPlayer('p1', { team: Teams.pack([{ ...delta, item: 'Delta Venusaurite' }]) });
		battle.setPlayer('p2', { team: Teams.pack([{ ...delta, item: 'Venusaurite' }]) });
		assert.equal(battle.p1.pokemon[0].canMegaEvo, 'Venusaur-Delta-Mega');
		assert.equal(battle.p2.pokemon[0].canMegaEvo, null);
		battle.destroy();

		let tera;
		({ loaded, formatid: tera } = await Dexes.putFormat(loaded, { name: 'Tera', ruleset: ['Standard', 'Official Tera Types'] }));
		const teraValidator = TeamValidatorAsync.get(tera);
		assert.equal((await teraValidator.validateTeam(Teams.pack([delta]))).charAt(0), '1');
		assert.match(await teraValidator.validateTeam(Teams.pack([{ ...delta, teraType: 'Cosmic' }])), /Tera Type can't be Cosmic/);
		assert.equal((await validator.validateTeam(Teams.pack([{ ...delta, teraType: 'Cosmic' }]))).charAt(0), '1');

		let custom;
		({ loaded, formatid: custom } = await Dexes.putFormat(loaded, { name: 'Free Game', from: 'gen9customgame' }));
		assert(Dex.formats.get(custom).debug);
		assert.equal(Dex.formats.get(custom).battle.trunc, Math.trunc);
		({ loaded } = await Dexes.putFormat(loaded, { name: 'Free Game', debug: false }));
		assert.equal(Dex.formats.get(custom).battle, undefined);

		const { copied } = await Dexes.forkEntry(byName('copydex'), loaded, 'Pokedex', 'Venusaur-Delta-Mega');
		assert.deepEqual(copied.sort(), ['Pokemon Venusaur-Delta', 'Pokemon Venusaur-Delta-Mega', 'type Cosmic']);
		assert.equal(byName('copydex').dex.getEffectiveness('Cosmic', 'Steel'), -1);
		await Dexes.deleteDex(loaded);
	});

	it('should run a format on its own mod', async () => {
		await fixture();
		let loaded = byName('mochadex');
		({ loaded } = await Dexes.putEntry(loaded, { name: 'Voltling', inheritsFrom: 'Pichu', learnset: { spore: ['9L1'] } }));
		({ loaded } = await Dexes.putEntry(loaded, { name: 'Voltlet', prevo: 'Voltling' }));
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', { name: 'Volt Jab', type: 'Electric', category: 'Physical', basePower: 70, pp: 40 }));
		const ou = formatOf('Mocha Dex', 'OU');
		const mods = Dexes.formatDetails(ou).mods.map(mod => mod.id);
		assert.deepEqual(mods.slice(0, 2), ['', 'champions']);
		assert(mods.includes('mixandmega'));
		assert.equal(Dexes.formatDetails(ou).mod, 'gen9');

		let formatid;
		({ loaded, formatid } = await Dexes.putFormat(loaded, {
			name: 'Champions', ruleset: ['Flat Rules'], gameType: 'doubles', mod: 'champions',
		}));
		const engineDex = Dex.forFormat(Dex.formats.get(formatid));
		assert(engineDex.currentMod.startsWith('champions'));
		assert.equal(Dexes.formatDetails(formatid).mod, 'champions');
		assert.equal(Dexes.battleData(formatid).engine, 'champions');
		assert.deepEqual(engineDex.species.getLearnsetData('voltlet').learnset.spore, ['9L1']);
		assert.equal(loaded.dex.species.getLearnsetData('voltlet').learnset.spore, undefined);
		assert.equal(engineDex.moves.get('Volt Jab').pp, 20);
		assert.equal(loaded.dex.moves.get('Volt Jab').pp, 40);
		const result = await TeamValidatorAsync.get(formatid).validateTeam(Teams.pack([{
			species: 'Voltlet', ability: 'Static', moves: ['spore', 'thunderbolt'], evs: { hp: 4 }, nature: 'Modest',
		}]));
		assert(!result.includes(`can't learn`) && !result.includes('crashed'), result);
		const battle = new (require('../../dist/sim/battle').Battle)({ formatid, seed: [1, 2, 3, 4] });
		assert(battle.dex.currentMod.startsWith('champions'));
		battle.destroy();
		({ loaded } = await Dexes.putFormat(loaded, { name: 'Champions', mod: '' }));
		assert.equal(loaded.formats.get(formatid).mod, undefined);
		assert.equal(Dexes.formatDetails(formatid).mod, 'gen9');
		await assert.rejects(Dexes.putFormat(loaded, { name: 'Champions', mod: 'fusion' }), /"mod" must be one of/);
	});

	it('should give a format fusions with one rule', async () => {
		await fixture();
		let loaded = byName('mochadex');
		let formatid;
		({ loaded, formatid } = await Dexes.putFormat(loaded, { name: 'Fusions', ruleset: ['Standard', 'Fusions Mod'] }));
		assert.deepEqual(loaded.formats.get(formatid).ruleset, ['Standard', 'Fusions Mod']);
		const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(formatid));
		for (const rule of ['fusionsmod', 'fusionmovelegality', 'fusionspeciesclause']) assert(ruleTable.has(rule), rule);
		for (const rule of ['obtainableabilities', 'speciesclause', 'nicknameclause']) assert(!ruleTable.has(rule), rule);
		assert(Dexes.formatDetails(formatid).rules.includes('fusionsmod'));
		const validator = TeamValidatorAsync.get(formatid);
		const fused = { species: 'Voltlet', fusion: 'Charizard', ability: 'Blaze', moves: ['flamethrower'], evs: { hp: 4 }, nature: 'Modest' };
		assert.equal((await validator.validateTeam(Teams.pack([fused]))).charAt(0), '1');
		assert.match(await validator.validateTeam(Teams.pack([{ ...fused, fusion: '' }])), /can't learn Flamethrower/);
		assert.match(await validator.validateTeam(Teams.pack([{ ...fused, ability: 'Levitate' }])), /only has access/);
		assert.match(await validator.validateTeam(Teams.pack([fused, { ...fused, species: 'Charizard', fusion: 'Pikachu' }])), /Fusion Species Clause/);
		assert.match(await validator.validateTeam(Teams.pack([{ ...fused, fusion: 'Pikachu', moves: ['zingzap'] }])), /can't learn Zing Zap/);

		({ loaded, formatid } = await Dexes.putFormat(loaded, { name: 'Fusions', ruleset: ['Standard', 'Fusions Mod', '!Fusion Species Clause'] }));
		assert(!Dex.formats.getRuleTable(Dex.formats.get(formatid)).has('fusionspeciesclause'));

		let old = await Dexes.createDex(owner, 'Old Dex', 'gen2');
		({ loaded: old, formatid } = await Dexes.putFormat(old, { name: 'OU', ruleset: ['Standard', 'Fusions Mod'] }));
		assert(Dex.formats.getRuleTable(Dex.formats.get(formatid)).has('obtainableabilities'));
		const gen2 = await TeamValidatorAsync.get(formatid).validateTeam(Teams.pack([{
			species: 'Pikachu', fusion: 'Charizard', moves: ['flamethrower'],
		}]));
		assert.equal(gen2.charAt(0), '1', gen2);
		await Dexes.deleteDex(old);
	});

	it('should build a fangame dex on an engine mod', async () => {
		await fixture();
		const bro = {
			types: ['Normal'], abilities: { 0: 'Forecast' }, baseStats: { hp: 80, atk: 100, def: 80, spa: 100, spd: 70, spe: 70 },
			eggGroups: ['Mariomon'], weightkg: 40,
		};
		let loaded = await Dexes.createDex(owner, 'Engine Dex', 'gen9mariomon');
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', {
			name: 'Fire Ball', basePower: 25, category: 'Special', type: 'Fire', multihit: 3, flags: { metronome: null },
		}));
		({ loaded } = await Dexes.putEntries(loaded, [
			{ name: 'Hammer Bro', ...bro, doublesTier: '(DUU)', learnset: { fireball: ['9M'] } },
			{ name: 'Fire Bro', ...bro, types: ['Fire'], baseSpecies: 'Hammer Bro', forme: 'Fire Bro', battleOnly: 'Hammer Bro' },
			{ name: 'Weird Virus', ...bro, sameNumberAs: 'Hammer Bro', maxHP: 1 },
		]));
		const { dex } = loaded;
		assert.equal(dex.moves.get('Fire Ball').name, 'Fire Ball');
		assert.equal(Dex.moves.get('Fire Ball').name, 'G-Max Fireball');
		assert.equal(dex.moves.get('Fire Ball').flags.metronome, undefined);
		assert.deepEqual([dex.species.get('Hammer Bro').eggGroups, dex.species.get('Hammer Bro').doublesTier], [['Mariomon'], '(DUU)']);
		assert.deepEqual([dex.species.get('Fire Bro').baseSpecies, dex.species.get('Fire Bro').forme], ['Hammer Bro', 'Fire Bro']);
		assert.equal(dex.species.get('Weird Virus').num, dex.species.get('Hammer Bro').num);
		assert.equal(dex.species.get('Weird Virus').maxHP, 1);
		assert(dex.conditions.get('frb').exists);
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const entries = await crqHandlers.dexentries.call(null, id('Engine Dex'), owner);
		assert(entries.custom.Moves.includes('fireball'));
		assert.deepEqual(entries.custom.Items.sort(), ['goombaboots', 'sturdyshell']);
		assert(entries.custom.Abilities.includes('chaosemeralds'));
		assert(entries.modified.Abilities.includes('angerpoint'));
		await Dexes.deleteDex(loaded);
	});

	it('should run Champions on a fangame engine', async () => {
		await fixture();
		let loaded = await Dexes.createDex(owner, 'Engine Dex', 'gen9mariomon');
		({ loaded } = await Dexes.putEntry(loaded, { name: 'Voltling', inheritsFrom: 'Pichu', learnset: { spore: ['9L1'] } }));
		({ loaded } = await Dexes.putEntry(loaded, { name: 'Voltlet', inheritsFrom: 'Pikachu', prevo: 'Voltling' }));
		({ loaded } = await Dexes.putEffect(loaded, 'Moves', { name: 'Volt Jab', type: 'Electric', category: 'Physical', basePower: 70, pp: 40 }));
		const mods = Dexes.formatDetails(formatOf('Engine Dex', 'Custom Game')).mods;
		assert.equal(mods.find(mod => mod.id === 'championsgen9mariomon').name, 'gen9mariomon + champions');
		let formatid;
		({ loaded, formatid } = await Dexes.putFormat(loaded, {
			name: 'Champions', ruleset: ['Flat Rules'], gameType: 'doubles', mod: 'championsgen9mariomon',
		}));
		const dex = Dex.forFormat(Dex.formats.get(formatid));
		assert(dex.currentMod.startsWith('championsgen9mariomon'));
		assert.equal(Dexes.battleData(formatid).engine, 'championsgen9mariomon');
		assert.equal(dex.moves.get('Anchor Shot').basePower, 90);
		assert.equal(dex.moves.get('Absorb').isNonstandard, null);
		assert.equal(dex.moves.get('Volt Jab').pp, 20);
		assert.deepEqual(dex.species.getLearnsetData('voltlet').learnset.spore, ['9L1']);
		assert(dex.conditions.get('frb').exists);
		assert.equal(loaded.dex.moves.get('Anchor Shot').basePower, 80);
		assert.equal(loaded.dex.moves.get('Volt Jab').pp, 40);
		const result = await TeamValidatorAsync.get(formatid).validateTeam(Teams.pack([{
			species: 'Voltlet', ability: 'Static', moves: ['spore', 'thunderbolt'], evs: { hp: 4 }, nature: 'Modest',
		}]));
		assert(!result.includes(`can't learn`) && !result.includes('crashed'), result);
		await Dexes.deleteDex(loaded);
	});

	it('should build dexes on other dexes, keeping only their own changes', async () => {
		await fixture();
		const get = byName;
		await Dexes.putEntries(await Dexes.createDex(owner, 'Parent Dex', 'gen9'), [
			{ name: 'Sproutle', inheritsFrom: 'Bulbasaur', types: ['Grass'] },
			{ name: 'Pikachu', types: ['Electric', 'Steel'] },
		]);
		await Dexes.putFormat(get('parentdex'), { name: 'OU', from: 'gen9ou' });
		await assert.rejects(Dexes.createDex(editor, 'gen9', id('Parent Dex')), /name of a mod/);

		const child = await Dexes.createDex(editor, 'Child Dex', id('Parent Dex'));
		assert.deepEqual(child.row.parents, [id('Parent Dex')]);
		assert.deepEqual(child.data.parents, [get('parentdex').data.hash]);
		assert(formatOf('Child Dex', 'OU'));
		assert.equal(child.data.Pokedex.sproutle, undefined);
		assert(child.data.species.includes('sproutle'));
		await Dexes.putEntry(child, { name: 'Sproutle', types: ['Grass', 'Fairy'] });
		assert.deepEqual(get('childdex').dex.species.get('Sproutle').types, ['Grass', 'Fairy']);
		assert.deepEqual(get('parentdex').dex.species.get('Sproutle').types, ['Grass']);

		await Dexes.putEntry(get('parentdex'), { name: 'Pikachu', types: ['Electric', 'Fire'] });
		assert.deepEqual(get('childdex').data.parents, [get('parentdex').data.hash]);
		assert.deepEqual(get('childdex').dex.species.get('Pikachu').types, ['Electric', 'Fire']);
		const [summary] = await require('../../dist/server/chat-plugins/dexes').crqHandlers.dexes.call({ connection: {} }, 'child dex', editor);
		const pokedex = summary.counts.find(count => count.table === 'Pokedex');
		assert.deepEqual([pokedex.custom, pokedex.modified], [0, 1]);
		await Dexes.setSpecies(get('childdex'), Dexes.findSpecies(get('childdex'), ['Bulbasaur']), false);
		assert(!get('childdex').data.species.includes('bulbasaur'));
		assert(get('parentdex').data.species.includes('bulbasaur'));
		await Dexes.putEntry(get('parentdex'), { name: 'Sproutle', heightm: 1 });
		assert(!get('childdex').data.species.includes('bulbasaur'));

		assert.deepEqual(Object.keys(Dexes.battleData(formatOf('Child Dex', 'OU'))).sort(), ['format', 'hash']);
		const hashes = [get('childdex').data.hash, get('parentdex').data.hash];
		const layer = hash => JSON.parse(fs.readFileSync(`${Config.dexdatapath}/${hash}.json`, 'utf8'));
		assert.deepEqual(layer(hashes[0]).parents, [hashes[1]]);
		assert(layer(hashes[1]).Pokedex.sproutle);
		const team = Teams.pack([{ species: 'Sproutle', ability: 'Overgrow', moves: ['tackle'], evs: { hp: 4 }, nature: 'Bold' }]);
		assert.equal((await TeamValidatorAsync.get(formatOf('Child Dex', 'OU')).validateTeam(team)).charAt(0), '1');

		await assert.rejects(Dexes.deleteDex(get('parentdex')), /is set in Parent Dex/);
		const fork = { loaded: await Dexes.createDex(owner, 'Child Fork', id('Child Dex')) };
		assert.deepEqual(fork.loaded.row.parents, [id('Child Dex')]);
		assert(fork.loaded.data.species.includes('sproutle'));
		assert(!fork.loaded.data.species.includes('bulbasaur'));

		assert((await Dexes.setOfficial(get('parentdex'), true)).row.official);
		await assert.rejects(Dexes.createDex(editor, 'parent dex', 'gen9'), /already an official dex/);
		await Dexes.deleteDex(fork.loaded);
		await Dexes.deleteDex(get('childdex'));
		await Dexes.deleteDex(get('parentdex'));
	});

	it('should build a dex on several dexes, or with another mod\'s engine', async () => {
		await fixture();
		const get = byName;
		await Dexes.putEntries(await Dexes.createDex(owner, 'Left Dex', 'gen9'), [
			{ name: 'Pikachu', types: ['Electric', 'Steel'] },
			{ name: 'Sparkit', inheritsFrom: 'Pikachu' },
		]);
		await Dexes.putEntries(await Dexes.createDex(owner, 'Right Dex', 'gen9'), [
			{ name: 'Pikachu', types: ['Electric', 'Water'] },
			{ name: 'Sproutle', inheritsFrom: 'Bulbasaur', types: ['Grass'] },
		]);
		await assert.rejects(Dexes.createDex(editor, 'Bad Dex', `${id('Left Dex')} + gen9`), /no dex called "gen9"/);
		await assert.rejects(Dexes.createDex(editor, 'Bad Dex', `${id('Left Dex')} + ${id('Left Dex')}`), /same dex twice/);
		await assert.rejects(Dexes.createDex(editor, 'Bad Dex', id('Left Dex'), 'gen7'), /different generation/);
		await assert.rejects(Dexes.createDex(editor, 'Bad Dex', id('Left Dex'), 'nosuchmod'), /isn't a mod/);

		let both = await Dexes.createDex(editor, 'Both Dex', `${id('Left Dex')} + ${id('Right Dex')}`);
		assert.deepEqual(both.row.parents, [id('Left Dex'), id('Right Dex')]);
		assert.equal(both.formats.size, 1);
		assert(both.data.species.includes('sproutle'));
		assert.notEqual(both.dex.species.get('Sparkit').num, both.dex.species.get('Sproutle').num);
		assert.deepEqual(both.dex.species.get('Pikachu').types, ['Electric', 'Steel']);
		assert.equal(Dexes.baseName(both.row), 'Left Dex + Right Dex');
		({ loaded: both } = await Dexes.putFormat(both, { name: 'OU', from: 'gen9ou' }));
		const team = Teams.pack([{ species: 'Sproutle', ability: 'Overgrow', moves: ['tackle'], evs: { hp: 4 }, nature: 'Bold' }]);
		assert.equal((await TeamValidatorAsync.get(formatOf('Both Dex', 'OU')).validateTeam(team)).charAt(0), '1');
		await Dexes.putEntry(get('leftdex'), { name: 'Pikachu', types: ['Electric', 'Fire'] });
		assert.deepEqual(get('bothdex').data.parents, [get('leftdex').data.hash, get('rightdex').data.hash]);
		assert.deepEqual(get('bothdex').dex.species.get('Pikachu').types, ['Electric', 'Fire']);
		await assert.rejects(Dexes.deleteDex(get('rightdex')), /is set in Right Dex/);
		await Dexes.deleteDex(get('bothdex'));

		const mario = await Dexes.createDex(editor, 'Mario Dex', id('Left Dex'), 'gen9mariomon');
		assert.equal(mario.row.mod, 'gen9mariomon');
		assert(mario.dex.currentMod.startsWith('gen9mariomondex'));
		assert.equal(Dexes.baseName(mario.row), 'Left Dex (on gen9mariomon)');
		assert.deepEqual(mario.dex.species.get('Pikachu').types, ['Electric', 'Fire']);
		assert(mario.dex.conditions.get('frb').exists);
		assert(!get('leftdex').dex.conditions.get('frb').exists);

		for (const dexid of ['mariodex', 'leftdex', 'rightdex']) await Dexes.deleteDex(get(dexid));
	});

	it('should save a snapshot when a battle starts, which outlives the dex', async () => {
		await fixture({ sprites: true, effects: true, copies: true });
		const loaded = byName('mochadex');
		const formatid = formatOf('Mocha Dex', 'OU');
		const p1 = makeUser('Dex Player 1');
		const p2 = makeUser('Dex Player 2');
		const room = Rooms.createBattle({
			format: formatid, players: [{ user: p1, team: team('Voltlet') }, { user: p2, team: team('Voltlet') }],
		});
		const { hash } = loaded.data;
		require('../../dist/server/chat-plugins/dexes').handlers.onBattleCreate(room.battle, [p1.id, p2.id]);
		const file = `${Config.dexsnapshotpath}/${hash}.json`;
		for (let i = 0; i < 50 && !fs.existsSync(file); i++) {
			await new Promise(resolve => {
				setTimeout(resolve, 20);
			});
		}
		const row = { data: JSON.parse(fs.readFileSync(file, 'utf8')) };
		assert.equal(row.data.dexid, loaded.row.dexid);
		assert(row.data.Pokedex.voltlet);
		assert.equal(row.data.sprites.voltlet.front, loaded.entries.get('voltlet').sprites.front);
		assert(row.data.images[row.data.sprites.voltlet.front].file.endsWith('.png'));
		const inputLog = (await room.battle.getInputLog()).join('\n');
		assert(inputLog.includes(`"hash":"${hash}"`));
		assert(room.battle.room.log.log.some(line => line === `|dex|${hash}`));
		room.destroy();
		p1.destroy();
		p2.destroy();

		await Dexes.deleteDex(loaded);
		assert(!Dex.formats.get(formatid).exists);
		assert(!Dexes.dexes.has(loaded.row.dexid));
		assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).hash, hash);
		assert(!fs.existsSync(Files.folderOf(loaded.row)));
		assert.deepEqual(byName('wholecopy').entries.get('voltlet').origin, { dexid: null, dex: 'Mocha Dex', name: 'Voltlet' });
		assert.equal(byName('wholecopy').entries.get('voltlet').trackdex, null);
		assert(byName('wholecopy').data.Pokedex.voltlet);
		await Dexes.deleteDex(byName('wholecopy'));
		await Dexes.deleteDex(byName('copydex'));
	});
	it('should reject parent changes that create evolution loops in descendants and restore both versions', async () => {
		await fixture();
		let parent = await Dexes.createDex(owner, 'Loop Parent', 'gen9');
		const child = await Dexes.createDex(editor, 'Loop Child', id('Loop Parent'));
		await Dexes.putEntry(child, { name: 'Charmander', evos: ['Bulbasaur'] });
		parent = byName('Loop Parent');
		const before = [parent.data.hash, byName('Loop Child').data.hash];
		await assert.rejects(Dexes.putEntry(parent, { name: 'Bulbasaur', evos: ['Charmander'] }), /loop/);
		assert.deepEqual([byName('Loop Parent').data.hash, byName('Loop Child').data.hash], before);
		await Dexes.refresh(parent.row.dexid);
		assert.deepEqual([byName('Loop Parent').data.hash, byName('Loop Child').data.hash], before);
		assert(!byName('Loop Parent').entries.has('bulbasaur'));
	});

	it('should roll back every entry, repo and folder name when a commit fails', async () => {
		await fixture({ copy: true });
		await Dexes.forkEntry(byName('copydex'), byName('mochadex'), 'Pokedex', 'Voltlet');
		const state = () => [
			git('mochadex', 'rev-parse', 'HEAD'), git('copydex', 'rev-parse', 'HEAD'), [...Files.folders()],
			[...Dexes.dexes.values()].map(each => each.data.hash),
		];
		const before = state();
		const hook = name => `${repoOf(name)}/.git/hooks/pre-commit`;
		fs.writeFileSync(hook('copydex'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		try {
			await assert.rejects(Dexes.transaction(owner, async () => {
				const renamed = await Dexes.setName(byName('mochadex'), 'Latte Dex');
				return Dexes.deletePokemon(renamed, ['Voltlet']);
			}));
			assert.deepEqual(state(), before);
			assert.equal(git('copydex', 'status', '--porcelain'), '');
		} finally {
			fs.unlinkSync(hook('copydex'));
		}
		assert.equal(byName('copydex').entries.get('voltlet').trackdex, id('mochadex'));
		const loaded = byName('Mocha Dex');
		fs.writeFileSync(hook('mochadex'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		try {
			await assert.rejects(Dexes.putEntries(loaded, [
				{ name: 'Acceptmon', inheritsFrom: 'Pikachu' },
				{ name: 'Rejectmon', inheritsFrom: 'Pikachu' },
			]));
			await Dexes.refresh(loaded.row.dexid);
			assert(!byName('Mocha Dex').entries.has('acceptmon'));
			assert(!byName('Mocha Dex').entries.has('rejectmon'));
			assert.deepEqual(state(), before);
		} finally {
			fs.unlinkSync(hook('mochadex'));
		}
	});

	it('should commit each edit to the repos it changes, as whoever made it', async () => {
		await fixture({ editorAccess: true, copy: true });
		const mocha = id('Mocha Dex');
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const edit = (input, who) => crqHandlers.dexedit.call({ connection: {} }, `${mocha}, ${JSON.stringify(input)}`, who);
		const last = name => git(name, 'log', '-1', '--format=%an <%ae>|%cn <%ce>|%s');
		assert.equal(git('mochadex', 'log', '--reverse', '--format=%an|%s').split('\n')[0], 'Dex Owner|create Mocha Dex');
		const count = name => Number(git(name, 'rev-list', '--count', 'HEAD'));
		const commits = count('mochadex');
		assert.equal((await edit({ pokemon: { name: 'Voltlet', weightkg: 9 } }, editor)).error, undefined);
		assert.equal(last('mochadex'), 'Dex Editor <dexeditor>|Pokemon Showdown <server>|edit Voltlet');
		assert.equal(count('mochadex'), commits + 1);
		assert.equal((await edit({ pokemon: { name: 'Voltlet', weightkg: 9 } }, editor)).error, undefined);
		assert.equal(count('mochadex'), commits + 1);
		await Dexes.forkEntry(byName('copydex'), byName('mochadex'), 'Pokedex', 'Voltlet');
		const copies = count('copydex');
		assert.equal((await edit({ deletepokemon: ['Voltlet'] }, owner)).error, undefined);
		assert.equal(last('mochadex'), 'Dex Owner <dexowner>|Pokemon Showdown <server>|delete Voltlet');
		assert.equal(last('copydex'), 'Dex Owner <dexowner>|Pokemon Showdown <server>|keep Voltlet from Mocha Dex');
		assert.equal(count('copydex'), copies + 1);
		assert.equal(JSON.parse(fs.readFileSync(`${repoOf('copydex')}/../settings.json`, 'utf8')).number, Number(id('copydex').slice(1)));
		const folder = Files.folderOf(byName('mochadex').row);
		assert.equal(path.basename(folder), `mochadex-${mocha.slice(1)}`);
		let loaded = await Dexes.setVisibility(byName('mochadex'), 'private');
		assert.equal(count('mochadex'), commits + 2);
		assert.equal(JSON.parse(fs.readFileSync(`${folder}/settings.json`, 'utf8')).password, loaded.row.password);
		loaded = await Dexes.setName(loaded, 'Latte Dex');
		assert(!fs.existsSync(folder));
		assert.equal(path.basename(Files.folderOf(loaded.row)), `lattedex-${mocha.slice(1)}`);
		assert.equal(last('lattedex'), 'Pokemon Showdown <server>|Pokemon Showdown <server>|rename to Latte Dex');
		loaded = await Dexes.setVisibility(await Dexes.setOfficial(loaded, true), 'public');
		assert.equal(path.basename(Files.folderOf(loaded.row)), `lattedex-${mocha.slice(1)}`);
		await Dexes.setOfficial(loaded, false);
	});

	it('should apply concurrent edits against the latest saved entry', async () => {
		await fixture();
		const loaded = byName('Mocha Dex');
		await Promise.all([
			Dexes.putEntry(loaded, { name: 'Voltlet', types: ['Water'] }),
			Dexes.putEntry(loaded, { name: 'Voltlet', weightkg: 42 }),
		]);
		const species = byName('Mocha Dex').dex.species.get('Voltlet');
		assert.deepEqual(species.types, ['Water']);
		assert.equal(species.weightkg, 42);
	});

	it('should publish parent and tracked fork changes together after committing', async () => {
		await fixture();
		const source = byName('Mocha Dex');
		const copy = await Dexes.createDex(editor, 'Pending Copy', 'gen9');
		await Dexes.forkEntry(copy, source, 'Pokedex', 'Voltlet');
		const hook = `${repoOf('Mocha Dex')}/.git/hooks/pre-commit`;
		const marker = `${root}/pending`;
		fs.writeFileSync(hook, `#!/bin/sh\ntouch ${marker}\nsleep 0.3\n`, { mode: 0o755 });
		let edit;
		try {
			edit = Dexes.putEntry(source, { name: 'Voltlet', types: ['Water'] });
			for (let i = 0; i < 100 && !fs.existsSync(marker); i++) {
				await new Promise(resolve => {
					setTimeout(resolve, 5);
				});
			}
			assert(fs.existsSync(marker));
			assert.deepEqual(byName('Mocha Dex').dex.species.get('Voltlet').types, ['Electric', 'Steel']);
			assert.equal(Dex.formats.get(formatOf('Mocha Dex', 'OU')).mod, source.dex.currentMod);
			await edit;
			assert.deepEqual(byName('Mocha Dex').dex.species.get('Voltlet').types, ['Water']);
			assert.deepEqual(byName('Pending Copy').dex.species.get('Voltlet').types, ['Water']);
		} finally {
			await edit;
			fs.unlinkSync(hook);
			fs.rmSync(marker, { force: true });
		}
	});

	it('should link evolutions around Pokemon that are taken out, and relink them when they come back', async () => {
		await fixture();
		const validate = (species, moves) => TeamValidatorAsync.get(formatOf('Mocha Dex', 'OU')).validateTeam(Teams.pack([{
			species, ability: 'Static', moves, evs: { hp: 4 }, nature: 'Modest',
		}]));
		const species = name => byName('mochadex').dex.species.get(name);
		assert.equal((await validate('Raichu', ['celebrate'])).charAt(0), '1');
		await Dexes.deletePokemon(byName('mochadex'), ['Pikachu']);
		assert.equal(species('Raichu').prevo, 'Pichu');
		assert.deepEqual(species('Pichu').evos, ['Raichu', 'Raichu-Alola']);
		assert.equal(species('Pichu').nfe, true);
		assert.match(await validate('Raichu', ['celebrate']), /can't learn Celebrate/);
		const learns = name => Dex.mod('gen9').species.getLearnsetData(name).learnset;
		const baby = Object.keys(learns('pichu')).find(move => learns('pichu')[move].some(source => source.startsWith('9')) &&
			!learns('pikachu')[move] && !learns('raichu')[move]);
		assert.equal((await validate('Raichu', [baby])).charAt(0), '1');
		assert.deepEqual(Dexes.evoLine(byName('mochadex'), 'Raichu').map(each => each.name), ['Pichu', 'Raichu', 'Raichu-Alola']);
		await Dexes.deletePokemon(byName('mochadex'), ['Pichu']);
		assert.equal(species('Raichu').prevo, '');
		assert.match(await validate('Raichu', [baby]), /can't learn/);
		await Dexes.deletePokemon(byName('mochadex'), ['Raichu', 'Raichu-Alola']);
		await Dexes.addPokemon(byName('mochadex'), '', ['Pikachu']);
		assert.equal(species('Pikachu').prevo, '');
		assert.deepEqual(species('Pikachu').evos, []);
		assert.equal(species('Pikachu').nfe, false);
		await Dexes.addPokemon(byName('mochadex'), '', ['Pichu', 'Raichu']);
		assert.equal(species('Raichu').prevo, 'Pikachu');
		assert.equal(species('Pikachu').prevo, 'Pichu');
		assert.deepEqual(species('Pichu').evos, ['Pikachu']);
		assert.equal(byName('mochadex').data.evolutions, undefined);
		assert.equal((await validate('Raichu', ['celebrate'])).charAt(0), '1');
	});

	it('should keep both sides of an evolution in step', async () => {
		await fixture();
		const species = name => byName('mochadex').dex.species.get(name);
		const stored = name => byName('mochadex').entries.get(toID(name)).data;
		const put = input => Dexes.putEntry(byName('mochadex'), input);
		await put({ name: 'Voltling', inheritsFrom: 'Pichu', learnset: { spore: ['9L1'] } });
		await put({ name: 'Voltmax', inheritsFrom: 'Raichu', learnset: { thunder: ['9M'] } });
		await put({ name: 'Voltlet', prevo: 'Voltling', learnset: { sacredfire: ['9L1'] } });
		assert.deepEqual(stored('Voltling').evos, ['Voltlet']);
		await put({ name: 'Voltlet', evos: ['Voltmax'] });
		assert.equal(stored('Voltmax').prevo, 'Voltlet');
		assert.deepEqual(Dexes.evoLine(byName('mochadex'), 'Voltmax').map(each => each.name), ['Voltling', 'Voltlet', 'Voltmax']);

		await put({ name: 'Voltlet', evos: [] });
		assert.equal(stored('Voltmax').prevo, null);
		assert.equal(species('Voltmax').prevo, '');
		await put({ name: 'Voltmax', prevo: 'Voltling' });
		assert.deepEqual(species('Voltling').evos, ['Voltlet', 'Voltmax']);
		await put({ name: 'Voltlet', evos: ['Voltmax'] });
		assert.deepEqual(stored('Voltling').evos, ['Voltlet']);
		assert.equal(species('Voltmax').prevo, 'Voltlet');
		await put({ name: 'Voltmax', prevo: null });
		assert.deepEqual(stored('Voltlet').evos, []);
		assert.equal(species('Voltlet').nfe, false);
		await put({ name: 'Voltmax', prevo: 'Voltlet' });
		assert.match((await put({ name: 'Voltmax', evos: ['Voltmax'] }).catch(e => e)).message, /can't evolve into itself/);

		const validate = moves => TeamValidatorAsync.get(formatOf('Mocha Dex', 'OU')).validateTeam(Teams.pack([{
			species: 'Voltmax', ability: 'Static', moves, evs: { hp: 4 }, nature: 'Modest',
		}]));
		assert.equal((await validate(['spore', 'sacredfire', 'thunder'])).charAt(0), '1');
		await Dexes.resetEntries(byName('mochadex'), 'Pokedex', ['Voltlet']);
		assert.equal(species('Voltmax').prevo, 'Voltling');
		assert.deepEqual(species('Voltling').evos, ['Voltmax']);
		assert.equal((await validate(['spore', 'thunder'])).charAt(0), '1');
		assert.match(await validate(['sacredfire', 'thunder']), /can't learn Sacred Fire/);
		await put({ name: 'Voltling', evos: ['Voltmax', 'Voltlet'] }).catch(() => {});
		await put({ name: 'Voltling', evos: ['Voltmax'] });
		assert.equal(stored('Voltmax').prevo, 'Voltling');
		await put({ name: 'Voltlet', inheritsFrom: 'Pikachu' });
		assert.equal(species('Voltmax').prevo, 'Voltling');
	});

	it('should store only the evolutions a copy adds or takes away', async () => {
		await fixture({ copy: true });
		const source = () => byName('mochadex');
		await Dexes.putEntry(source(), { name: 'Voltmax', inheritsFrom: 'Raichu', prevo: 'Voltlet' });
		await Dexes.forkEntry(byName('copydex'), source(), 'Pokedex', 'Voltlet');
		const copied = () => byName('copydex').entries.get('voltlet').data;
		const raw = () => byName('copydex').data.Pokedex.voltlet.evos;
		await Dexes.putEntry(byName('copydex'), { name: 'Copymon', inheritsFrom: 'Raichu', prevo: 'Voltlet' });
		assert.deepEqual(copied().evos, { added: ['Copymon'], removed: [] });
		await Dexes.putEntry(source(), { name: 'Voltnew', inheritsFrom: 'Raichu', prevo: 'Voltlet' });
		assert.deepEqual(raw(), ['Voltmax', 'Voltnew', 'Copymon']);
		assert.deepEqual(byName('copydex').dex.species.get('Voltlet').evos, ['Voltmax', 'Copymon']);
		await Dexes.putEntry(byName('copydex'), { name: 'Voltlet', evos: [] });
		assert.equal(copied().evos.added.length, 0);
		assert.equal(byName('copydex').entries.get('copymon').data.prevo, null);
		await Dexes.putEntry(byName('copydex'), { name: 'Voltlet', prevo: null });
		assert.equal(byName('copydex').dex.species.get('Voltlet').prevo, '');
	});

	it('should keep random sets for singles and doubles, inherited from parent dexes', async () => {
		await fixture();
		const { crqHandlers } = require('../../dist/server/chat-plugins/dexes');
		const call = (handler, target) => crqHandlers[handler].call({ connection: {} }, target, editor);
		const { loaded } = await Dexes.putEffect(await Dexes.createDex(owner, 'Parent Dex', 'gen9'), 'Moves', { name: 'Meltdown', type: 'Fire' });
		const parent = await Dexes.putRandbats(loaded, 'singles', {
			pikachu: [{ species: 'Pikachu', ability: 'Static', moves: ['thunderbolt', 'meltdown'], level: 88 }],
			charizard: [
				{ species: 'Charizard', ability: 'Blaze', moves: ['flamethrower'] },
				{ species: 'Charizard', ability: 'Solar Power', moves: ['fireblast'], fusion: 'Pikachu', ability2: 'Static' },
			],
		});
		assert.equal(parent.randbats.singles.get('pikachu')[0].level, 88);
		assert.deepEqual(parent.randbats.singles.get('pikachu')[0].moves, ['Thunderbolt', 'Meltdown']);
		assert.equal(parent.randbats.singles.get('charizard')[0].level, undefined);
		assert.deepEqual(parent.randbats.singles.get('charizard')[1].fusion, 'Pikachu');
		assert.equal(parent.randbats.doubles.size, 0);
		await assert.rejects(Dexes.putRandbats(parent, 'singles', { pikachu: [{ species: 'Raichu', moves: [] }] }), /can't be one of Pikachu's/);
		await assert.rejects(Dexes.putRandbats(parent, 'triples', {}), /singles or doubles/);
		await assert.rejects(Dexes.putRandbats(parent, 'singles', { pikachu: ['Pikachu'] }), /isn't a set/);
		await assert.rejects(Dexes.putRandbats(parent, 'singles', { notamon: [] }), /isn't a Pokemon/);

		const child = await Dexes.createDex(editor, 'Child Dex', id('Parent Dex'));
		assert.deepEqual([...Dexes.resolvedRandbats(child, 'singles').keys()].sort(), ['charizard', 'pikachu']);
		const size = Dexes.dataSize(child);
		await call('dexsetrandbats', `${child.row.dexid}, ${JSON.stringify({ gameType: 'singles', sets: {
			pikachu: [], bulbasaur: [{ species: 'Bulbasaur', ability: 'Overgrow', moves: ['gigadrain'] }],
		} })}`);
		assert(Dexes.dataSize(byName('childdex')) > size);
		const listed = await call('dexrandbats', `${child.row.dexid}, singles`);
		assert.deepEqual(listed.own.sort(), ['bulbasaur', 'pikachu']);
		assert.deepEqual(listed.sets.pikachu, []);
		assert.equal(listed.sets.charizard.length, 2);
		await call('dexsetrandbats', `${child.row.dexid}, ${JSON.stringify({ gameType: 'singles', sets: { pikachu: null } })}`);
		assert.equal(Dexes.resolvedRandbats(byName('childdex'), 'singles').get('pikachu').length, 1);
		assert.deepEqual((await call('dexrandbats', `${child.row.dexid}, doubles`)).sets, {});
		const refused = await call('dexsetrandbats', `${parent.row.dexid}, ${JSON.stringify({ gameType: 'singles', sets: { pikachu: null } })}`);
		assert.match(refused.error, /can't edit Parent Dex/);

		const stored = JSON.parse(fs.readFileSync(`${repoOf('childdex')}/random-sets.json`, 'utf8'));
		assert.deepEqual(Object.keys(stored), ['bulbasaur']);
		assert.equal(stored.bulbasaur[0].moves[0], 'Giga Drain');
		assert.equal(git('childdex', 'log', '-1', '--format=%an|%s'), 'Dex Editor|edit singles random sets');
	});

	it('should make random teams from the random sets that are legal in a format, within its limits', async () => {
		await fixture();
		const sets = {
			pikachu: [
				{ species: 'Pikachu', ability: 'Static', moves: ['thunderbolt'], level: 88 },
				{ species: 'Pikachu', ability: 'Static', moves: ['spore'] },
			],
			charizard: [{ species: 'Charizard', ability: 'Blaze', moves: ['flamethrower'] }],
			blastoise: [{ species: 'Blastoise', ability: 'Torrent', moves: ['surf'] }],
			venusaur: [{ species: 'Venusaur', ability: 'Overgrow', moves: ['gigadrain'] }],
			gengar: [{ species: 'Gengar', ability: 'Cursed Body', moves: ['shadowball'] }],
			dragonite: [{ species: 'Dragonite', ability: 'Inner Focus', moves: ['dragonclaw'] }],
			snorlax: [{ species: 'Snorlax', ability: 'Thick Fat', moves: ['bodyslam'] }],
			espeon: [{ species: 'Espeon', ability: 'Synchronize', moves: ['psychic'] }],
			falinks: [{ species: 'Falinks', ability: 'Battle Armor', moves: ['closecombat'] }],
			tauros: [{ species: 'Tauros', ability: 'Intimidate', moves: ['bodyslam'] }],
			voltlet: [{ species: 'Voltlet', ability: 'Static', moves: ['thunderbolt', 'protect'] }],
		};
		let loaded = await Dexes.putRandbats(byName('mochadex'), 'singles', sets);
		let formatid, doublesid;
		({ loaded, formatid } = await Dexes.putFormat(loaded, {
			name: 'Random', team: 'random', ruleset: [
				'Obtainable', 'HP Percentage Mod', 'Random Type Limit = 2', 'Random Custom Minimum = 1',
				'Random Required Moves = Body Slam / Close Combat', 'Random Shiny Chance = 1',
			],
		}));
		({ loaded, formatid: doublesid } = await Dexes.putFormat(loaded, {
			name: 'Random Doubles', team: 'random', gameType: 'doubles', ruleset: ['Obtainable'],
		}));
		assert.equal(Dexes.formatDetails(formatid).team, 'random');
		const data = Dexes.battleData(formatid);
		const { sets: hash } = data.format;
		assert(hash);
		assert.notEqual(Dexes.battleData(doublesid).format.sets, hash);
		assert.equal(Dexes.battleData(formatOf('Mocha Dex', 'OU')).format.sets, undefined);

		const { dexdatapath } = Config;
		Config.dexdatapath = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'randbats-'));
		require('fs').writeFileSync(`${Config.dexdatapath}/${hash}.json`, JSON.stringify({
			hash, sets: [...Dexes.resolvedRandbats(byName('mochadex'), 'singles').values()].flat(),
		}));
		const { buildDex, buildFormat } = require('../../dist/sim/dex-custom');
		const { Teams } = require('../../dist/sim/teams');
		const format = buildFormat(buildDex(data), data.format);
		for (let i = 0; i < 30; i++) {
			const team = Teams.getGenerator(format, [i, 1, 2, 3]).getTeam();
			assert.equal(team.length, 6);
			const species = team.map(set => Dex.forFormat(format).species.get(set.species));
			for (const type of species.flatMap(each => each.types)) {
				assert(species.filter(each => each.types.includes(type)).length <= 2, `${type} in ${team.map(set => set.species)}`);
			}
			assert(team.some(set => set.species === 'Voltlet'));
			assert(team.some(set => set.moves.some(move => ['bodyslam', 'closecombat'].includes(toID(move)))));
			assert(team.every(set => set.shiny && !set.moves.includes('spore')));
			assert.equal(team.find(set => set.species === 'Pikachu')?.level ?? 88, 88);
			assert.deepEqual(team.map(set => set.evs.hp), [84, 84, 84, 84, 84, 84]);
		}
		assert.deepEqual(Teams.getGenerator(format, [5, 5, 5, 5]).getTeam(), Teams.getGenerator(format, [5, 5, 5, 5]).getTeam());
		assert.equal(require('../../dist/sim/team-validator').TeamValidator.get(format).validateTeam(null), null);
		assert.equal((await require('../../dist/server/team-validator-async').TeamValidatorAsync.get(formatid).validateTeam(''))[0], '1');

		const { BattleStream } = require('../../dist/sim/battle-stream');
		const stream = new BattleStream();
		void stream.write(`>start ${JSON.stringify({ formatid, seed: [1, 2, 3, 4], dex: data })}\n` +
			`>player p1 {"name":"A"}\n>player p2 {"name":"B"}`);
		const names = Object.keys(sets);
		for (const side of stream.battle.sides) {
			assert.equal(side.pokemon.length, 6);
			for (const pokemon of side.pokemon) assert(names.includes(pokemon.species.id), pokemon.species.id);
		}
		assert.equal(stream.battle.turn, 1);
		void stream.writeEnd();
		Config.dexdatapath = dexdatapath;
	});
});
