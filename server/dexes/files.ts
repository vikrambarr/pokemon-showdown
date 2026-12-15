import * as crypto from 'crypto';
import { parse } from 'acorn';
import { FS } from '../../lib';
import { SQL } from '../../lib/database';
import { baseEffect, EFFECT_TABLES, isObject, type EffectTable } from '../../sim/dex-custom';
import { find, parseHandler, render } from '../../sim/dex-handlers';
import type { FormatData } from '../../sim/dex-formats';
import type { PokemonSet } from '../../sim/teams';
import { lookupTables, resolveEdits, type EffectEntry, type SlotEdit } from './effects';
import { TIER_FIELDS, type SpeciesEntry } from './species';
import type { Upload } from './sprites';
import {
	baseOf, database, dexes, effectiveOf, entriesOf, formatID, LOCKED_FORMAT, RANDBATS_GAME_TYPES,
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

export interface Sidecar {
	uploads: { [path: string]: { uploadid: string, dex?: ID } };
	creators: { [entry: string]: string };
}

const canonical = (value: any): any => (Array.isArray(value) ? value.map(canonical) : isObject(value) ?
	Object.fromEntries(Object.keys(value).sort((a, b) => (
		Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b))
	)).map(key => [key, canonical(value[key])])) : value);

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

export async function exportDex(loaded: LoadedDex, folder: string) {
	const { row } = loaded;
	const base = baseOf(row);
	const lookup = lookupTables(base, Object.fromEntries([...loaded.entries].map(([id, entry]) => [id, entry.data])), loaded.effects);
	const write = (file: string, name: string, value: AnyObject) => {
		if (Object.keys(value).length) FS(`${folder}/${file}.ts`).writeSync(`export const ${name} = ${js(value, '')};\n`);
	};
	FS(`${folder}/sprites`).mkdirpSync();
	FS(`${folder}/dex.json`).writeSync(JSON.stringify({
		name: row.name, mod: row.mod, parents: row.parents, description: row.description,
		species: row.species, removed: row.removed, effectlists: row.effectlists,
	}, null, '\t') + '\n');
	const ids = [...loaded.uploads.keys()];
	const credits = ids.length ? await database().query<{ uploadid: string, name: string }>(SQL`
		SELECT uploadid, name FROM dex_credits WHERE uploadid IN (${ids}) ORDER BY position`) : [];
	const sidecar: Sidecar = { uploads: {}, creators: {} };
	const images: { [path: string]: AnyObject } = {};
	const tiers: AnyObject = {};
	const learnsets: AnyObject = {};
	for (const table of TABLES) {
		const order = ['num', 'name', ...new Set(Object.values(base.data[table]).flatMap(entry => Object.keys(entry)))];
		const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
		const entries: AnyObject = {};
		for (const [id, entry] of [...entriesOf(loaded, table)].sort(([a], [b]) => a.localeCompare(b))) {
			const slots: EffectEntry['slots'] = (entry as EffectEntry).slots || {};
			if (entry.inheritsfrom || entry.pinned || Object.keys((entry as EffectEntry).events || {}).length ||
				(entry.trackid && (entry.trackid !== id || !entry.trackdex)) || (entry.trackdex && Object.keys(slots).length) ||
				(entry.origin && !entry.origin.dexid) || 'from' in entry.data || 'origin' in entry.data) {
				throw new Error(`${row.name}'s ${table} entry ${id} can't be written as files yet.`);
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
			if (Object.keys(slots).length) {
				const edit = resolveEdits(base, entry as EffectEntry, lookup, []);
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
			if (entry.origin && entry.origin.dexid !== entry.trackdex) own.origin = entry.origin.dexid;
			if ((entry.origin as AnyObject)?.creator) sidecar.creators[`${table}:${id}`] = (entry.origin as AnyObject).creator;
			if (entry.trackdex) own.from = entry.trackdex;
			entries[id] = own;
			for (const [key, uploadid] of Object.entries(entry.sprites)) {
				const upload = loaded.uploads.get(uploadid);
				if (!upload?.dexid) throw new Error(`${row.name}'s ${id} ${key} sprite is missing.`);
				const [speciesid, kind] = key.includes(':') ? key.split(':') : [id, key];
				const path = `${kind}/${speciesid}.${upload.format}`;
				FS(`${folder}/sprites/${kind}`).mkdirpSync();
				await FS(`${Config.dexspritepath || 'dex-sprites'}/${upload.sha}.${upload.format}`).copyFile(`${folder}/sprites/${path}`);
				sidecar.uploads[path] = { uploadid, ...(upload.dexid !== row.dexid ? { dex: upload.dexid } : {}) };
				const names = credits.filter(credit => credit.uploadid === uploadid).map(credit => credit.name);
				const image = {
					...(upload.artist ? { artist: upload.artist } : {}), ...upload.display, ...(names.length ? { credits: names } : {}),
				};
				if (Object.keys(image).length) images[path] = image;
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
	if (formats.length) FS(`${folder}/formats.ts`).writeSync(`export const Formats = ${js(formats, '')};\n`);
	for (const gameType of RANDBATS_GAME_TYPES) {
		const sets = [...loaded.randbats[gameType]].sort(([a], [b]) => a.localeCompare(b));
		if (sets.length) FS(`${folder}/${SETS_FILES[gameType]}`).writeSync(JSON.stringify(Object.fromEntries(sets), null, '\t') + '\n');
	}
	if (Object.keys(images).length) FS(`${folder}/sprites.json`).writeSync(JSON.stringify(images, null, '\t') + '\n');
	return sidecar;
}

function read(folder: string, file: string) {
	const src = FS(`${folder}/${file}.ts`).readIfExistsSync();
	if (!src) return undefined;
	const value = (node: AnyObject): any => {
		if (node.type === 'Literal') return node.value;
		if (node.type === 'UnaryExpression' && node.operator === '-' && typeof node.argument.value === 'number') {
			return -node.argument.value;
		}
		if (node.type === 'ArrayExpression') return node.elements.map(value);
		if (node.type !== 'ObjectExpression') throw new Error(`${folder}/${file}.ts has ${node.type} at ${node.start}.`);
		return Object.fromEntries(node.properties.map((property: AnyObject) => [
			property.key.type === 'Identifier' ? property.key.name : `${property.key.value}`,
			property.method || /Function/.test(property.value.type) ?
				{ [CODE]: src.slice(property.method ? property.start : property.value.start, property.end) } : value(property.value),
		]));
	};
	return value((parse(src, { ecmaVersion: 'latest', sourceType: 'module' }) as AnyObject).body[0].declaration.declarations[0].init);
}

export async function loadDex(row: DexRow, folder: string, sidecar: Sidecar) {
	row = { ...row, ...canonical(JSON.parse(FS(`${folder}/dex.json`).readSync())) };
	const originOf = (dexid: ID | undefined, name: string, creator: string | undefined) => {
		if (!dexid) return null;
		const source = dexes.get(dexid);
		if (!source) throw new Error(`${row.name} has entries from ${dexid}, which isn't loaded.`);
		return { dex: source.row.name, name, owner: source.row.ownername, ...(creator ? { creator } : {}), dexid };
	};
	const tiers = read(folder, 'formats-data') || {};
	const learnsets = read(folder, 'learnsets') || {};
	const entries = new Map<ID, SpeciesEntry>();
	for (const [id, { num, origin, from, ...data }] of Object.entries(read(folder, 'pokedex') || {}) as [ID, AnyObject][]) {
		const { learnset, ...events } = learnsets[id] || {};
		entries.set(id, {
			speciesid: id, num: num || 0, inheritsfrom: null, data: canonical({ ...data, ...tiers[id], ...events }),
			learnset: canonical(learnset || {}), sprites: {}, origin: originOf(origin || from, data.name, sidecar.creators[`Pokedex:${id}`]),
			trackdex: from || null, trackid: from ? id : null, pinned: null,
		});
	}
	const effects = Object.fromEntries([...EFFECT_TABLES, 'TypeChart'].map(table => [table, new Map()])) as Effects;
	const handlers: [EffectTable, EffectEntry, { [path: string]: string }][] = [];
	for (const table of [...EFFECT_TABLES, 'TypeChart'] as (EffectTable | 'TypeChart')[]) {
		for (const [id, { origin, from, ...fields }] of Object.entries(read(folder, FILES[table][0]) || {}) as [ID, AnyObject][]) {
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
				effecttable: table, effectid: id, num: data.num || 0, inheritsfrom: null, data, slots: {}, events: {}, sprites: {},
				origin: originOf(origin || from, data.name, sidecar.creators[`${table}:${id}`]), trackdex: from || null, trackid: from ? id : null, pinned: null,
			} as EffectEntry;
			(effects[table] as Map<ID, AnyObject>).set(id, entry);
			if (Object.keys(code).length) handlers.push([table as EffectTable, entry, code]);
		}
	}
	const base = baseOf(row);
	const lookup = lookupTables(base, Object.fromEntries([...entries].map(([id, entry]) => [id, entry.data])), effects);
	for (const [table, entry, code] of handlers) {
		const effect = baseEffect(base, table, entry.effectid, { data: entry.data }).base;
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
			if (src.replace(/^[ \t]+/gm, '') !== text.replace(/^[ \t]+/gm, '')) {
				throw new Error(`${entry.data.name}: ${path} changes more than its values.`);
			}
			if (Object.keys(slots).length) entry.slots[path] = canonical(slots);
		}
	}
	const cosmetic = new Map<ID, ID>();
	for (const [id, entry] of entries) {
		for (const forme of entry.data.cosmeticFormes || []) cosmetic.set(toID(forme), id);
	}
	const images: { [path: string]: AnyObject } = JSON.parse(FS(`${folder}/sprites.json`).readIfExistsSync() || '{}');
	const homes = Object.values(sidecar.uploads).map(upload => upload.dex || row.dexid);
	const owners = new Map((await database().query<DexRow>(SQL`SELECT * FROM dexes WHERE dexid IN (${[row.dexid, ...homes]})`))
		.map(home => [home.dexid, home]));
	const uploads = new Map<string, Upload>();
	for (const kind of FS(`${folder}/sprites`).readdirIfExistsSync()) {
		for (const file of FS(`${folder}/sprites/${kind}`).readdirSync()) {
			const path = `${kind}/${file}`;
			const id = toID(file.slice(0, file.lastIndexOf('.')));
			const table: Table = kind === 'item' ? 'Items' : kind === 'type' ? 'TypeChart' : 'Pokedex';
			const owner = table !== 'Pokedex' || entries.has(id) ? id : cosmetic.get(id);
			const entry = owner && entriesOf({ entries, effects }, table).get(owner);
			const { uploadid, dex = row.dexid } = sidecar.uploads[path] || {};
			const home = owners.get(dex);
			if (!entry || !uploadid || !home) throw new Error(`${row.name}'s sprite ${path} has no entry.`);
			entry.sprites[owner === id ? kind : `${id}:${kind}`] = uploadid;
			const bytes = FS(`${folder}/sprites/${path}`).readBufferSync();
			const { width, height } = require('probe-image-size').sync(bytes);
			const { artist, credits, ...display } = images[path] || {};
			uploads.set(uploadid, {
				uploadid, sha: crypto.createHash('sha256').update(bytes).digest('hex'), kind, accountid: home.ownerid,
				uploadername: home.ownername, dexid: dex, dexname: home.name, artist: artist || null, display: canonical(display),
				created: 0, format: file.slice(file.lastIndexOf('.') + 1), width, height, bytes: bytes.length,
			});
		}
	}
	for (const table of TABLES) {
		for (const entry of entriesOf({ entries, effects }, table).values()) {
			entry.sprites = canonical(entry.sprites);
			for (const uploadid of entry.trackdex ? Object.values(effectiveOf(table, entry)?.sprites || {}) : []) {
				const upload = uploads.get(uploadid) || dexes.get(entry.trackdex!)?.uploads.get(uploadid);
				if (upload) uploads.set(uploadid, upload);
			}
		}
	}
	const randbats: Randbats = { singles: new Map(), doubles: new Map() };
	for (const gameType of RANDBATS_GAME_TYPES) {
		const sets: { [id: string]: PokemonSet[] } = JSON.parse(FS(`${folder}/${SETS_FILES[gameType]}`).readIfExistsSync() || '{}');
		for (const [id, list] of Object.entries(sets)) randbats[gameType].set(id as ID, canonical(list));
	}
	const formats = new Map(((read(folder, 'formats') || []) as FormatData[]).map(data => [formatID(row, data.name), canonical(data)]));
	return { row, entries, formats, effects, uploads, randbats };
}
