import * as crypto from 'crypto';
import { parse } from 'acorn';
import { FS, ProcessManager } from '../../lib';
import { EFFECT_TABLES, isObject, UNSAFE, type EffectTable } from '../../sim/dex-custom';
import type { FormatData } from '../../sim/dex-formats';
import { EVENT_SUFFIXES, PREFIX_EVENT, STAT_EVENT } from '../../sim/dex-handlers';
import type { PokemonSet } from '../../sim/teams';
import { lookupTables, readEvents, writeEvents, type EffectEntry } from './effects';
import { TIER_FIELDS, type SpeciesEntry } from './species';
import type { Upload } from './sprites';
import type { TypeEntry } from './types';
import type { ModdedDex } from '../../sim/dex';
import { modOf } from './mods';
import {
	baseOf, effectiveEffects, entriesOf, findDex, formatID, LOCKED_FORMAT, originalEffect, originalOf, RANDBATS_GAME_TYPES, refOf, refTarget,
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

const root = () => Config.dexpath || 'dexes/source';
const spritePath = (upload: Upload) => `${Config.dexspritepath || 'dexes/built/sprites'}/${upload.sha}.${upload.format}`;
const git = (folder: string, ...args: string[]) => ProcessManager.exec(['git', '-C', folder, '--git-dir=.git', ...args]);

export const folderOf = (row: DexRow) => `${root()}/${toID(row.name)}-${row.dexid.slice(1)}`;
export const isHosted = (row: DexRow) => !row.server && FS(`${folderOf(row)}/scripts.ts`).existsSync();
export const isMod = (row: DexRow) => row.server && FS(`${folderOf(row)}/scripts.ts`).existsSync();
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
	throw new Error(`${where} refers to "${value}" without its dex number. Did you mean ${name}-${findDex(name)?.row.dexid.slice(1) || 'N'}?`);
}

function formeOwner(base: ModdedDex, entries: Map<ID, SpeciesEntry>, id: ID) {
	const species = base.species.get(id);
	return [...entries.values()].find(entry => entry.data.cosmeticFormes?.some((forme: string) => toID(forme) === id))?.speciesid ||
		(species.isCosmeticForme ? toID(species.baseSpecies) : undefined);
}

