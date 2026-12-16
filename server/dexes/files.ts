import * as crypto from 'crypto';
import { parse } from 'acorn';
import { FS, ProcessManager } from '../../lib';
import { baseEffect, EFFECT_TABLES, isObject, UNSAFE, type EffectTable } from '../../sim/dex-custom';
import { find, parseHandler, render } from '../../sim/dex-handlers';
import type { FormatData } from '../../sim/dex-formats';
import type { PokemonSet } from '../../sim/teams';
import { lookupTables, resolveEdits, type EffectEntry, type SlotEdit } from './effects';
import { TIER_FIELDS, type SpeciesEntry } from './species';
import type { Upload } from './sprites';
import type { ModdedDex } from '../../sim/dex';
import {
	baseOf, effectiveOf, entriesOf, findDex, formatID, LOCKED_FORMAT, RANDBATS_GAME_TYPES, refOf, refTarget,
	type DexRow, type Effects, type LoadedDex, type Randbats, type Table,
} from './index';

const TABLES: Table[] = ['Pokedex', ...EFFECT_TABLES, 'TypeChart'];
const FILES: { [table in Table]: [string, string] } = {
	Pokedex: ['pokedex', 'Pokedex'], Moves: ['moves', 'Moves'], Abilities: ['abilities', 'Abilities'],
	Items: ['items', 'Items'], Conditions: ['conditions', 'Conditions'], TypeChart: ['typechart', 'TypeChart'],
};
const LEARNSET_FIELDS = ['eventOnly', 'eventData'];
const SETS_FILES = { singles: 'random-sets.json', doubles: 'random-doubles-sets.json' };
const CODE = '@code';

export const canonical = (value: any): any => (Array.isArray(value) ? value.map(canonical) : isObject(value) ?
	Object.fromEntries(Object.keys(value).sort((a, b) => (
		Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b))
	)).map(key => [key, canonical(value[key])])) : value);

const root = () => Config.dexpath || 'dexes';
const spritePath = (upload: Upload) => `${Config.dexspritepath || 'dex-sprites'}/${upload.sha}.${upload.format}`;
const git = (folder: string, ...args: string[]) => ProcessManager.exec(['git', '-C', `${folder}/repo`, ...args]);

export const folderOf = (row: DexRow) => `${root()}/${toID(row.name)}-${row.dexid.slice(1)}`;
export const uploadID = (dexid: ID, path: string) => crypto.createHash('sha256').update(`${dexid}/${path}`).digest('hex').slice(0, 24);

export function storeSprite(upload: Upload, bytes: Buffer) {
	if (FS(spritePath(upload)).existsSync()) return null;
	FS(spritePath(upload)).parentDir().mkdirpSync();
	FS(spritePath(upload)).writeSync(bytes);
	return spritePath(upload);
}

function dexOf(value: string, where: string) {
	const [dexid] = refTarget(value);
	if (dexid) return dexid;
	const name = value.split('/')[0];
	throw new Error(`${where} refers to "${value}" without its dex number: write ${name}-${findDex(name)?.row.dexid.slice(1) || 'N'}.`);
}

function formeOwner(base: ModdedDex, entries: Map<ID, SpeciesEntry>, id: ID) {
	const species = base.species.get(id);
	return [...entries.values()].find(entry => entry.data.cosmeticFormes?.some((forme: string) => toID(forme) === id))?.speciesid ||
		(species.isCosmeticForme ? toID(species.baseSpecies) : undefined);
}

const tree = (src: string) => {
	let node;
	try {
		node = parse(`(${src})`, { ecmaVersion: 'latest' });
	} catch {
		node = parse(`({${src}})`, { ecmaVersion: 'latest' });
	}
	return JSON.stringify(node, (key, value) => (['start', 'end', 'raw'].includes(key) ? undefined : value));
};

function js(value: any, indent: string): string {
	if (Array.isArray(value)) {
		if (value.every(entry => !entry || typeof entry !== 'object')) return `[${value.map(entry => js(entry, indent)).join(', ')}]`;
		return `[\n${value.map(entry => `${indent}\t${js(entry, `${indent}\t`)},\n`).join('')}${indent}]`;
	}
	if (!isObject(value)) return JSON.stringify(value);
	if (!Object.keys(value).length) return '{}';
	return `{\n${Object.keys(value).map(key => `${indent}\t${value[key]?.[CODE] || `${
		/^([a-zA-Z_$][\w$]*|0|[1-9]\d*)$/.test(key) ? key : JSON.stringify(key)
	}: ${js(value[key], `${indent}\t`)}`},\n`).join('')}${indent}}`;
}