const codeOf = (key: string, text: string) => {
	try {
		parse(`(${text})`, { ecmaVersion: 'latest' });
		return `${key}: ${text}`;
	} catch {
		return text;
	}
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

function placeCode(own: AnyObject, code: { [path: string]: string }) {
	for (const [path, text] of Object.entries(code)) {
		const keys = path.split('.');
		const last = keys.pop()!;
		let target = own;
		for (const key of keys) {
			if (target[key] !== undefined && !isObject(target[key])) throw new Error(`${own.name}: ${path} can't be written.`);
			target = target[key] = { ...target[key] };
		}
		target[last] = { [CODE]: codeOf(last, text) };
	}
	return own;
}

function fieldsOf(base: ModdedDex, table: Table, entry: SpeciesEntry | EffectEntry | TypeEntry) {
	const effect = entry as EffectEntry;
	return Object.keys(effect.events || {}).length ?
		writeEvents(base, effect, originalEffect(table, effect) as EffectEntry || undefined) :
		{ data: effect.data, code: effect.code || {} };
}

export async function exportDex(loaded: LoadedDex, folder: string, before?: LoadedDex) {
	const { row } = loaded;
	const base = baseOf(row);
	const files = new Map<string, string>();
	const shaped = FS(`${folder}/scripts.ts`).existsSync();
	const installed = shaped && row.server && Dex.dexes[row.mod];
	const engine = installed ? Dex.mod(row.mod).data as AnyObject : {};
	const parent = installed ? Dex.mod(Dex.mod(row.mod).parentMod).data as AnyObject : {};
	const below = installed ? [base.data, baseOf(row, row.mod).data] as AnyObject[] : shaped ? [base.data as AnyObject] : [];
	const write = (file: string, name: string, value: AnyObject, previous: AnyObject = {}) => {
		const raw = shaped && (FS(`${folder}/${file}.ts`).readIfExistsSync() ||
			(installed && Object.keys(value).length ? `export const ${name} = {\n};\n` : ''));
		if (raw) {
			files.set(`${file}.ts`, merge(
				raw, value, `${row.name}'s ${file}.ts`, parent[name] || {}, (loaded.dex.data as AnyObject)[name],
				name === 'TypeChart' ? [] : below.map(data => data[name]), engine[name] || {}, previous
			));
		} else if (Object.keys(value).length) {
			files.set(`${file}.ts`, `export const ${name} = ${js(value, '')};\n`);
		}
	};
	files.set('dex.json', JSON.stringify({
		name: row.name, mod: shaped && row.server ? `gen${loaded.dex.gen}` : row.mod, parents: row.parents.map(refOf),
		description: row.description,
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
			const { data: fields, code } = fieldsOf(base, table, entry);
			if (['from', 'static', 'inheritsFrom'].some(field => field in entry.data)) {
				throw new Error(`${row.name}'s ${table} entry ${id} can't be written as files.`);
			}
			const data: AnyObject = { ...(table === 'Pokedex' && entry.num ? { num: entry.num } : {}), ...fields };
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
			placeCode(own, code);
			if (entry.trackdex) {
				own.from = refOf(entry.trackdex);
			} else if (entry.origin) {
				Object.assign(own, { from: entry.origin.dexid ? refOf(entry.origin.dexid) : { dex: entry.origin.dex }, static: true });
			}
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
				const { credits, display } = upload;
				const file = toID(upload.path.slice(upload.path.indexOf('/') + 1, upload.path.lastIndexOf('.')));
				const image = {
					...display,
					...(credits ? { credits: credits.map(credit => (credit.account ? credit : credit.name)) } : {}),
					...(table === 'Pokedex' && file !== id && formeOwner(base, loaded.entries, file) !== id ? { species: id } : {}),
				};
				if (Object.keys(image).length) settings[upload.path] = image;
			}
		}
		write(FILES[table][0], FILES[table][1], entries, shaped && before ? Object.fromEntries(
			[...entriesOf(before, table)].filter(([, entry]) => Object.keys((entry as EffectEntry).code || {}).length).map(([id, entry]) => {
				const { data, code } = fieldsOf(base, table, entry);
				return [id, placeCode({ ...data }, code)];
			})
		) : {});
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
		if (['.git', 'settings.json', 'sprites'].includes(file) || files.has(file)) continue;
		if (!shaped || !file.endsWith('.ts')) FS(`${folder}/${file}`).unlinkIfExistsSync();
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

const keyOf = (property: AnyObject): string => (
	property.key.type === 'Identifier' ? property.key.name : `${property.key.value}`
);

function tableOf(raw: string, where: string, file?: string): [string, AnyObject] {
	let src = raw;
	let ast: AnyObject;
	try {
		ast = parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
	} catch {
		src = (require('module') as AnyObject).stripTypeScriptTypes(raw);
		ast = parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
	}
	const found = ast.body.find((node: AnyObject) => node.type === 'ExportNamedDeclaration' &&
		node.declaration?.declarations && (!file || toID(node.declaration.declarations[0].id.name) === toID(file)));
	if (!found) throw new Error(`${where} has no table.`);
	return [src, found.declaration.declarations[0].init];
}

function literal(src: string, node: AnyObject, where: string, lenient: boolean, bases: AnyObject[] = [], depth = 0): any {
	if (node.type === 'Literal' && (['string', 'boolean'].includes(typeof node.value) ||
		Number.isFinite(node.value) || node.value === null)) return node.value;
	if (node.type === 'UnaryExpression' && node.operator === '-' && Number.isFinite(node.argument.value)) {
		return -node.argument.value;
	}
	if (node.type === 'ArrayExpression') {
		return node.elements.map((element: AnyObject) => literal(src, element, where, false));
	}
	if (node.type !== 'ObjectExpression') {
		throw new Error(`${where}: ${node.type} at ${node.start} is not allowed.`);
	}
	const out: [string, any][] = [];
	const inherits = node.properties.some((property: AnyObject) => property.type === 'Property' && keyOf(property) === 'inherit');
	const skipped = lenient ? codeKeys(node) : new Set<string>();
	for (const property of node.properties) {
		if (lenient && property.type !== 'Property') continue;
		const key = keyOf(property);
		if (skipped.has(key)) continue;
		if (UNSAFE.includes(key) || property.computed) {
			if (lenient) continue;
			throw new Error(`${where}: ${key} at ${property.start} is not allowed.`);
		}
		if (key === 'inherit') continue;
		if (property.method || /Function/.test(property.value.type)) {
			const start = property.method ? property.start : property.value.start;
			out.push([key, { [CODE]: src.slice(start, property.end) }]);
			continue;
		}
		try {
			const value = literal(src, property.value, where, lenient, bases.map(base => base[key]).filter(isObject), depth + 1);
			if (lenient && isObject(value) && !Object.keys(value).length && property.value.properties.some(
				(part: AnyObject) => part.type !== 'Property' || keyOf(part) !== 'inherit'
			)) continue;
			out.push([key, value]);
		} catch (e) {
			if (!lenient) throw e;
		}
	}
	if (depth > 1 && !inherits) {
		for (const key of new Set(bases.flatMap(base => Object.keys(base).filter(part => typeof base[part] !== 'function')))) {
			if (!node.properties.some((property: AnyObject) => property.type === 'Property' && keyOf(property) === key)) {
				out.push([key, null]);
			}
		}
	}
	return Object.fromEntries(out);
}

function read(folder: string, file: string, lenient = false, bases: AnyObject[] = []) {
	const raw = FS(`${folder}/${file}.ts`).readIfExistsSync();
	if (!raw) return undefined;
	const [src, init] = tableOf(raw, `${folder}/${file}.ts`, file);
	return literal(src, init, `${folder}/${file}.ts`, lenient, bases);
}

const nested = (value: any, wanted: any) => (isObject(value) && Object.values(value).some(part => typeof part === 'function') ? {
	inherit: true, ...Object.fromEntries(Object.entries(value).filter(([, part]) => typeof part !== 'function')),
	...Object.fromEntries(Object.entries(wanted || {}).filter(([, part]) => part === null || (part as AnyObject)?.[CODE])),
} : value);

function codeKeys(node: AnyObject) {
	const properties = node.properties.filter((property: AnyObject) => property.type === 'Property');
	const functions = properties.filter((property: AnyObject) => property.method || /Function/.test(property.value.type)).map(keyOf);
	const moves = (key: string) => STAT_EVENT.test(key) || PREFIX_EVENT.test(key);
	const cleared = properties.filter((property: AnyObject) => property.value.raw === 'null').map(keyOf).filter(moves);
	const moved = cleared.length ? [...cleared, ...functions.filter(moves)] : [];
	return new Set<string>([...functions, ...moved, ...moved.flatMap(key => EVENT_SUFFIXES.map(suffix => key + suffix))]);
}

function merge(
	raw: string, entries: AnyObject, where: string, base: AnyObject, built: AnyObject, below: AnyObject[], engine: AnyObject,
	previous: AnyObject
) {
	const [src, init] = tableOf(raw, where);
	const edits: [number, number, string][] = [];
	const text = (value: unknown) => JSON.stringify(canonical(value));
	const ident = (key: string) => (/^([a-zA-Z_$][\w$]*|0|[1-9]\d*)$/.test(key) ? key : JSON.stringify(key));
	const line = (key: string, value: any): string => value?.[CODE] || `${ident(key)}: ${js(value, '\t\t')}`;
	const seen = new Set<string>();
	for (const property of init.properties) {
		if (property.type !== 'Property' || property.value.type !== 'ObjectExpression') continue;
		const id = keyOf(property);
		seen.add(id);
		const current: AnyObject = literal(src, property.value, where, true, below.map(table => table[id]).filter(isObject), 1);
		const old = previous[id] || {};
		const fixed = (part: AnyObject, i: number, parts: AnyObject[]): boolean => {
			if (part.type !== 'Property') return true;
			const key = keyOf(part);
			const coded = codeKeys({ properties: parts }).has(key);
			if (parts === property.value.properties && key in old && (coded || JSON.stringify(old[key]).includes(CODE))) return false;
			if (coded) return true;
			if (part.value.type === 'ObjectExpression' && part.value.properties.some(fixed)) return true;
			try {
				literal(src, part.value, where, false);
				return false;
			} catch {
				return true;
			}
		};
		const wanted: AnyObject | undefined = entries[id] && { ...entries[id] };
		if (!wanted) {
			if (property.value.properties.some(fixed)) continue;
			const end = src[property.end] === ',' ? property.end + 1 : property.end;
			edits.push([src.lastIndexOf('\n', property.start) + 1, src[end] === '\n' ? end + 1 : end, '']);
			continue;
		}
		const inherits = property.value.properties.some(
			(part: AnyObject) => part.type === 'Property' && keyOf(part) === 'inherit'
		);
		if (!('name' in current) && wanted.name === engine[id]?.name) delete wanted.name;
		if (current.num === 0 && !('num' in wanted)) wanted.num = 0;
		if (text(current) === text(wanted) && !JSON.stringify(old).includes(CODE)) continue;
		const final = (key: string) => (inherits && built[id] && key in built[id] && typeof built[id][key] !== 'function' ?
			nested(built[id][key], wanted[key]) : wanted[key]);
		const lines: string[] = [];
		for (const [i, part] of property.value.properties.entries()) {
			const kept = fixed(part, i, property.value.properties);
			const key = part.type === 'Property' ? keyOf(part) : '';
			if (key === 'inherit' || kept || (key in wanted && text(current[key]) === text(wanted[key]))) {
				if (key && kept && text(current[key]) !== text(wanted[key])) {
					throw new Chat.ErrorMessage(`${id}'s ${key} is written in code, so it can only be changed in the dex's files.`);
				}
				lines.push(raw.slice(part.start, part.end));
			} else if (key in wanted) {
				lines.push(line(key, final(key)));
			}
			delete wanted[key];
		}
		for (const key of Object.keys(wanted)) lines.push(line(key, final(key)));
		edits.push([property.value.start, property.value.end, `{\n${lines.map(each => `\t\t${each},\n`).join('')}\t}`]);
	}
	const added = Object.keys(entries).filter(id => !seen.has(id)).map(id => {
		const { name, ...rest } = entries[id];
		const own = base[id] ? {
			inherit: true, ...Object.fromEntries(Object.entries(rest).map(([key, value]) => [
				key, built[id] && key in built[id] && typeof built[id][key] !== 'function' ? nested(built[id][key], value) : value,
			])),
		} : entries[id];
		return `\t${ident(id)}: ${js(own, '\t')},\n`;
	});
	const last = src.lastIndexOf('\n', init.end - 1) + 1;
	if (added.length) edits.push([last, last, added.join('')]);
	let out = raw;
	for (const [from, to, replacement] of edits.sort((x, y) => y[0] - x[0])) {
		out = out.slice(0, from) + replacement + out.slice(to);
	}
	return out;
}

export function folders() {
	const found = new Map<ID, string>();
	for (const name of FS(root()).readdirIfExistsSync()) {
		const settings = FS(`${root()}/${name}`).isDirectorySync() && FS(`${root()}/${name}/settings.json`).readIfExistsSync();
		if (settings) found.set(`d${JSON.parse(settings).number}` as ID, `${root()}/${name}`);
	}
	return found;
}

function ignoreSettings(folder: string) {
	FS(`${folder}/.git/info`).mkdirpSync();
	FS(`${folder}/.git/info/exclude`).writeSync('/settings.json\n');
}

export async function readDex(folder: string) {
	ignoreSettings(folder);
	const changes = (await git(folder, 'status', '--porcelain')).stdout;
	if (changes) {
		Monitor.warn(`Discarding unsaved changes in ${folder}:\n${changes}`);
		await git(folder, 'reset', '-q', '--hard');
		await git(folder, 'clean', '-qfd');
	}
	const settings = JSON.parse(FS(`${folder}/settings.json`).readSync());
	const { stdout } = await git(folder, 'log', '-1', '--format=%ct');
	const row: DexRow = {
		...canonical(JSON.parse(FS(`${folder}/dex.json`).readSync())),
		dexid: `d${settings.number}` as ID, ownerid: settings.owner.id, ownername: settings.owner.name,
		level: settings.level, server: settings.server, visibility: settings.visibility,
		password: settings.password, created: settings.created, updated: Number(stdout) * 1000,
	};
	if (isMod(row)) row.mod = modOf(folder);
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
	const shaped = FS(`${folder}/scripts.ts`).existsSync();
	const below = (table: string) => (shaped && Dex.dexes[row.mod] ?
		[baseOf(row).data, ...(row.server ? [baseOf(row, row.mod).data] : [])].map(data => (data as AnyObject)[table]) : []);
	const tiers = read(folder, 'formats-data', shaped, below('FormatsData')) || {};
	const learnsets = read(folder, 'learnsets', shaped, below('Learnsets')) || {};
	const entries = new Map<ID, SpeciesEntry>();
	for (const [id, { num, from, static: frozen, inheritsFrom, ...data }] of Object.entries({
		...Object.fromEntries(Object.keys({ ...tiers, ...learnsets }).map(id => [id, {}])), ...read(folder, 'pokedex', shaped, below('Pokedex')),
	}) as [ID, AnyObject][]) {
		const { learnset, ...events } = learnsets[id] || {};
		entries.set(id, {
			speciesid: id, num: num || 0, inheritsfrom: inheritsFrom || null, data: canonical({ ...data, ...tiers[id], ...events }),
			learnset: canonical(learnset || {}), sprites: {}, origin: originOf(from, data.name),
			trackdex: from && !frozen ? dexOf(from, row.name) : null,
		});
	}
	const effects = Object.fromEntries([...EFFECT_TABLES, 'TypeChart'].map(table => [table, new Map()])) as Effects;
	for (const table of [...EFFECT_TABLES, 'TypeChart'] as (EffectTable | 'TypeChart')[]) {
		for (const [id, { from, static: frozen, inheritsFrom, ...fields }] of Object.entries(read(folder, FILES[table][0], shaped, table === 'TypeChart' ? [] : below(table)) || {}) as [ID, AnyObject][]) {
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
			if (shaped && table !== 'TypeChart' && !fields.name) {
				fields.name = (Dex.dexes[row.mod]?.data as AnyObject)?.[table][id]?.name;
			}
			const data = canonical(strip(fields, ''));
			const entry = {
				effecttable: table, effectid: id, num: data.num || 0, inheritsfrom: inheritsFrom || null, data, code,
				events: {}, sprites: {}, origin: originOf(from, data.name),
				trackdex: from && !frozen ? dexOf(from, row.name) : null,
			} as EffectEntry;
			(effects[table] as Map<ID, AnyObject>).set(id, entry);
		}
	}
	const images: { [path: string]: AnyObject } = JSON.parse(FS(`${folder}/sprites.json`).readIfExistsSync() || '{}');
	for (const [id, refs] of Object.entries(images)) {
		if (id.includes('/')) continue;
		for (const [key, value] of Object.entries<string>(typeof refs === 'string' ? { '*': refs } : refs)) {
			const table: Table = key === 'item' ? 'Items' : key === 'type' ? 'TypeChart' : 'Pokedex';
			const entry = entriesOf({ entries, effects }, table).get(id as ID);
			if (!entry) throw new Error(`${row.name}'s sprite reference ${id} does not exist.`);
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
	const coded = EFFECT_TABLES.flatMap(table => [...effects[table].values()]).filter(entry => Object.keys(entry.code).length);
	if (coded.length) {
		const Pokedex = Object.fromEntries([...entries].map(([id, entry]) => [id, { ...originalOf(entry)?.species, ...entry.data }]));
		const lookup = lookupTables(base, Pokedex, effectiveEffects(effects));
		for (const entry of coded) {
			readEvents(base, entry, lookup, originalEffect(entry.effecttable, entry) as EffectEntry || undefined);
			entry.events = canonical(entry.events);
			entry.data = canonical(entry.data);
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
			if (!entry) throw new Error(`${row.name}'s sprite ${path} is for something that does not exist.`);
			const uploadid = uploadID(row.dexid, path);
			entry.sprites[owner === id ? kind : `${id}:${kind}`] = uploadid;
			const bytes = FS(`${folder}/sprites/${path}`).readBufferSync();
			const { width, height } = require('probe-image-size').sync(bytes) || {};
			if (!width) throw new Error(`${row.name}'s sprite ${path} is not an image.`);
			const { credits, species, ...display } = images[path] || {};
			const upload: Upload = {
				uploadid, sha: crypto.createHash('sha256').update(bytes).digest('hex'), kind, dexid: row.dexid, path,
				display: canonical(display),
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
	const path = FS(`${root()}/../next-id`);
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
				FS(to).mkdirpSync();
				undo.push(() => FS(to).rmdir(true));
				await git(to, 'init', '-q');
			}
			await exportDex(after, to, before);
			ignoreSettings(to);
			await git(to, 'add', '-A');
			if ((await git(to, 'status', '--porcelain')).stdout) {
				await git(to, '-c', 'user.name=Pokemon Showdown', '-c', 'user.email=server', 'commit', '-q', `--author=${author}`, '-m', message);
			}
			FS(`${to}/settings.json`).safeWriteSync(JSON.stringify({
				number: Number(after.row.dexid.slice(1)), owner: { id: after.row.ownerid, name: after.row.ownername },
				editors: Object.fromEntries(after.editors), level: after.row.level, server: after.row.server,
				visibility: after.row.visibility, password: after.row.password || null,
				created: after.row.created,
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