export async function exportDex(loaded: LoadedDex, folder: string, before?: LoadedDex) {
	const { row } = loaded;
	const base = baseOf(row);
	const lookup = lookupTables(base, Object.fromEntries([...loaded.entries].map(([id, entry]) => [id, entry.data])), loaded.effects);
	const files = new Map<string, string>();
	const write = (file: string, name: string, value: AnyObject) => {
		if (Object.keys(value).length) files.set(`${file}.ts`, `export const ${name} = ${js(value, '')};\n`);
	};
	files.set('dex.json', JSON.stringify({
		name: row.name, mod: row.mod, parents: row.parents.map(refOf), description: row.description,
		species: row.species, removed: row.removed, effectlists: row.effectlists,
	}, null, '\t') + '\n');
	const images = new Map<string, Upload>();
	const settings: { [path: string]: AnyObject } = {};
	const tiers: AnyObject = {};
	const learnsets: AnyObject = {};
	for (const table of TABLES) {
		const order = ['num', 'name', ...new Set(Object.values(base.data[table]).flatMap(entry => Object.keys(entry)))];
		const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
		const entries: AnyObject = {};
		for (const [id, entry] of [...entriesOf(loaded, table)].sort(([a], [b]) => a.localeCompare(b))) {
			const slots: EffectEntry['slots'] = (entry as EffectEntry).slots || {};
			if (['from', 'origin', 'inheritsFrom', 'events'].some(field => field in entry.data)) {
				throw new Error(`${row.name}'s ${table} entry ${id} can't be written as files.`);
			}
			const data: AnyObject = { ...(table === 'Pokedex' && entry.num ? { num: entry.num } : {}), ...entry.data };
			if (table === 'Pokedex') {
				const tier = [...TIER_FIELDS.keys()].filter(field => field in data).map(field => [field, data[field]]);
				const events = LEARNSET_FIELDS.filter(field => field in data).map(field => [field, data[field]]);
				for (const [field] of [...tier, ...events]) delete data[field];
				const { learnset } = entry as SpeciesEntry;
				if (tier.length) tiers[id] = Object.fromEntries(tier);
				const moves = Object.entries(learnset).sort(([a], [b]) => a.localeCompare(b));
				if (moves.length || events.length) {
					learnsets[id] = { ...(moves.length ? { learnset: Object.fromEntries(moves) } : {}), ...Object.fromEntries(events) };
				}
			}
			const own: AnyObject = Object.fromEntries(Object.entries(data).sort(([a], [b]) => rank(a) - rank(b)));
			if (entry.inheritsfrom) own.inheritsFrom = entry.inheritsfrom;
			if (Object.keys((entry as EffectEntry).events || {}).length) own.events = (entry as EffectEntry).events;
			if (Object.keys(slots).length) {
				const inheritsfrom = entry.trackdex ? effectiveOf(table, entry)!.inheritsfrom : entry.inheritsfrom;
				const edit = resolveEdits(base, { ...entry, inheritsfrom } as EffectEntry, lookup, []);
				const effect = baseEffect(base, table as EffectTable, id, edit).base;
				for (const [path, edits] of Object.entries(edit.slots!)) {
					const keys = path.split('.');
					const handler = parseHandler(keys.reduce<any>((object, key) => object?.[key], effect), lookup)!;
					let src = handler.src;
					for (const index of Object.keys(edits).map(Number).sort((a, b) => b - a)) {
						const slot = handler.slots[index];
						src = src.slice(0, slot.start) + render(slot, edits[index][1]) + src.slice(slot.end);
					}
					const last = keys.pop()!;
					let target = own;
					for (const key of keys) {
						if (target[key] !== undefined && !isObject(target[key])) {
							throw new Error(`${entry.data.name}: ${path} can't be written.`);
						}
						target = target[key] ||= {};
					}
					src = src.replace(/^(?: {2})+/gm, spaces => '\t'.repeat(spaces.length / 2));
					target[last] = { [CODE]: handler.name === null ? `${last}: ${src}` : src };
				}
			}
			if (entry.origin && (!entry.trackdex || entry.origin.dexid !== entry.trackdex)) {
				own.origin = entry.origin.dexid ? refOf(entry.origin.dexid) : { dex: entry.origin.dex };
			}
			if (entry.trackdex) own.from = refOf(entry.trackdex);
			entries[id] = own;
			for (const [key, uploadid] of Object.entries(entry.sprites)) {
				if (uploadid.includes('/')) {
					const [dexid, source] = refTarget(uploadid);
					settings[id] = { ...settings[id], [key]: findDex(dexid!) ? `${refOf(dexid!)}/${source}` : uploadid };
					continue;
				}
				const upload = loaded.uploads.get(uploadid);
				if (!upload || upload.dexid !== row.dexid) throw new Error(`${row.name}'s ${id} ${key} sprite is missing.`);
				images.set(upload.path, upload);
				const { artist, credits, display } = upload;
				const file = toID(upload.path.slice(upload.path.indexOf('/') + 1, upload.path.lastIndexOf('.')));
				const image = {
					...(artist ? { artist } : {}), ...display,
					...(credits ? { credits: credits.map(credit => (credit.account ? credit : credit.name)) } : {}),
					...(table === 'Pokedex' && file !== id && formeOwner(base, loaded.entries, file) !== id ? { species: id } : {}),
				};
				if (Object.keys(image).length) settings[upload.path] = image;
			}
		}
		write(FILES[table][0], FILES[table][1], entries);
		if (table === 'Pokedex') {
			write('formats-data', 'FormatsData', tiers);
			write('learnsets', 'Learnsets', learnsets);
		}
	}
	const formats = [...loaded.formats].filter(([formatid]) => formatid !== formatID(row, LOCKED_FORMAT))
		.map(([, { name, ...data }]) => ({ name, ...data }));
	if (formats.length) files.set('formats.ts', `export const Formats = ${js(formats, '')};\n`);
	for (const gameType of RANDBATS_GAME_TYPES) {
		const sets = [...loaded.randbats[gameType]].sort(([a], [b]) => a.localeCompare(b));
		if (sets.length) files.set(SETS_FILES[gameType], JSON.stringify(Object.fromEntries(sets), null, '\t') + '\n');
	}
	for (const [key, value] of Object.entries(settings)) {
		if (!key.includes('/') && Object.keys(value).length === 1 && value['*']) settings[key] = value['*'];
	}
	if (Object.keys(settings).length) files.set('sprites.json', JSON.stringify(settings, null, '\t') + '\n');
	for (const file of FS(folder).readdirSync()) {
		if (file !== '.git' && file !== 'sprites' && !files.has(file)) FS(`${folder}/${file}`).unlinkIfExistsSync();
	}
	for (const [file, text] of files) {
		if (FS(`${folder}/${file}`).readIfExistsSync() !== text) FS(`${folder}/${file}`).writeSync(text);
	}
	for (const kind of FS(`${folder}/sprites`).readdirIfExistsSync()) {
		for (const file of FS(`${folder}/sprites/${kind}`).readdirSync()) {
			if (!images.has(`${kind}/${file}`)) FS(`${folder}/sprites/${kind}/${file}`).unlinkIfExistsSync();
		}
		if (!FS(`${folder}/sprites/${kind}`).readdirSync().length) FS(`${folder}/sprites/${kind}`).rmdirSync(false);
	}
	for (const [path, upload] of images) {
		if (before?.uploads.get(upload.uploadid)?.sha === upload.sha) continue;
		FS(`${folder}/sprites/${path.slice(0, path.indexOf('/'))}`).mkdirpSync();
		await FS(spritePath(upload)).copyFile(`${folder}/sprites/${path}`);
	}
}

function read(folder: string, file: string) {
	const src = FS(`${folder}/${file}.ts`).readIfExistsSync();
	if (!src) return undefined;
	const value = (node: AnyObject): any => {
		if (node.type === 'Literal' && (['string', 'boolean'].includes(typeof node.value) ||
			Number.isFinite(node.value) || node.value === null)) return node.value;
		if (node.type === 'UnaryExpression' && node.operator === '-' && Number.isFinite(node.argument.value)) {
			return -node.argument.value;
		}
		if (node.type === 'ArrayExpression') return node.elements.map(value);
		if (node.type !== 'ObjectExpression') throw new Error(`${folder}/${file}.ts has ${node.type} at ${node.start}.`);
		return Object.fromEntries(node.properties.map((property: AnyObject) => {
			const key = property.key.type === 'Identifier' ? property.key.name : `${property.key.value}`;
			if (UNSAFE.includes(key) || property.computed) {
				throw new Error(`${folder}/${file}.ts has ${key} at ${property.start}.`);
			}
			if (!property.method && !/Function/.test(property.value.type)) return [key, value(property.value)];
			return [key, { [CODE]: src.slice(property.method ? property.start : property.value.start, property.end) }];
		}));
	};
	return value((parse(src, { ecmaVersion: 'latest', sourceType: 'module' }) as AnyObject).body[0].declaration.declarations[0].init);
}

export function folders() {
	const found = new Map<ID, string>();
	for (const name of FS(root()).readdirIfExistsSync()) {
		const settings = FS(`${root()}/${name}`).isDirectorySync() && FS(`${root()}/${name}/settings.json`).readIfExistsSync();
		if (settings) found.set(`d${JSON.parse(settings).number}` as ID, `${root()}/${name}`);
	}
	return found;
}

export async function readDex(folder: string) {
	const changes = (await git(folder, 'status', '--porcelain')).stdout;
	if (changes) {
		Monitor.warn(`Discarding unsaved changes in ${folder}:\n${changes}`);
		await git(folder, 'reset', '-q', '--hard');
		await git(folder, 'clean', '-qfd');
	}
	const settings = JSON.parse(FS(`${folder}/settings.json`).readSync());
	const { stdout } = await git(folder, 'log', '-1', '--format=%ct');
	const row: DexRow = {
		...canonical(JSON.parse(FS(`${folder}/repo/dex.json`).readSync())),
		dexid: `d${settings.number}` as ID, ownerid: settings.owner.id, ownername: settings.owner.name,
		official: settings.official, unlimited: settings.unlimited, visibility: settings.visibility, password: settings.password,
		created: settings.created, updated: Number(stdout) * 1000,
	};
	if (/[<>&"|\p{Cc}]/u.test(row.name)) {
		throw new Error(`${folder}: the dex's name can't contain HTML, | or line breaks.`);
	}
	row.parents = row.parents.map(parent => dexOf(parent, row.name));
	if (folderOf(row) !== folder) FS(folder).renameSync(folderOf(row));
	return { row, editors: new Map<string, string>(Object.entries(settings.editors)) };
}

export async function loadDex(row: DexRow, folder: string, need: (dexid: ID) => Promise<unknown>, store = true) {
	const originOf = (value: string | { dex: string } | undefined, name: string) => {
		const [dexid] = typeof value === 'string' ? refTarget(value) : [null];
		return value ? { dexid, dex: dexid || (typeof value === 'string' ? value : value.dex), name } : null;
	};
	const tiers = read(folder, 'formats-data') || {};
	const learnsets = read(folder, 'learnsets') || {};
	const entries = new Map<ID, SpeciesEntry>();
	for (const [id, { num, origin, from, inheritsFrom, ...data }] of Object.entries(read(folder, 'pokedex') || {}) as [ID, AnyObject][]) {
		const { learnset, ...events } = learnsets[id] || {};
		entries.set(id, {
			speciesid: id, num: num || 0, inheritsfrom: inheritsFrom || null, data: canonical({ ...data, ...tiers[id], ...events }),
			learnset: canonical(learnset || {}), sprites: {}, origin: originOf(origin || from, data.name),
			trackdex: from ? dexOf(from, row.name) : null,
		});
	}
	const effects = Object.fromEntries([...EFFECT_TABLES, 'TypeChart'].map(table => [table, new Map()])) as Effects;
	const handlers: [EffectTable, EffectEntry, { [path: string]: string }][] = [];
	for (const table of [...EFFECT_TABLES, 'TypeChart'] as (EffectTable | 'TypeChart')[]) {
		for (const [id, { origin, from, inheritsFrom, events, ...fields }] of Object.entries(read(folder, FILES[table][0]) || {}) as [ID, AnyObject][]) {
			const code: { [path: string]: string } = {};
			const strip = (object: AnyObject, path: string): AnyObject => Object.fromEntries(
				Object.entries(object).flatMap(([key, value]) => {
					if (value?.[CODE]) {
						code[path + key] = value[CODE];
						return [];
					}
					if (!isObject(value)) return [[key, value]];
					const rest = strip(value, `${path}${key}.`);
					return Object.keys(rest).length || !Object.keys(code).some(other => other.startsWith(`${path}${key}.`)) ?
						[[key, rest]] : [];
				})
			);
			const data = canonical(strip(fields, ''));
			const entry = {
				effecttable: table, effectid: id, num: data.num || 0, inheritsfrom: inheritsFrom || null, data, slots: {},
				events: canonical(events || {}), sprites: {}, origin: originOf(origin || from, data.name),
				trackdex: from ? dexOf(from, row.name) : null,
			} as EffectEntry;
			(effects[table] as Map<ID, AnyObject>).set(id, entry);
			if (Object.keys(code).length) handlers.push([table as EffectTable, entry, code]);
		}
	}
	const images: { [path: string]: AnyObject } = JSON.parse(FS(`${folder}/sprites.json`).readIfExistsSync() || '{}');
	for (const [id, refs] of Object.entries(images)) {
		if (id.includes('/')) continue;
		for (const [key, value] of Object.entries<string>(typeof refs === 'string' ? { '*': refs } : refs)) {
			const table: Table = key === 'item' ? 'Items' : key === 'type' ? 'TypeChart' : 'Pokedex';
			const entry = entriesOf({ entries, effects }, table).get(id as ID);
			if (!entry) throw new Error(`${row.name}'s sprite reference ${id} has no entry.`);
			entry.sprites[key] = `${dexOf(value, row.name)}/${refTarget(value)[1]}`;
		}
	}
	for (const table of TABLES) {
		for (const entry of entriesOf({ entries, effects }, table).values()) {
			for (const dexid of [entry.trackdex, entry.origin?.dexid, ...Object.values(entry.sprites).map(value => refTarget(value)[0])]) {
				if (dexid) await need(dexid);
			}
		}
	}
	const base = baseOf(row);
	const lookup = lookupTables(base, Object.fromEntries([...entries].map(([id, entry]) => [id, entry.data])), effects);
	for (const [table, entry, code] of handlers) {
		const inherit = entry.trackdex ? effectiveOf(table, entry)?.inheritsfrom : entry.inheritsfrom;
		const effect = baseEffect(base, table, entry.effectid, { data: entry.data, ...(inherit ? { inherit } : {}) }).base;
		for (const [path, text] of Object.entries(code)) {
			const fn = path.split('.').reduce<any>((object, key) => object?.[key], effect);
			const original = typeof fn === 'function' ? parseHandler(fn, lookup) : null;
			const edited = find(text, lookup);
			if (!original || edited?.slots.length !== original.slots.length) throw new Error(`${entry.data.name}: ${path} can't be read.`);
			const slots: { [index: string]: SlotEdit } = {};
			let src = original.src;
			for (let index = original.slots.length - 1; index >= 0; index--) {
				const slot = original.slots[index];
				const to = edited.slots[index].value;
				if (to === slot.value) continue;
				const nth = original.slots.slice(0, index).filter(other => other.value === slot.value).length;
				slots[index] = { from: slot.value, to, nth };
				src = src.slice(0, slot.start) + render(slot, to) + src.slice(slot.end);
			}
			if (tree(src) !== tree(text)) {
				throw new Error(`${entry.data.name}: ${path} changes more than its values.`);
			}
			if (Object.keys(slots).length) entry.slots[path] = canonical(slots);
		}
	}
	const uploads = new Map<string, Upload>();
	for (const kind of FS(`${folder}/sprites`).readdirIfExistsSync()) {
		for (const file of FS(`${folder}/sprites/${kind}`).readdirSync()) {
			const path = `${kind}/${file}`;
			const id = toID(file.slice(0, file.lastIndexOf('.')));
			const table: Table = kind === 'item' ? 'Items' : kind === 'type' ? 'TypeChart' : 'Pokedex';
			const owner = table !== 'Pokedex' || entries.has(id) ? id : images[path]?.species || formeOwner(base, entries, id);
			const entry = owner && entriesOf({ entries, effects }, table).get(owner);
			if (!entry) throw new Error(`${row.name}'s sprite ${path} has no entry.`);
			const uploadid = uploadID(row.dexid, path);
			entry.sprites[owner === id ? kind : `${id}:${kind}`] = uploadid;
			const bytes = FS(`${folder}/sprites/${path}`).readBufferSync();
			const { width, height } = require('probe-image-size').sync(bytes) || {};
			if (!width) throw new Error(`${row.name}'s sprite ${path} isn't an image.`);
			const { artist, credits, species, ...display } = images[path] || {};
			const upload: Upload = {
				uploadid, sha: crypto.createHash('sha256').update(bytes).digest('hex'), kind, dexid: row.dexid, path,
				artist: artist || null, display: canonical(display),
				...(credits ? { credits: credits.map((credit: string | AnyObject) => (isObject(credit) ? credit : { name: credit })) } : {}),
				format: file.slice(file.lastIndexOf('.') + 1), width, height, bytes: bytes.length,
			};
			if (store) storeSprite(upload, bytes);
			uploads.set(uploadid, upload);
		}
	}
	for (const table of TABLES) {
		for (const entry of entriesOf({ entries, effects }, table).values()) entry.sprites = canonical(entry.sprites);
	}
	const randbats: Randbats = { singles: new Map(), doubles: new Map() };
	for (const gameType of RANDBATS_GAME_TYPES) {
		const sets: { [id: string]: PokemonSet[] } = JSON.parse(FS(`${folder}/${SETS_FILES[gameType]}`).readIfExistsSync() || '{}');
		for (const [id, list] of Object.entries(sets)) randbats[gameType].set(id as ID, canonical(list));
	}
	const formats = new Map(((read(folder, 'formats') || []) as FormatData[]).map(data => [formatID(row, data.name), canonical(data)]));
	const unsafe = [...formats.values()].find(data => /[<>&"|\p{Cc}]/u.test(data.name));
	if (unsafe) throw new Error(`${row.name}'s format ${toID(unsafe.name)} can't have HTML, | or line breaks in its name.`);
	return { entries, formats, effects, uploads, randbats };
}

export function nextNumber() {
	const path = FS(`${root()}/next-id`);
	const num = Number(path.readIfExistsSync()) || 1;
	path.parentDir().mkdirpSync();
	path.safeWriteSync(`${num + 1}\n`);
	return num;
}

export async function commit(changes: { before?: LoadedDex, after?: LoadedDex, message: string }[], author: string) {
	const undo: (() => Promise<unknown>)[] = [];
	try {
		for (const { before, after, message } of changes) {
			if (!after) continue;
			const from = before && folderOf(before.row);
			const to = folderOf(after.row);
			if (from) {
				const head = (await git(from, 'rev-parse', 'HEAD')).stdout.trim();
				const settings = FS(`${from}/settings.json`).readSync();
				if (to !== from) FS(from).renameSync(to);
				undo.push(async () => {
					await git(to, 'reset', '-q', '--hard', head);
					await git(to, 'clean', '-qfd');
					FS(`${to}/settings.json`).safeWriteSync(settings);
					if (to !== from) FS(to).renameSync(from);
				});
			} else {
				FS(`${to}/repo`).mkdirpSync();
				undo.push(() => FS(to).rmdir(true));
				await git(to, 'init', '-q');
			}
			await exportDex(after, `${to}/repo`, before);
			await git(to, 'add', '-A');
			if ((await git(to, 'status', '--porcelain')).stdout) {
				await git(to, '-c', 'user.name=Pokemon Showdown', '-c', 'user.email=server', 'commit', '-q', `--author=${author}`, '-m', message);
			}
			FS(`${to}/settings.json`).safeWriteSync(JSON.stringify({
				number: Number(after.row.dexid.slice(1)), owner: { id: after.row.ownerid, name: after.row.ownername },
				editors: Object.fromEntries(after.editors), official: after.row.official, unlimited: after.row.unlimited,
				visibility: after.row.visibility, password: after.row.password || null, created: after.row.created,
			}, null, '\t') + '\n');
		}
	} catch (err) {
		for (const step of undo.reverse()) await step().catch(e => Monitor.crashlog(e, 'Undoing a dex edit'));
		throw err;
	}
	for (const { before, after } of changes) {
		if (before && !after) await FS(folderOf(before.row)).rmdir(true);
	}
}
