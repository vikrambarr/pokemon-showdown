import { AsyncLocalStorage } from 'async_hooks';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as zlib from 'zlib';
import { promisify } from 'util';
import { FS, Utils } from '../../lib';
import {
	baseEffect, buildBase, buildDex, buildFormat, canStack, EFFECT_TABLES, fusedEngine, isBuiltDex, isObject, releaseDex,
	type DexLayer,
	type EffectTable,
} from '../../sim/dex-custom';
import { handlersOf } from '../../sim/dex-handlers';
import type { ModdedDex } from '../../sim/dex';
import type { Format, FormatData } from '../../sim/dex-formats';
import { TeamValidator } from '../../sim/team-validator';
import { Teams, type PokemonSet } from '../../sim/teams';
import { Tags } from '../../data/tags';
import * as sprites from './sprites';
import * as Files from './files';
import { HostedStream } from './hosted';
import { modScripts, ownHandlers } from './mods';
import { Replays, replays } from '../replays';
import {
	copySpecies, linkEvolutions, MOVE_SOURCE_REGEX, resolveEntries, resolveSpecies, staticSpecies, TIER_FIELDS,
	validateEntry, validateName,
	type Origin, type Original, type SpeciesEntry,
} from './species';
import {
	composeEffect, describeEffect, describeText, EDITABLE, EFFECT_NAMES, GETTERS, lookupTables, resolveEdits, staticEffect,
	validateEffect, type EffectEntry,
} from './effects';
import { composeType, resolveTypes, validateType, type TypeEntry } from './types';

export type Effects = { [table in EffectTable]: Map<ID, EffectEntry> } & { TypeChart: Map<ID, TypeEntry> };
export type Table = 'Pokedex' | EffectTable | 'TypeChart';
export type Visibility = 'public' | 'private';
export type Level = 'normal' | 'unlimited' | 'official';
export type RandbatsGameType = 'singles' | 'doubles';
export type Randbats = { [gameType in RandbatsGameType]: Map<ID, PokemonSet[]> };
type Entry = SpeciesEntry | EffectEntry | TypeEntry;

export interface DexRow {
	dexid: ID;
	ownerid: string;
	ownername: string;
	name: string;
	mod: string;
	species: ID[];
	removed: ID[];
	parents: ID[];
	level: Level;
	server: boolean;
	visibility: Visibility;
	password?: string | null;
	description: string;
	effectlists: { [table in ListTable]?: { added?: ID[], removed?: ID[] } };
	created: number;
	updated: number;
}

export type ListTable = 'Moves' | 'Abilities' | 'Items';
export const LIST_TABLES: ListTable[] = ['Moves', 'Abilities', 'Items'];

type Layer = DexLayer & {
	dexid: ID, name: string, digest: string, images?: { [uploadid: string]: AnyObject },
	origins?: { [speciesid: string]: string }, missingSprites?: { [table: string]: string[] },
};

export interface LoadedDex {
	row: DexRow;
	editors: Map<string, string>;
	entries: Map<ID, SpeciesEntry>;
	formats: Map<ID, FormatData>;
	effects: Effects;
	uploads: Map<string, sprites.Upload>;
	stale: string[];
	data: Layer;
	dex: ModdedDex;
	randbats: Randbats;
	genTables?: AnyObject;
}

type Stored = Pick<LoadedDex, 'row' | 'editors' | 'entries' | 'formats' | 'effects' | 'uploads' | 'randbats'>;

export const LOCKED_FORMAT = 'Custom Game';
export const MAX_SPRITE_STORAGE = 10 * 1024 * 1024;
export const MAX_DATA_STORAGE = 1024 * 1024;
export const MAX_DEPTH = 8;
const MAX_PARENTS = 8;
export const MAX_EDITORS = 8;
export const MAX_DESCRIPTION = 512;
export const MAX_RANDBATS_SETS = 200;
export const RANDBATS_GAME_TYPES: RandbatsGameType[] = ['singles', 'doubles'];
export const VISIBILITIES = ['public', 'private'];
export const LEVELS = ['normal', 'unlimited', 'official'];
const MAX_SEARCH_RESULTS = 50;
const MAX_POPULAR_FORMATS = 200;
const POPULAR_DAYS = 14;
const POPULAR_CACHE_TIME = 60 * 60 * 1000;

const GAME_TYPES = ['singles', 'doubles', 'triples', 'multi', 'freeforall'];
const FORMAT_LISTS = ['ruleset', 'banlist', 'unbanlist', 'restricted'];
export const FORMAT_FLAGS = ['bestOfDefault', 'teraPreviewDefault', 'itemClauseDefault', 'debug'];
const TIER_VIEWS = ['singles', 'natdex', 'doubles', 'vgc', 'lc', 'dexorder'];
const TIER_TAGS: { [view: string]: string[] } = {
	singles: ['ag', 'uber', 'ou', 'uubl', 'uu', 'rubl', 'ru', 'nubl', 'nu', 'publ', 'pu', 'zubl', 'zu', 'nfe'],
	natdex: ['ndag', 'nduber', 'ndou', 'nduubl', 'nduu', 'ndrubl', 'ndru', 'ndnfe', 'ndlc'],
	doubles: ['duber', 'dou', 'dbl', 'duu', 'dnu'],
};

export const dexes = new Map<ID, LoadedDex>();
const formatDexes = new Map<ID, ID>();
const savedSnapshots = new Set<string>();
const PRUNE_AGE = 24 * 60 * 60 * 1000;
const CLIENT_DATA_VERSION = 2;
const refreshing = new Map<ID, Promise<LoadedDex | null>>();
const unread = new Map<ID, string>();
const accounts = new Map<ID, string>();
const bases = new Map<string, ModdedDex>();
let registeredOn: typeof Dex | null = null;
let loading: Promise<void> | null = null;
const mutations = new AsyncLocalStorage<{
	dexes: Map<ID, LoadedDex>, stored: Map<ID, Stored | null>, notes: Map<ID, [number, string][]>,
	author: string, depth: number, snapshots: LoadedDex[],
}>();
let writing: Promise<unknown> = Promise.resolve();

function currentDexes() {
	return mutations.getStore()?.dexes || dexes;
}

export const formatID = (row: DexRow, name: string) => `${toID(row.name)}${toID(name)}${row.level === 'official' ? '' : row.dexid}` as ID;
const tableName = (table: Table) => (
	table === 'Pokedex' ? 'Pokemon' : table === 'TypeChart' ? 'type' : EFFECT_NAMES[table]
);
const TABLES: Table[] = ['Pokedex', ...EFFECT_TABLES, 'TypeChart'];

export function entriesOf(loaded: Pick<LoadedDex, 'entries' | 'effects'>, table: Table): Map<ID, Entry> {
	return table === 'Pokedex' ? loaded.entries : loaded.effects[table];
}

const MULTIPLIERS = [1, 2, 0.5, 0];

export const refOf = (dexid: ID) => `${toID(currentDexes().get(dexid)?.row.name)}-${dexid.slice(1)}`;
export const refTarget = (ref: string) => {
	const [, num, id] = /^(?:d|[a-z0-9]*-)(\d+)(?:\/(.*))?$/.exec(ref) || [];
	return [num ? `d${num}` as ID : null, id as ID] as const;
};

function originalData(table: Table, entry: Entry): AnyObject | null {
	const layer = entry.trackdex ? currentDexes().get(entry.trackdex)?.data : undefined;
	if (!layer) return null;
	const id = 'speciesid' in entry ? entry.speciesid : entry.effectid;
	if (table === 'Pokedex') {
		const species = layer.Pokedex[id];
		return species ? { species, learnset: layer.Learnsets[id], tiers: layer.FormatsData[id] || {} } : null;
	}
	if (table === 'TypeChart') {
		const type = layer.TypeChart?.[id];
		if (!type) return null;
		const attacks: AnyObject = {};
		for (const [other, data] of Object.entries(layer.TypeChart!)) {
			if (other !== id && data.damageTaken[entry.data.name] !== undefined) attacks[other] = MULTIPLIERS[data.damageTaken[entry.data.name]];
		}
		const damageTaken = Object.fromEntries(Object.entries(type.damageTaken).map(([key, code]) => [key, MULTIPLIERS[code]]));
		return { data: { name: entry.data.name, damageTaken, attacks, ...((type as AnyObject).isNonstandard === 'Past' ? { removed: true } : {}) } };
	}
	const edit = layer.effects?.[table as EffectTable]?.[id];
	if (!edit) return null;
	return { inheritsfrom: edit.inherit || null, data: edit.data, slots: edit.slots || {}, events: edit.events || {} };
}

export function originalOf(entry: SpeciesEntry): Original | null {
	const original = originalData('Pokedex', entry);
	return original && { species: original.species, learnset: original.learnset, tiers: original.tiers };
}

export function originalEffect(table: Table, entry: Entry): Entry | null {
	const original = originalData(table, entry);
	return original && { ...entry, ...original } as Entry;
}

export function effectiveOf(table: Table, entry: Entry): Entry | null {
	if (!entry.trackdex) return entry;
	if (table === 'Pokedex') return originalData(table, entry) && entry;
	const original = originalEffect(table, entry);
	if (!original) return null;
	if (table === 'TypeChart') return composeType(original as TypeEntry, entry as TypeEntry);
	return composeEffect(original as EffectEntry, entry as EffectEntry);
}

function spritesOf(table: Table, entry: Entry) {
	const from = (dexid: ID | null, id: string): { [key: string]: string } => (
		(dexid && currentDexes().get(dexid)?.data.sprites?.[table]?.[id]) || {}
	);
	const { '*': all, ...keys } = entry.sprites;
	const images = {
		...from(entry.trackdex, 'speciesid' in entry ? entry.speciesid : entry.effectid), ...(all ? from(...refTarget(all)) : {}),
	};
	for (const [key, value] of Object.entries(keys)) {
		const image = value.includes('/') ? from(...refTarget(value))[key] : value;
		if (image) images[key] = image;
	}
	return images;
}

function missingSprites(table: Table, entry: Entry) {
	const kept = spritesOf(table, entry);
	return Object.keys(entry.sprites).filter(key => {
		const [dexid, source] = refTarget(entry.sprites[key]);
		const other = dexid && currentDexes().get(dexid);
		return entry.sprites[key].includes('/') && !(key === '*' ? other && entriesOf(other, table).has(source) : kept[key]);
	});
}

export function isEdited(table: Table, entry: Entry) {
	const { name, num, ...data } = entry.data;
	if (Object.values(data).some(value => !isObject(value) || Object.keys(value).length)) return true;
	if (Object.keys(entry.sprites).length) return true;
	if (table === 'Pokedex') return !!Object.keys((entry as SpeciesEntry).learnset).length;
	return !!Object.keys((entry as EffectEntry).code).length || !!Object.keys((entry as EffectEntry).events).length;
}

function cleared(table: Table, entry: Entry): Entry {
	const data: AnyObject = { name: entry.data.name, ...(entry.data.num !== undefined ? { num: entry.data.num } : {}) };
	if (table === 'Pokedex') return { ...entry, data, learnset: {}, sprites: {} } as SpeciesEntry;
	if (table === 'TypeChart') return { ...entry, data: { ...data, damageTaken: {}, attacks: {} }, sprites: {} } as TypeEntry;
	return { ...entry, data, code: {}, events: {}, sprites: {} } as EffectEntry;
}

const followsCache = new WeakMap<object, Set<ID>>();

function followsOf(loaded: Pick<LoadedDex, 'entries' | 'effects'>) {
	let follows = followsCache.get(loaded);
	if (follows) return follows;
	follows = new Set();
	for (const table of TABLES) {
		for (const entry of entriesOf(loaded, table).values()) {
			if (entry.trackdex) follows.add(entry.trackdex);
		}
	}
	followsCache.set(loaded, follows);
	return follows;
}

function usesOf(loaded: LoadedDex) {
	return [...loaded.row.parents, ...followsOf(loaded)];
}

function reaches(from: ID[], to: ID) {
	const found = new Set(from);
	for (const dexid of found) {
		if (dexid === to) return true;
		const dex = currentDexes().get(dexid);
		for (const next of dex ? usesOf(dex) : []) found.add(next);
	}
	return false;
}

function newNum(table: Table, taken: Iterable<Entry> = []) {
	return Math.min(
		-10000, ...[...taken].map(other => other.num),
		...[...currentDexes().values()].flatMap(other => [...entriesOf(other, table).values()].map(each => each.num))
	) - 1;
}

function isBase(dex: ModdedDex, table: Table, id: ID) {
	return !!dex.data[table][id];
}

export function parentsOf(loaded: LoadedDex) {
	return loaded.row.parents.map(dexid => currentDexes().get(dexid)).filter(parent => parent) as LoadedDex[];
}

function childrenOf(loaded: LoadedDex) {
	return [...currentDexes().values()].filter(other => other.row.parents.includes(loaded.row.dexid));
}

export function ancestorsOf(loaded: LoadedDex) {
	const found = [loaded];
	for (const dex of found) {
		for (const parent of parentsOf(dex)) {
			if (!found.includes(parent)) found.push(parent);
		}
	}
	return found;
}

function parentLayers(row: DexRow) {
	return row.parents.map(dexid => {
		const parent = currentDexes().get(dexid);
		if (!parent) throw new Chat.ErrorMessage(`${row.name} is based on a dex that is not loaded.`);
		return parent;
	});
}

function baseKey(row: DexRow, mod = Files.isMod(row) ? Dex.mod(row.mod).parentMod : row.mod) {
	return `${mod}:${row.parents.map(dexid => currentDexes().get(dexid)?.data.hash).join(',')}`;
}

export function baseOf(row: DexRow, mod = Files.isMod(row) ? Dex.mod(row.mod).parentMod : row.mod): ModdedDex {
	const parents = parentLayers(row);
	if (!parents.length) return fusedEngine(Dex, mod);
	if (parents.length === 1 && parents[0].row.mod === mod) return parents[0].dex;
	const key = baseKey(row, mod);
	if (!bases.has(key)) bases.set(key, buildBase({ mod, parents: parents.map(parent => parent.data.hash) }, Dex));
	return bases.get(key)!;
}

function pruneBases() {
	const used = new Set([...currentDexes().values()].flatMap(loaded => [baseKey(loaded.row), baseKey(loaded.row, loaded.row.mod)]));
	for (const [key, base] of bases) {
		if (used.has(key)) continue;
		releaseDex(base);
		bases.delete(key);
	}
}

export function baseName(row: DexRow) {
	if (!row.parents.length) {
		const mod = Files.isMod(row) ? Dex.mod(row.mod).parentMod : row.mod;
		if (isGen(mod)) return `Gen ${mod.slice(3)}`;
		return [...currentDexes().values()].find(other => Files.isMod(other.row) && other.row.mod === mod)?.row.name || mod;
	}
	const parents = row.parents.map(dexid => currentDexes().get(dexid));
	const names = parents.map((parent, i) => parent?.row.name || row.parents[i]).join(' + ');
	return Files.isMod(row) || parents.every(parent => parent?.row.mod === row.mod) ? names : `${names} (on ${row.mod})`;
}

function depthOf(loaded: LoadedDex): number {
	return Math.max(0, ...parentsOf(loaded).map(parent => depthOf(parent) + 1));
}

function heightOf(loaded: LoadedDex): number {
	return Math.max(0, ...childrenOf(loaded).map(child => heightOf(child) + 1));
}

const dataSizes = new WeakMap<DexLayer, number>();
const randbatsSizes = new WeakMap<Map<ID, PokemonSet[]>, number>();

const megabytes = (bytes: number) => (
	bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`
);

function formatsSize(loaded: LoadedDex) {
	return [...loaded.formats].filter(([formatid]) => formatid !== formatID(loaded.row, LOCKED_FORMAT))
		.reduce((total, [, data]) => total + Buffer.byteLength(JSON.stringify(data)), 0);
}

function layerSize({ dexid, name, digest, images, origins, missingSprites, ...data }: Layer, base: ModdedDex) {
	const known: AnyObject = {};
	const tables = { Pokedex: data.Pokedex, Learnsets: data.Learnsets, FormatsData: data.FormatsData, ...data.effects };
	for (const [table, entries] of Object.entries(tables)) {
		for (const id in entries) {
			const entry = (base.data as AnyObject)[table][id];
			if (entry) (known[table] ||= {})[id] = entry;
		}
	}
	return zlib.zstdCompressSync(JSON.stringify({ ...data, hash: '' }), {
		dictionary: Buffer.from(JSON.stringify(known)), params: { [zlib.constants.ZSTD_c_compressionLevel]: 9 },
	}).byteLength;
}

function randbatsSize(randbats: Randbats) {
	return RANDBATS_GAME_TYPES.reduce((total, gameType) => {
		const sets = randbats[gameType];
		let size = randbatsSizes.get(sets);
		if (size === undefined) {
			randbatsSizes.set(sets, size = sets.size ? zlib.zstdCompressSync(JSON.stringify([...sets]), {
				params: { [zlib.constants.ZSTD_c_compressionLevel]: 9 },
			}).byteLength : 0);
		}
		return total + size;
	}, 0);
}

export function dataSize(loaded: LoadedDex) {
	let size = dataSizes.get(loaded.data);
	if (size === undefined) {
		dataSizes.set(loaded.data, size = layerSize(loaded.data, baseOf(loaded.row)) + formatsSize(loaded));
	}
	return size + randbatsSize(loaded.randbats);
}

function checkStorage(row: DexRow, used: number) {
	if (used > MAX_DATA_STORAGE) {
		throw new Chat.ErrorMessage(`That would use ${megabytes(used)} of ${row.ownername}'s ${megabytes(MAX_DATA_STORAGE)} dex data storage.`);
	}
}

function ownedDexes(account: string) {
	return [...currentDexes().values()].filter(loaded => (
		loaded.row.ownerid === account && loaded.row.level === 'normal'
	));
}

export function dataUsed(account: string, except?: ID) {
	return ownedDexes(account).filter(loaded => loaded.row.dexid !== except)
		.reduce((total, loaded) => total + dataSize(loaded), 0);
}

export function spritesUsed(account: string, adding = 0) {
	return ownedDexes(account).flatMap(loaded => [...loaded.uploads.values()].filter(image => image.dexid === loaded.row.dexid))
		.reduce((total, image) => total + image.bytes, adding);
}

export function load() {
	return (loading ||= (async () => {
		for (const [dexid, folder] of Files.folders()) unread.set(dexid, folder);
		for (const dexid of [...unread.keys()]) {
			if (!currentDexes().has(dexid)) await refresh(dexid);
		}
		setInterval(() => {
			if (registeredOn !== Dex) reregister();
		}, 5 * 1000).unref();
		await saveGens();
		const pruning = () => void prune().catch(err => Monitor.crashlog(err, 'Pruning dex snapshots'));
		setInterval(pruning, PRUNE_AGE).unref();
		pruning();
	})());
}

function reregister() {
	const validate = Dex.formats.validate;
	Dex.formats.validate = function (name: string) {
		const formatid = toID(name.split('@@@')[0]);
		return validate.call(formatDexes.has(formatid) ? Dex.mod(Dex.formats.get(formatid).mod).formats : this, name);
	};
	const ordered = [...currentDexes().values()].sort((a, b) => depthOf(a) - depthOf(b));
	for (const loaded of [...ordered].reverse()) {
		releaseEngines(loaded);
		releaseDex(loaded.dex);
	}
	bases.clear();
	for (const loaded of ordered) {
		loaded.dex = buildDex(loaded.data, Dex);
		register(loaded);
	}
	registeredOn = Dex;
}

function hostedLayers(loaded: LoadedDex) {
	const found = new Set<LoadedDex>();
	const order: LoadedDex[] = [];
	const visit = (layer: LoadedDex) => {
		if (found.has(layer)) return;
		found.add(layer);
		for (const parent of parentsOf(layer)) visit(parent);
		order.push(layer);
	};
	if (!loaded.row.server) visit(loaded);
	return order.reverse().filter(layer => Files.isHosted(layer.row));
}

export function laddered(loaded: LoadedDex, data: FormatData) {
	return loaded.row.level !== 'normal' && loaded.row.visibility === 'public' && !data.debug &&
		!hostedLayers(loaded).length;
}

function formatData(loaded: LoadedDex, data: FormatData, formatid: ID): FormatData {
	return {
		...data, id: formatid, name: `[${loaded.row.name}] ${data.name}`,
		searchShow: laddered(loaded, data), challengeShow: true, tournamentShow: !hostedLayers(loaded).length,
	};
}

const formatModsCache = new Map<string, string[]>();

function formatMods(loaded: LoadedDex) {
	const own = Dex.mod(loaded.row.mod).currentMod;
	if (!formatModsCache.has(own)) {
		const used = new Set(Dex.formats.all().filter(format => format.effectType === 'Format' && !format.team)
			.map(format => format.mod));
		const builtOn = (id: string) => {
			if (!Dex.dexes[id] || isBuiltDex(id) || id.includes('tiers')) return false;
			if (Dex.mod(id).gen !== Dex.mod(loaded.row.mod).gen) return false;
			for (let parent = Dex.mod(id).includeData().parentMod; parent; parent = Dex.mod(parent).includeData().parentMod) {
				if (Dex.mod(parent).currentMod === own) return true;
			}
			return false;
		};
		formatModsCache.set(own, [
			'', ...[...used].filter(builtOn),
			...[...used].filter(id => canStack(Dex, own, id)).map(id => `${id}${own}`),
		]);
	}
	return formatModsCache.get(own)!;
}

function modName(loaded: LoadedDex, mod: string) {
	const own = Dex.mod(loaded.row.mod).currentMod;
	const id = mod.endsWith(own) ? mod.slice(0, -own.length) : '';
	return id && canStack(Dex, own, id) ? `${own} + ${id}` : mod || loaded.row.mod;
}

function modOf(loaded: LoadedDex, mod?: string) {
	return mod && formatMods(loaded).includes(mod) ? mod : null;
}

const engineDexes = new WeakMap<LoadedDex, Map<string, ModdedDex>>();

function formatDex(loaded: LoadedDex, data: FormatData) {
	const mod = modOf(loaded, data.mod);
	if (!mod) return loaded.dex;
	const built = engineDexes.get(loaded) || new Map<string, ModdedDex>();
	engineDexes.set(loaded, built);
	if (!built.has(mod)) built.set(mod, buildDex({ hash: loaded.data.hash, engine: mod }, Dex));
	return built.get(mod)!;
}

function releaseEngines(loaded: LoadedDex) {
	for (const dex of engineDexes.get(loaded)?.values() || []) releaseDex(dex);
	engineDexes.delete(loaded);
}

export function register(loaded: LoadedDex) {
	for (const [formatid, data] of loaded.formats) {
		formatDexes.set(formatid, loaded.row.dexid);
		if (loaded.stale.some(message => message.startsWith(`${data.name} is invalid: `))) continue;
		const format = buildFormat(formatDex(loaded, data), formatData(loaded, data, formatid));
		Dex.formats.rulesetCache.set(formatid, format);
		Dex.data.Rulesets[formatid] = { ...format, ruleTable: null };
		Dex.mod(format.mod).data.Rulesets[formatid] = { ...format, ruleTable: null };
		Dex.mod(format.mod).formats.rulesetCache.set(formatid, format);
	}
}

function unregister(loaded: LoadedDex) {
	for (const formatid of loaded.formats.keys()) {
		const mod = Dex.formats.rulesetCache.get(formatid)?.mod;
		if (mod) {
			Dex.mod(mod).formats.rulesetCache.delete(formatid);
			delete Dex.mod(mod).data.Rulesets[formatid];
		}
		Dex.formats.rulesetCache.delete(formatid);
		delete Dex.data.Rulesets[formatid];
		formatDexes.delete(formatid);
	}
	releaseEngines(loaded);
	releaseDex(loaded.dex);
}

const noEffects = (): Effects => ({
	Moves: new Map(), Abilities: new Map(), Items: new Map(), Conditions: new Map(), TypeChart: new Map(),
});

export function effectiveEffects(effects: Effects, gone: (entry: Entry) => void = () => {}) {
	const shown = noEffects();
	for (const table of TABLES.slice(1) as (EffectTable | 'TypeChart')[]) {
		for (const [id, entry] of effects[table]) {
			const effective = effectiveOf(table, entry);
			if (effective) (shown[table] as Map<ID, Entry>).set(id, effective);
			else gone(entry);
		}
	}
	return shown;
}

const KINDS: { [kind: string]: string } = {
	array: 'a list', object: 'an object', string: 'text', number: 'a number', boolean: 'true or false',
};
const FREE_TEXT = ['desc', 'shortDesc', 'evoCondition'];
const shapes = new WeakMap<ModdedDex, Map<string, Set<string>>>();
const kindOf = (value: unknown) => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value);
const has = (value: unknown, pattern: RegExp): boolean => (typeof value === 'string' ? pattern.test(value) : !!value &&
	typeof value === 'object' && Object.entries(value).some(([key, each]) => pattern.test(key) || has(each, pattern)));

function problemsOf(dex: ModdedDex, table: Table, data: AnyObject, open: boolean) {
	if (!shapes.has(dex)) {
		const found = new Map<string, Set<string>>();
		const add = (key: string, value: unknown) => {
			if (!found.has(key)) found.set(key, new Set());
			found.get(key)!.add(kindOf(value));
		};
		const sources = [['Pokedex', 'FormatsData'], ['Pokedex', 'Learnsets'], ...TABLES.map(each => [each, each])];
		for (const [name, source] of sources) {
			for (const entry of [Dex, dex].flatMap(each => Object.values(each.data[source as Table])) as AnyObject[]) {
				for (const [field, value] of Object.entries(entry)) {
					add(`${name}.${field}`, value);
					for (const [key, each] of isObject(value) || Array.isArray(value) ? Object.entries(value) : []) {
						add(`${name}.${field}.`, each);
						if (isObject(value)) add(`${name}.${field}.${key}`, each);
					}
				}
			}
		}
		shapes.set(dex, found);
	}
	const found = shapes.get(dex)!;
	const kinds = (key: string) => [...found.get(key)!].map(kind => KINDS[kind]).filter(Boolean).join(' or ');
	const problems = [];
	if (/<[a-z!/?]/i.test(typeof data.evoCondition === 'string' ? data.evoCondition : '')) {
		problems.push(`evoCondition can't contain HTML.`);
	}
	for (const [field, value] of Object.entries(data)) {
		if (has({ [field]: value }, /\p{Cc}/u)) problems.push(`${field} can't contain line breaks.`);
		if (!FREE_TEXT.includes(field) && has({ [field]: value }, /[<>&"]/)) problems.push(`${field} can't contain HTML.`);
		if (!FREE_TEXT.includes(field) && has({ [field]: value }, /\|/)) problems.push(`${field} can't contain |.`);
		const outer = `${table}.${field}`;
		if (!open && !found.has(outer) && ![...FREE_TEXT, 'name', 'num', 'anim'].includes(field) &&
			!['Conditions', 'TypeChart'].includes(table)) {
			problems.push(`${field} is not a valid ${table} field.`);
		}
		if (value === null || !found.has(outer)) continue;
		if (!found.get(outer)!.has(kindOf(value))) {
			problems.push(`${field} must be ${kinds(outer)}.`);
			continue;
		}
		for (const [key, each] of Object.entries(found.has(`${outer}.`) && typeof value === 'object' ? value : {})) {
			const inner = isObject(value) && found.has(`${outer}.${key}`) ? `${outer}.${key}` : `${outer}.`;
			if (each !== null && !found.get(inner)!.has(kindOf(each))) problems.push(`${field}.${key} must be ${kinds(inner)}.`);
		}
	}
	return problems;
}

function compile(
	row: DexRow, entries: Map<ID, SpeciesEntry>, effects: Effects, stale?: string[], limit = true,
	uploads = new Map<string, sprites.Upload>()
): Layer {
	const base = baseOf(row);
	const problems = stale || [];
	const known = currentDexes().get(row.dexid)?.stale || [];
	const fail = (message: string, drop: () => void) => {
		if (!stale && !known.includes(message)) throw new Chat.ErrorMessage(message);
		problems.push(message);
		drop();
	};
	const sorted = <T>(map: Map<ID, T>) => [...map].sort(([a], [b]) => a.localeCompare(b));
	const listed = new Map(entries);
	const originals = new Map<ID, Original>();
	for (const [id, entry] of entries) {
		if (!entry.trackdex) continue;
		const original = originalOf(entry);
		if (original) originals.set(id, original);
		else fail(`${entry.data.name}'s original was not found.`, () => listed.delete(id));
	}
	const shown = effectiveEffects(effects, entry => fail(`${entry.data.name}'s original was not found.`, () => {}));
	const missingType = (name: unknown) => typeof name === 'string' && name !== '???' &&
		!shown.TypeChart.has(toID(name)) && !base.data.TypeChart[toID(name)];
	for (const table of TABLES.slice(1) as (EffectTable | 'TypeChart')[]) {
		for (const [id, { data }] of shown[table] as Map<ID, Entry>) {
			const typed = table !== 'Items' ? [] : Object.entries({
				'naturalGift.type': data.naturalGift?.type, onPlate: data.onPlate, onMemory: data.onMemory,
				onDrive: data.onDrive, zMoveType: data.zMoveType,
			}).filter(([, type]) => missingType(type));
			const found = [
				...problemsOf(base, table, data, row.level === 'official'), toID(data.name ?? id) !== id && `name does not match its ID.`,
				data.name !== (base.data[table] as AnyObject)[id]?.name && /[,[\]{}@]/.test(data.name) &&
				`name can't contain , [ ] { } @.`,
				...typed.map(([field, type]) => `${field} is ${type}, which does not exist in this dex.`),
				[data.multihit].flat().some(hits => hits > 10) && `multihit can be at most 10.`,
			];
			for (const problem of found.filter(Boolean)) fail(`${id}'s ${problem}`, () => shown[table].delete(id));
		}
	}
	const custom = sorted(listed).map(([id]) => id).filter(id => !base.data.Pokedex[id]);
	const resolved = resolveEntries(base, sorted(listed).map(([, entry]) => entry), originals);
	for (const id of originals.keys()) {
		const learnset: AnyObject = resolved.Learnsets[id]?.learnset || {};
		for (const move of Object.keys(learnset)) {
			if (base.data.Moves[move] || shown.Moves.has(move as ID)) continue;
			delete learnset[move];
			problems.push(`${resolved.Pokedex[id].name} learns ${move}, which does not exist in this dex.`);
		}
	}
	const TypeChart = resolveTypes(base, sorted(shown.TypeChart).map(([, entry]) => entry));
	const lookup = lookupTables(base, resolved.Pokedex, shown);
	const edits: NonNullable<DexLayer['effects']> = {};
	for (const table of EFFECT_TABLES) {
		for (const [id, entry] of sorted(shown[table])) {
			const found: string[] = [];
			(edits[table] ||= {})[id] = resolveEdits(base, entry, lookup, found);
			for (const message of found) fail(message, () => {});
		}
	}
	for (const entry of shown.Items.values()) {
		for (const mega of Object.values(entry.data.megaStone || {})) {
			const species: AnyObject | undefined = resolved.Pokedex[toID(mega)];
			if (species && !species.requiredItem) species.requiredItem = entry.data.name;
		}
	}
	const exists = (name: string) => !!(resolved.Pokedex[toID(name)] || base.data.Pokedex[toID(name)]);
	const drop = (id: string) => () => {
		delete resolved.Pokedex[id];
		delete resolved.Learnsets[id];
		delete resolved.FormatsData[id];
		if (custom.includes(id as ID)) custom.splice(custom.indexOf(id as ID), 1);
	};
	for (const [id, { learnset }] of Object.entries(resolved.Learnsets) as [string, AnyObject][]) {
		for (const [move, sources] of Object.entries(isObject(learnset) ? learnset : {})) {
			if (!/^[a-z0-9]+$/.test(move) || !Array.isArray(sources) ||
				sources.some(source => typeof source !== 'string' || !MOVE_SOURCE_REGEX.test(source))) {
				fail(`${id} learns ${toID(move)} from an invalid source.`, () => delete learnset[move]);
			}
		}
	}
	for (let dropped = true; dropped;) {
		dropped = false;
		for (const [id, species] of Object.entries(resolved.Pokedex)) {
			const shape = [
				...problemsOf(base, 'Pokedex', {
					...resolved.Learnsets[id], ...resolved.FormatsData[id], ...species, learnset: null,
				}, row.level === 'official'),
				toID(species.name) !== id && `name does not match its ID.`,
				species.name !== base.data.Pokedex[id]?.name && /[,[\]{}@]/.test(species.name) && `name can't contain , [ ] { } @.`,
				species.requiredAbility && !species.battleOnly && `requiredAbility requires battleOnly.`,
				Array.isArray(species.battleOnly) && !Array.isArray(base.data.Pokedex[id]?.battleOnly) &&
				`battleOnly must be one Pokemon.`,
			].filter(Boolean).map(problem => `${id}'s ${problem}`);
			const missing = !shape.length && species.types?.find(type => type !== '???' && !TypeChart[toID(type)] &&
				!base.data.TypeChart[toID(type)] && !base.data.Pokedex[id]?.types.includes(type));
			const baseSpecies = species.baseSpecies || '';
			const found = shape.length ? shape : [
				!species.types?.length && `${species.name || id} has no types.`,
				missing && `${species.name} is ${missing} type, which does not exist in this dex.`,
				baseSpecies && !exists(baseSpecies) &&
				`${species.name} is a forme of ${baseSpecies}, which does not exist in this dex.`,
			].filter(Boolean) as string[];
			for (const problem of found) fail(problem, drop(id));
			if (found.length) dropped = true;
		}
	}
	for (const species of Object.values(resolved.Pokedex) as AnyObject[]) {
		if (species.otherFormes) species.otherFormes = species.otherFormes.filter(exists);
		if (species.formeOrder) species.formeOrder = species.formeOrder.filter(exists);
	}
	for (const [id, edit] of Object.entries(edits.Moves || {})) {
		const type = edit.data.type;
		if (type && type !== '???' && !TypeChart[toID(type)] && !base.data.TypeChart[toID(type)]) {
			fail(`${edit.data.name || 'A move'} is ${type} type, which does not exist in this dex.`, () => delete edits.Moves![id]);
		}
	}
	const parents = parentLayers(row).map(parent => parent.data);
	const species = parents.length ? [...new Set([
		...parents.flatMap(parent => parent.species).filter(id => !row.removed.includes(id as ID)), ...row.species, ...custom,
	])] : [...row.species, ...custom];
	const available = new Set<string>([...gameSpecies(Dex.mod(row.mod)), ...parents.flatMap(parent => parent.species)]);
	const evolutions = linkEvolutions(base, resolved.Pokedex, species, available, listed);
	const lists: NonNullable<DexLayer['lists']> = {};
	for (const table of LIST_TABLES) {
		const inherited = parents.map(parent => parent.lists?.[table] || { added: [], removed: [] });
		const added = new Set(inherited.flatMap(list => list.added));
		const removed = new Set(inherited.length ? inherited[0].removed.filter(id => inherited.every(list => list.removed.includes(id))) : []);
		for (const id of row.effectlists?.[table]?.removed || []) {
			removed.add(id);
			added.delete(id);
		}
		for (const id of row.effectlists?.[table]?.added || []) {
			added.add(id);
			removed.delete(id);
		}
		if (added.size || removed.size) lists[table] = { added: [...added].sort(), removed: [...removed].sort() };
	}
	const images: NonNullable<DexLayer['sprites']> = {};
	const files: NonNullable<Layer['images']> = {};
	const missing: NonNullable<Layer['missingSprites']> = {};
	for (const table of TABLES) {
		const from = table === 'Pokedex' ? listed : shown[table];
		for (const [id, entry] of sorted(from as Map<ID, Entry>)) {
			const kept = spritesOf(table, entry);
			if (Object.keys(kept).length) (images[table] ||= {})[id] = kept;
			for (const image of Object.values(kept).map(uploadid => uploads.get(uploadid))) {
				if (image) {
					files[image.uploadid] = {
						file: `${image.sha}.${image.format}`, width: image.width, height: image.height,
						...image.display, pixelated: true,
					};
				}
			}
			for (const key of missingSprites(table, entry)) {
				(missing[table] ||= []).push(key.includes(':') ? key.split(':')[0] : id);
				const other = currentDexes().get(refTarget(entry.sprites[key])[0]!);
				problems.push(`${entry.data.name}'s ${key === '*' ? 'sprites' : `${key} sprite`} from ${other ? other.row.name : 'a deleted dex'} ${key === '*' ? 'are' : 'is'} missing.`);
			}
		}
	}
	const origins = Object.fromEntries([...entries.values()].filter(entry => entry.origin)
		.map(entry => [entry.speciesid, originName(entry.origin!)]));
	const content = {
		dexid: row.dexid, name: row.name, digest: engineDigest(row.mod),
		mod: row.mod, ...(parents.length ? { parents: parents.map(parent => parent.hash) } : {}), species, ...resolved,
		...(Object.keys(evolutions).length ? { evolutions } : {}),
		...(Object.keys(TypeChart).length ? { TypeChart } : {}),
		...(Object.keys(edits).length ? { effects: edits } : {}),
		...(Object.keys(lists).length ? { lists } : {}),
		...(Object.keys(images).length ? { sprites: images } : {}),
		...(Object.keys(files).length ? { images: Files.canonical(files) } : {}),
		...(Object.keys(origins).length ? { origins: Files.canonical(origins) } : {}),
		...(Object.keys(missing).length ? { missingSprites: missing } : {}),
	};
	const hash = crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 20);
	const data = { hash, ...content };
	const old = currentDexes().get(row.dexid);
	if (limit && row.level === 'normal' && mutations.getStore()) {
		const size = layerSize(data, base) + (old ? formatsSize(old) + randbatsSize(old.randbats) : 0);
		if (!old || size > dataSize(old)) checkStorage(row, dataUsed(row.ownerid, row.dexid) + size);
	}
	return data;
}

function check(data: DexLayer) {
	let built: ModdedDex;
	try {
		built = buildDex(data, Dex);
	} catch (e: any) {
		throw new Chat.ErrorMessage(`Dex error: ${e.message}`);
	}
	try {
		checkEvolutions(built);
	} finally {
		releaseDex(built);
	}
}

function checkEvolutions(dex: ModdedDex) {
	const children = new Map<ID, Set<ID>>();
	const link = (from: string | undefined, to: string) => {
		if (!from) return;
		if (!children.has(toID(from))) children.set(toID(from), new Set());
		children.get(toID(from))!.add(toID(to));
	};
	for (const id in dex.data.Pokedex) {
		const species: AnyObject = dex.data.Pokedex[id];
		link(species.prevo, id);
		for (const evo of species.evos || []) link(id, evo);
	}
	const done = new Set<ID>();
	const visit = (path: ID[]) => {
		for (const next of children.get(path[path.length - 1]) || []) {
			if (path.includes(next)) {
				const names = path.slice(path.indexOf(next)).map(id => (dex.data.Pokedex[id] as AnyObject | undefined)?.name || id);
				throw new Chat.ErrorMessage(names.length === 1 ? `${names[0]} can't evolve into itself.` :
					`${Chat.toListString(names)} evolve into each other in a loop.`);
			}
			if (!done.has(next)) visit([...path, next]);
		}
		done.add(path[path.length - 1]);
	};
	for (const id of children.keys()) {
		if (!done.has(id)) visit([id]);
	}
}

export function make(
	row: DexRow, editors: Map<string, string>, entries: Map<ID, SpeciesEntry>, formats: Map<ID, FormatData>,
	effects: Effects, uploads: Map<string, sprites.Upload>, randbats: Randbats, limit = true
) {
	const stale: string[] = [];
	const data = compile(row, entries, effects, stale, limit, uploads);
	check(data);
	return { row, editors, entries, formats, effects, uploads, randbats, stale, data, dex: buildDex(data, Dex) };
}

const noRandbats = (): Randbats => ({ singles: new Map(), doubles: new Map() });

export async function refresh(dexid: ID, cascade = false): Promise<LoadedDex | null> {
	const hash = currentDexes().get(dexid)?.data.hash;
	const next = (refreshing.get(dexid) || Promise.resolve(null)).catch(() => null).then(() => reload(dexid, cascade));
	refreshing.set(dexid, next);
	const loaded = await next;
	for (const other of [...currentDexes().values()]) {
		if (other.row.parents.includes(dexid) || followsOf(other).has(dexid) || (loaded?.data.hash !== hash &&
			TABLES.some(table => [...entriesOf(other, table).values()].some(entry => entry.origin?.dexid === dexid ||
				Object.values(entry.sprites).some(value => refTarget(value)[0] === dexid))))) await refresh(other.row.dexid, true);
	}
	return loaded;
}

function inputsOf(loaded: LoadedDex): Stored {
	return {
		row: { ...loaded.row }, editors: new Map(loaded.editors), entries: new Map(loaded.entries),
		formats: new Map([...loaded.formats].filter(([formatid]) => formatid !== formatID(loaded.row, LOCKED_FORMAT))),
		effects: Object.fromEntries(TABLES.slice(1).map(table => [table, new Map(entriesOf(loaded, table))])) as Effects,
		uploads: new Map([...loaded.uploads].filter(([, upload]) => upload.dexid === loaded.row.dexid)),
		randbats: { singles: new Map(loaded.randbats.singles), doubles: new Map(loaded.randbats.doubles) },
	};
}

async function readDex(dexid: ID): Promise<Stored | null> {
	const folder = unread.get(dexid);
	if (!folder) return null;
	unread.delete(dexid);
	const { row, editors } = await Files.readDex(folder);
	for (const parent of row.parents) {
		if (!currentDexes().has(parent)) await refresh(parent);
	}
	return { row, editors, ...await Files.loadDex(row, Files.folderOf(row), async source => {
		if (!currentDexes().has(source) && !refreshing.has(source)) await refresh(source);
	}) };
}

async function reload(dexid: ID, cascade = false) {
	const active = mutations.getStore();
	const old = currentDexes().get(dexid);
	const stored = active?.stored.has(dexid) ? active.stored.get(dexid)! : old ? inputsOf(old) : await readDex(dexid);
	const uploads = new Map<string, sprites.Upload>();
	const others = [...currentDexes().values()];
	for (const table of stored ? TABLES : []) {
		for (const entry of entriesOf(stored!, table).values()) {
			for (const uploadid of Object.values(spritesOf(table, entry))) {
				const upload = stored!.uploads.get(uploadid) || others.find(other => other.uploads.has(uploadid))?.uploads.get(uploadid);
				if (upload) uploads.set(uploadid, upload);
			}
		}
	}
	if (registeredOn !== Dex) reregister();
	const loaded = stored ? make(
		{ ...stored.row }, new Map(stored.editors), new Map(stored.entries),
		new Map([...stored.formats.values()].map(data => [formatID(stored.row, data.name), data])),
		Object.fromEntries(TABLES.slice(1).map(table => [table, new Map(entriesOf(stored, table))])) as Effects, uploads,
		{ singles: new Map(stored.randbats.singles), doubles: new Map(stored.randbats.doubles) }, !cascade,
	) : null;
	if (loaded) {
		const from = Dex.formats.get(`gen${loaded.dex.gen}customgame`);
		loaded.formats.set(formatID(loaded.row, LOCKED_FORMAT), {
			name: LOCKED_FORMAT, from: from.id, gameType: from.gameType, ruleset: [...from.ruleset], debug: true,
		} as FormatData);
		for (const [formatid, data] of loaded.formats) {
			try {
				Dex.formats.getRuleTable(buildFormat(formatDex(loaded, data), formatData(loaded, data, formatid)));
			} catch (e: any) {
				const message = `${data.name} is invalid: ${e.message}`;
				if (active && !cascade && !old?.stale.includes(message)) {
					releaseEngines(loaded);
					releaseDex(loaded.dex);
					throw new Chat.ErrorMessage(message);
				}
				loaded.stale.push(message);
			}
		}
	}
	if (old) {
		if (active) releaseDex(old.dex);
		else unregister(old);
	}
	if (loaded) {
		currentDexes().set(dexid, loaded);
		if (!active) register(loaded);
		if (loaded.row.level === 'official') {
			if (active) active.snapshots.push(loaded);
			else void saveSnapshots(loaded).catch(err => Monitor.crashlog(err, 'A dex snapshot'));
		}
	} else {
		currentDexes().delete(dexid);
	}
	pruneBases();
	return loaded;
}

export function findDex(name: string) {
	const [, num] = /-(\d+)$/.exec(name.trim()) || [];
	const id = num ? `d${num}` as ID : toID(name);
	return currentDexes().get(id) || [...currentDexes().values()].find(loaded => loaded.row.level === 'official' && toID(loaded.row.name) === id);
}

const genDexes = new Map<ID, LoadedDex>();

export function viewDex(name: string) {
	const id = toID(name);
	if (!isGen(id)) return findDex(name);
	if (!genDexes.has(id)) {
		const row: DexRow = {
			dexid: id, ownerid: '', ownername: '', name: `Gen ${id.slice(3)}`, mod: id,
			species: gameSpecies(Dex.mod(id)), removed: [], parents: [], level: 'official', server: false,
			visibility: 'public', description: '', effectlists: {}, created: 0, updated: 0,
		};
		const formats = new Map(Dex.formats.all().filter(format => format.effectType === 'Format' && format.id.startsWith(id)).map(format => [format.id, {
			name: format.name.replace(/^\[[^\]]*\] /, ''), gameType: format.gameType,
			ruleset: format.ruleset, banlist: format.banlist,
			unbanlist: format.unbanlist, restricted: format.restricted,
		} as FormatData]));
		const loaded: LoadedDex = make(row, new Map(), new Map(), formats, noEffects(), new Map(), noRandbats());
		const tables = readGenTables(id);
		if (tables) {
			const next = id === 'gen9' ? null : viewDex(`gen${Number(id.slice(3)) + 1}`)!;
			const view = { ...tables, ...(next?.genTables ? { next: next.genTables.hash, nextid: next.row.dexid } : {}) };
			const hash = crypto.createHash('sha256').update(loaded.data.hash + JSON.stringify(view)).digest('hex').slice(0, 20);
			loaded.genTables = { hash, ...view };
		}
		genDexes.set(id, loaded);
	}
	return genDexes.get(id);
}

function readGenTables(id: ID) {
	try {
		return JSON.parse(FS(`${Config.dextablespath || '../../play.pokemonshowdown.com/data/tables'}/${id}.json`).readSync());
	} catch {
		return null;
	}
}

export function gens() {
	const hashes: { [dexid: string]: string } = {};
	for (let gen = 9; gen >= 1; gen--) {
		const loaded = viewDex(`gen${gen}`)!;
		if (loaded.genTables) hashes[loaded.row.dexid] = loaded.genTables.hash;
	}
	return hashes;
}

async function saveGens() {
	for (let gen = 9; gen >= 1; gen--) {
		const loaded = viewDex(`gen${gen}`)!;
		if (!loaded.genTables) continue;
		await saveSnapshots(loaded);
		for (const hash of new Set<string>(Object.values(loaded.genTables.parts))) {
			if (savedSnapshots.has(hash)) continue;
			const data = readGenTables(hash as ID);
			if (!data) continue;
			await writeSnapshot(hash, data);
			savedSnapshots.add(hash);
		}
	}
	await dataFile('gens').safeWrite(await compress(JSON.stringify(gens()), BROTLI));
}

function formatOwner(formatid: ID) {
	const dexid = formatDexes.get(formatid);
	if (dexid) return currentDexes().get(dexid);
	const format = Dex.formats.get(formatid);
	return format.exists && /^gen[1-9]/.test(format.id) ? viewDex(format.id.slice(0, 4)) : undefined;
}

export function getDex(name: string) {
	const loaded = findDex(name);
	if (!loaded) throw new Chat.ErrorMessage(`The dex "${name}" does not exist.`);
	return loaded;
}

const formatDetailsCache = new Map<string, AnyObject>();

function unbuildableForme(species: Species) {
	if (species.forme.includes('Totem')) return true;
	if (species.baseSpecies === 'Ogerpon' && species.forme.includes('Tera')) return true;
	return !!species.battleOnly && !species.requiredItem && !species.requiredItems;
}

export function formatDetails(formatid: string, draft?: AnyObject) {
	const id = toID(formatid);
	const loaded = formatOwner(id);
	const saved = loaded?.formats.get(id);
	if (!loaded || !saved) return null;
	const broken = loaded.stale.find(message => message.startsWith(`${saved.name} is invalid: `));
	if (broken && !draft) throw new Chat.ErrorMessage(broken);
	const data = draft ? validateFormat(loaded, { name: saved.name, ...draft }, saved) : saved;
	const key = `${loaded.data.hash}:${loaded.row.name}:${JSON.stringify(data)}`;
	if (formatDetailsCache.get(id)?.key === key) return formatDetailsCache.get(id)!.details;
	const validator = new TeamValidator(draft ? buildFormat(formatDex(loaded, data), formatData(loaded, data, id)) : Dex.formats.get(id));
	const { dex, ruleTable } = validator;
	const overrides = (data.ruleset || []).filter(spec => /^\s*!/.test(spec) &&
		dex.formats.get(spec.replace(/^[\s!]+/, '').split('=')[0]).hasValue);
	let defaults = null;
	try {
		defaults = overrides.length ? Dex.formats.getRuleTable(buildFormat(formatDex(loaded, data), formatData(loaded, {
			...data, ruleset: data.ruleset!.filter(spec => !overrides.includes(spec)),
		}, '' as ID))).valueRules : null;
	} catch {}
	const inDex = new Set(loaded.data.species);
	const based = baseOf(loaded.row);
	const legal: { [kind: string]: ID[] } = { pokemon: [], move: [], ability: [], item: [] };
	const banned: { [kind: string]: ID[] } = { pokemon: [], move: [], ability: [], item: [] };
	const outright: ID[] = [];
	const existence = ['past', 'future', 'lgpe', 'legends', 'unobtainable', 'cap', 'custom', 'nonexistent'];
	const tagBanned = (species: Species) => {
		for (const [type, match] of ruleTable.tagRules) {
			if (type === '*' || !ruleTable.matchesTagRule(match, species)) continue;
			if (type === '-') return !existence.includes(match as string);
			break;
		}
		return ruleTable.has('-tag:allpokemon');
	};
	const removed = (table: ListTable, id: ID) => !!loaded.data.lists?.[table]?.removed.includes(id);
	const set = {
		name: 'Set', species: 'Pikachu', moves: [], ability: '', item: '', evs: {}, ivs: {}, level: 100, nature: '',
	} as unknown as PokemonSet;
	for (const species of dex.species.all()) {
		if (!species.exists || species.isCosmeticForme || unbuildableForme(species)) continue;
		if (!genDexes.has(loaded.row.dexid) && !inDex.has(species.id) && based.data.Pokedex[species.id]) continue;
		set.name = set.species = species.name;
		if (!validator.checkSpecies(set, species, species, {})) {
			legal.pokemon.push(species.id);
			continue;
		}
		banned.pokemon.push(species.id);
		if (ruleTable.has(`-pokemon:${species.id}`) || ruleTable.has(`-basepokemon:${toID(species.baseSpecies)}`) ||
			!tagBanned(species)) {
			outright.push(species.id);
		}
	}
	for (const [kind, table, effects, validate] of [
		['move', 'Moves', dex.moves.all(), validator.checkMove],
		['ability', 'Abilities', dex.abilities.all(), validator.checkAbility],
		['item', 'Items', dex.items.all(), validator.checkItem],
	] as const) {
		for (const effect of effects) {
			if (!effect.exists || !effect.id || removed(table, effect.id) || legal[kind].includes(effect.id)) continue;
			if (!validate.call(validator, set, effect as any, {})) legal[kind].push(effect.id);
			else if ((!effect.isNonstandard || ruleTable.has(`-${kind}:${effect.id}`)) && !banned[kind].includes(effect.id)) {
				banned[kind].push(effect.id);
			}
		}
	}
	const bans = { tags: {} as { [tagid: string]: AnyObject }, other: [] as AnyObject[] };
	const titleCase = (text: string) => text.replace(/(?:^|[\s-])[a-z]/g, match => match.toUpperCase());
	for (const [rule, source] of ruleTable) {
		if (!/^[-+*]/.test(rule)) continue;
		const body = rule.slice(1);
		if (/^(?:base)?(?:pokemon|move|ability|item):/.test(body)) continue;
		const state = rule.startsWith('-') ? 'banned' : rule.startsWith('*') ? 'restricted' : 'unbanned';
		if (body.startsWith('tag:') || body === 'nonexistent') {
			bans.tags[body.startsWith('tag:') ? body.slice(4) : body] = { state, ...source ? { source } : {} };
		} else {
			const [kind, name] = body.includes(':') ? Utils.splitFirst(body, ':') : ['', body];
			const rule = kind ? null : dex.formats.get(name);
			const label = kind ? `${titleCase(kind)}: ${titleCase(name)}` : rule?.exists ? rule.name : titleCase(name);
			bans.other.push({ name: label, state, ...rule?.desc ? { desc: rule.desc } : {}, ...source ? { source } : {} });
		}
	}
	const details = {
		id, name: data.name, dex: loaded.row.name, dexid: loaded.row.dexid,
		mod: modName(loaded, modOf(loaded, data.mod) || (genDexes.has(loaded.row.dexid) ? validator.format.mod : '')),
		mods: formatMods(loaded).map(mod => ({ id: mod, name: modName(loaded, mod) })),
		gameType: data.gameType || 'singles', team: data.team || null, ruleset: data.ruleset || [],
		banlist: data.banlist || [], unbanlist: data.unbanlist || [], restricted: data.restricted || [],
		tiers: (data as AnyObject).tiers || {}, tierview: (data as AnyObject).tierview || '',
		...Object.fromEntries(FORMAT_FLAGS.map(flag => [flag, !!data[flag as keyof FormatData]])),
		tiercolumns: Object.keys(TIER_TAGS).filter(view => TIER_TAGS[view].some(tag => ['-', '+', '*'].some(type => ruleTable.has(`${type}tag:${tag}`)))),
		rules: [...ruleTable.keys()].filter(rule => !/^[-+*!]/.test(rule) && !rule.includes(':')),
		sources: Object.fromEntries([...ruleTable].filter(([rule, source]) => source && !/^[-+*!]/.test(rule) && !rule.includes(':'))),
		values: Object.fromEntries(ruleTable.valueRules),
		...defaults ? { defaults: Object.fromEntries(defaults) } : {},
		bans, legal, banned, outright, locked: id === formatID(loaded.row, LOCKED_FORMAT),
	};
	if (!draft) formatDetailsCache.set(id, { key, details });
	return details;
}

const formatRulesCache = new Map<string, AnyObject>();

const VALUE_OPTIONS: { [ruleid: string]: (dex: ModdedDex) => string[] } = {
	forcemonotype: dex => [...dex.types.names()],
	forceteratype: dex => [...dex.types.names()],
	forcemonocolor: dex => Utils.sortBy([...new Set(dex.species.all().map(species => species.color).filter(Boolean))]),
};

export function formatRules(name: string) {
	const formatid = toID(name);
	const loaded = formatOwner(formatid);
	if (!loaded?.formats.has(formatid)) return null;
	const key = `${loaded.data.hash}:${formatid}`;
	if (formatRulesCache.get(formatid)?.key === key) return formatRulesCache.get(formatid)!.rules;
	const dex = Dex.forFormat(Dex.formats.get(formatid));
	const rulesets = [];
	for (const ruleid in dex.data.Rulesets) {
		if (['dexpokemon', 'dexsnapshot'].includes(ruleid)) continue;
		const rule = dex.formats.get(ruleid);
		if (!rule.exists || rule.effectType === 'Format') continue;
		const children = (rule.ruleset || []).filter(spec => !/^[-+*!^]/.test(spec))
			.map(spec => toID(spec.split('=')[0])).filter(id => id !== rule.id);
		const options = VALUE_OPTIONS[rule.id]?.(dex);
		rulesets.push({
			id: rule.id, name: rule.name, ...rule.desc ? { desc: rule.desc } : {}, ...children.length ? { children } : {},
			...rule.hasValue ? { value: rule.hasValue } : {}, ...options ? { options } : {},
		});
	}
	const tags = [];
	const tagText = Dex.loadTextData().Tags;
	for (const tagid in Tags) {
		if (!Dex.formats.validTag(tagid as ID)) continue;
		const tag = Tags[tagid as Lowercase<string>];
		const filter = String(tag.speciesFilter || '');
		const tier = filter.includes('natDexTier') ? `National Dex ${tag.name.replace(/^ND /, '')}` :
			/(?:doublesTier|\.tier)\b/.test(filter) ? tag.name : '';
		const desc = tagText[tagid]?.desc || (tier ? `Pok&eacute;mon in the ${tier} tier.` : '');
		tags.push({
			id: tagid, name: tag.name, kind: tag.speciesFilter ? 'pokemon' : tag.moveFilter ? 'move' : 'other', ...desc ? { desc } : {},
		});
	}
	const rules = { rulesets: Utils.sortBy(rulesets, rule => rule.name), tags: Utils.sortBy(tags, tag => [tag.kind, tag.name]) };
	formatRulesCache.set(formatid, { key, rules });
	return rules;
}

export function hosted(formatid: string) {
	const loaded = currentDexes().get(formatDexes.get(toID(formatid.split('@@@')[0]))!);
	return !!loaded && hostedLayers(loaded).length > 0;
}

const hostFiles = new WeakMap<LoadedDex, { layers: LoadedDex[], files: { text: string, mod: string, path: string } }>();

export function hostedFiles(loaded: LoadedDex) {
	const layers = hostedLayers(loaded);
	const cached = hostFiles.get(loaded);
	if (cached?.layers.length !== layers.length || layers.some((layer, i) => layer !== cached.layers[i])) {
		const text = JSON.stringify(layers.map(layer => modScripts(Files.folderOf(layer.row))));
		const mod = `mod${crypto.createHash('sha256').update(loaded.row.mod + text).digest('hex').slice(0, 20)}`;
		hostFiles.set(loaded, { layers, files: { text, mod, path: dataFile(mod).path } });
	}
	const { files } = hostFiles.get(loaded)!;
	saveData(files.mod, () => JSON.parse(files.text));
	return files;
}

export function hostedMod(loaded: LoadedDex) {
	try {
		return hostedLayers(loaded).length ? hostedFiles(loaded).mod : '';
	} catch {
		return '';
	}
}

export function hostedSetup(formatid: string) {
	const loaded = currentDexes().get(formatDexes.get(toID(formatid.split('@@@')[0]))!);
	if (!loaded) throw new Error(`Its dex was deleted.`);
	const sets = (battleData(formatid)?.format as AnyObject)?.sets;
	return { hash: loaded.data.hash, engine: loaded.row.mod, ...(sets ? { sets } : {}), ...hostedFiles(loaded) };
}

export function hostedStream(room: GameRoom, formatid: string, host?: User) {
	if (!host || !hosted(formatid)) return null;
	return new HostedStream(room, host.id, () => hostedSetup(formatid));
}

export function battleData(formatid: string) {
	const loaded = currentDexes().get(formatDexes.get(toID(formatid.split('@@@')[0]))!);
	const [id, customRules] = formatid.split('@@@');
	const data = loaded?.formats.get(toID(id));
	if (!loaded || !data) return undefined;
	for (const layer of ancestorsOf(loaded)) saveData(layer.data.hash, () => fileData(layer));
	const mod = modOf(loaded, data.mod);
	const sets = data.team === 'random' ? randbatsFile(loaded, data.gameType === 'doubles' ? 'doubles' : 'singles') : '';
	const layers = hostedLayers(loaded);
	const coded = sets && ancestorsOf(loaded).find(layer => (
		(Files.isMod(layer.row) || layers.includes(layer)) && FS(`${Files.folderOf(layer.row)}/random-teams.ts`).existsSync()
	));
	const generator = coded &&
		(coded.row.server ? coded.row.mod : `${hostedFiles(loaded).mod}${layers.indexOf(coded) || ''}`);
	return {
		hash: loaded.data.hash,
		format: {
			...formatData(loaded, data, toID(id)), ...(sets ? { sets } : {}), ...(generator ? { generator } : {}),
			...(customRules ? { customRules: customRules.split(',') } : {}),
		},
		...(mod ? { engine: mod } : {}),
	};
}

export function resolvedRandbats(loaded: LoadedDex, gameType: RandbatsGameType): Map<ID, PokemonSet[]> {
	const sets = new Map<ID, PokemonSet[]>();
	for (const parent of parentsOf(loaded).reverse()) {
		for (const [speciesid, list] of resolvedRandbats(parent, gameType)) sets.set(speciesid, list);
	}
	for (const [speciesid, list] of loaded.randbats[gameType]) sets.set(speciesid, list);
	return sets;
}

function randbatsFile(loaded: LoadedDex, gameType: RandbatsGameType) {
	const sets = [...resolvedRandbats(loaded, gameType).values()].flat();
	const hash = crypto.createHash('sha256').update(JSON.stringify(sets)).digest('hex').slice(0, 20);
	saveData(hash, () => ({ hash, sets }));
	return hash;
}

export function hiddenFormat(formatid: string) {
	return currentDexes().get(formatDexes.get(toID(formatid.split('@@@')[0]))!)?.row.visibility === 'private';
}

const BROTLI = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } };

const dataFile = (hash: string) => FS(`${Config.dexdatapath || 'dexes/built/data'}/${hash}.json.br`);

function saveData(hash: string, data: () => AnyObject) {
	const path = dataFile(hash);
	if (path.existsSync()) return;
	path.parentDir().mkdirpSync();
	path.safeWriteSync(zlib.brotliCompressSync(JSON.stringify(data()), BROTLI));
}

export function gameOf(mod: string) {
	let game = Dex.mod(mod);
	while (!game.isBase && !/^gen\d+$/.test(game.currentMod)) game = Dex.mod(game.parentMod);
	return game;
}

function engineData(mod: string) {
	const engine = Dex.mod(mod).includeData();
	const official = gameOf(mod);
	const tables: { [table: string]: AnyObject } = {};
	for (const table of ['Moves', 'Abilities', 'Items', 'TypeChart'] as const) {
		for (const [id, entry] of Object.entries(engine.data[table])) {
			const effect = JSON.stringify(entry);
			if (effect !== JSON.stringify(official.data[table][id])) (tables[table] ||= {})[id] = JSON.parse(effect);
		}
	}
	return tables;
}

const engineCodes = new Map<string, { [mod: string]: { [file: string]: string } }>();

function engineCode(mod: string) {
	const code: { [mod: string]: { [file: string]: string } } = {};
	const visit = (id: string) => {
		if (code[id] || Dex.dexes[id].isBase || /^gen[1-9]$/.test(id)) return;
		code[id] = {};
		for (const file of FS(Dex.dexes[id].dataDir).readdirSync()) {
			if (!file.endsWith('.js')) continue;
			const text = code[id][file.slice(0, -3)] = FS(`${Dex.dexes[id].dataDir}/${file}`).readSync();
			for (const [, name] of text.matchAll(/"(?:\.\.\/)?([a-z0-9]+)["/]/g)) {
				if (Dex.dexes[name]) visit(name);
			}
		}
	};
	if (!engineCodes.has(mod)) {
		visit(Dex.mod(mod).currentMod);
		engineCodes.set(mod, code);
	}
	return engineCodes.get(mod)!;
}

const engineDigests = new WeakMap<ModdedDex, string>();

function engineDigest(mod: string) {
	const dex = Dex.mod(mod).includeData();
	if (!engineDigests.has(dex)) {
		const text = dex.loadTextData();
		engineDigests.set(dex, crypto.createHash('sha256').update(JSON.stringify([
			CLIENT_DATA_VERSION, engineData(mod), ...EFFECT_TABLES.map(table => dex.data[table]),
			text.Moves, text.Abilities, text.Items, engineCode(mod),
		])).digest('hex'));
	}
	return engineDigests.get(dex)!;
}

function inheritedView(loaded: LoadedDex) {
	const view: AnyObject = {};
	for (const parent of parentsOf(loaded).reverse()) {
		const own: AnyObject = clientData(parent);
		const parentView = inheritedView(parent);
		for (const table of [...EFFECT_TABLES, 'TypeChart']) Object.assign(parentView[table] ||= {}, own[table]);
		for (const table in parentView) {
			for (const id in parentView[table]) (view[table] ||= {})[id] = { ...view[table]?.[id], ...parentView[table][id] };
		}
	}
	return view;
}

export function clientData(loaded: LoadedDex) {
	const { hash, dexid, name, mod, parents, species, Pokedex, Learnsets, FormatsData, evolutions, sprites: kept = {}, images } = loaded.data;
	const used = (table: Table) => Object.entries(kept[table] || {}).flatMap(([id, keys]) => (
		Object.entries(keys).filter(([, uploadid]) => images?.[uploadid]).map(([key, uploadid]) => [id, key, uploadid])
	));
	const speciesSprites: { [speciesid: string]: { [kind: string]: string } } = {};
	for (const [id, key, uploadid] of used('Pokedex')) {
		const [speciesid, kind] = key.includes(':') ? key.split(':') : [id, key];
		(speciesSprites[speciesid] ||= {})[kind] = uploadid;
	}
	const { TypeChart: engineTypes, ...effects } = engineData(mod);
	const types: AnyObject = { ...engineTypes };
	const base = baseOf(loaded.row);
	const engine = Dex.mod(mod).includeData().data;
	const engines = ancestorsOf(loaded).filter(other => other.row.mod !== mod)
		.map(other => Dex.mod(other.row.mod).includeData().data);
	const inherited = inheritedView(loaded);
	for (const table of [...EFFECT_TABLES, 'TypeChart'] as const) {
		for (const [id, entry] of Object.entries(inherited[table] || {}) as [string, AnyObject][]) {
			const data = base.data[table][id];
			if ((table === 'TypeChart' ? types : effects[table])?.[id] || !data) continue;
			if (!engines.some(other => JSON.stringify(other[table][id]) !== JSON.stringify(engine[table][id]))) continue;
			const text = table === 'TypeChart' ? {} : describeText(base, table, { data: {} }, id as ID);
			const effect = { ...JSON.parse(JSON.stringify(data)), ...text };
			if (Object.keys(entry).some(key => JSON.stringify(entry[key]) !== JSON.stringify(effect[key]))) {
				(table === 'TypeChart' ? types : effects[table] ||= {})[id] = effect;
			}
		}
	}
	const TypeChart = Object.keys(types).length || loaded.data.TypeChart ?
		{ ...types, ...loaded.data.TypeChart } : undefined;
	for (const table of EFFECT_TABLES) {
		for (const [id, edit] of Object.entries(loaded.data.effects?.[table] || {})) {
			const effect = JSON.parse(JSON.stringify(loaded.dex.data[table][id]));
			(effects[table] ||= {})[id] = { ...effect, ...describeText(base, table, edit, id as ID) };
		}
	}
	const itemSprites = Object.fromEntries(EFFECT_TABLES.flatMap(used).filter(([, key]) => key === 'item').map(([id, , uploadid]) => [id, uploadid]));
	const typeSprites = Object.fromEntries(used('TypeChart').filter(([, key]) => key === 'type').map(([id, , uploadid]) => [id, uploadid]));
	const { origins, missingSprites: missing } = loaded.data;
	const view = {
		...loaded.genTables, hash: loaded.genTables?.hash || hash,
		dexid, name, mod, ...(parents ? { parents } : {}), species,
		Pokedex, Learnsets, FormatsData, ...(evolutions ? { evolutions } : {}),
		sprites: speciesSprites, ...effects, ...(TypeChart ? { TypeChart } : {}),
		...(Object.keys(itemSprites).length ? { itemSprites } : {}),
		...(Object.keys(typeSprites).length ? { typeSprites } : {}),
		...(missing ? { missingSprites: missing } : {}),
		...(images ? { images } : {}),
		...(origins ? { origins } : {}),
	};
	if (!parentsOf(loaded).some(parent => parent.dex.gen !== loaded.dex.gen)) return view;
	const carried: AnyObject = { ...view };
	delete carried.parents;
	for (const table of ['Pokedex', 'Learnsets', 'FormatsData'] as const) {
		carried[table] = Object.fromEntries(
			Object.entries(loaded.dex.data[table]).filter(([id, entry]) => entry !== engine[table][id])
		);
	}
	for (const parent of ancestorsOf(loaded).slice(1).map(clientData) as AnyObject[]) {
		for (const key of ['evolutions', 'sprites', 'itemSprites', 'typeSprites', 'images', 'origins']) {
			if (parent[key]) carried[key] = { ...parent[key], ...carried[key] };
		}
		for (const id in parent.Pokedex) {
			if (!engine.Pokedex[id] && !carried.origins?.[id]) carried.origins = { ...carried.origins, [id]: parent.name };
		}
	}
	return carried;
}

export function fileData(loaded: LoadedDex): AnyObject {
	const view: AnyObject = clientData(loaded);
	const { hash, sprites: kept, digest, ...layer } = loaded.data;
	const sim = Object.fromEntries([
		...['evolutions', 'TypeChart'].filter(key => view[key] && !(key in layer)).map(key => [key, {}]),
		...Object.entries(layer).filter(([key, value]) => value !== view[key]),
	]);
	const [, ...ancestors] = ancestorsOf(loaded);
	const known = new Set(ancestors.flatMap(parent => Object.keys(engineCode(parent.row.mod))));
	const crossed = ancestors.some(parent => parent.dex.gen !== loaded.dex.gen);
	const own = new Set(ancestorsOf(loaded).filter(layer => layer.row.server).map(layer => layer.row.mod));
	const inherited = new Set<string>();
	for (let dex = Dex.mod(loaded.row.mod); !dex.isBase; dex = Dex.mod(dex.parentMod)) inherited.add(dex.currentMod);
	const code = Object.fromEntries(Object.entries(engineCode(loaded.row.mod)).filter(([mod]) => crossed || !known.has(mod)).map(([mod, files]) => [
		mod, Object.fromEntries(Object.entries(files).filter(([file]) => (
			!['learnsets', 'pokedex', 'formats-data'].includes(file) || (
				own.has(loaded.row.mod) ? crossed && own.has(mod) && file !== 'learnsets' : inherited.has(mod)
			)
		))),
	]));
	return { ...view, sim, ...(Object.keys(code).length ? { code } : {}) };
}

export function saveSnapshot(formatid: string) {
	return saveSnapshots(currentDexes().get(formatDexes.get(toID(formatid.split('@@@')[0]))!));
}

async function saveSnapshots(used?: LoadedDex) {
	for (const loaded of used ? ancestorsOf(used) : []) {
		if (savedSnapshots.has(loaded.genTables?.hash || loaded.data.hash)) continue;
		const data = fileData(loaded);
		await writeSnapshot(data.hash, data);
		savedSnapshots.add(data.hash);
	}
}

const writingSnapshots = new Set<string>();
const compress = promisify<string, zlib.BrotliOptions, Buffer>(zlib.brotliCompress);

async function writeSnapshot(hash: string, data: AnyObject) {
	const path = dataFile(hash);
	if (path.existsSync() || writingSnapshots.has(path.path)) return;
	writingSnapshots.add(path.path);
	try {
		await path.parentDir().mkdirp();
		await path.safeWrite(await compress(JSON.stringify(data), BROTLI));
	} finally {
		writingSnapshots.delete(path.path);
	}
}

export async function prune(age = PRUNE_AGE) {
	const before = Date.now() - age;
	const folder = Config.dexdatapath || 'dexes/built/data';
	const battles = [...Rooms.rooms.values()].map(room => (
		room.battle && room.log.log.find(line => line.startsWith('|dex|'))?.slice(5)
	));
	const replayed = replays ? await replays.query<{ hash: string }>()`
		SELECT DISTINCT substring(log from '[|]dex[|]([0-9a-f]{20})') AS hash FROM replays WHERE log LIKE '%|dex|%'` : [];
	const kept = new Set<string>([
		...[...currentDexes().values()].map(loaded => loaded.data.hash),
		...[...currentDexes().values()].map(loaded => hostedMod(loaded)),
		...[...genDexes.values()].flatMap(loaded => (loaded.genTables ? [loaded.genTables.hash, ...Object.values(loaded.genTables.parts) as string[]] : [])),
		'gens', ...battles, ...replayed.map(replay => replay.hash),
	].filter(hash => typeof hash === 'string'));
	const old: [string, string][] = [];
	for (const file of await FS(folder).readdirIfExists()) {
		const hash = file.slice(0, file.indexOf('.'));
		const stat = await fs.promises.stat(`${folder}/${file}`).catch(() => null);
		if (!stat || stat.mtimeMs > before) kept.add(hash);
		else old.push([hash, `${folder}/${file}`]);
	}
	const shas = new Set([...currentDexes().values()].flatMap(loaded => [...loaded.uploads.values()].map(image => image.sha)));
	for (const hash of kept) {
		const path = dataFile(hash);
		const data = path.existsSync() ? JSON.parse(zlib.brotliDecompressSync(path.readBufferSync()).toString()) : {};
		for (const part of [...data.parents || [], ...data.sim?.parents || [], ...Object.values(data.parts || {}), data.next]) {
			if (typeof part === 'string') kept.add(part);
		}
		for (const image of Object.values<AnyObject>(data.images || {})) shas.add(image.file.slice(0, image.file.indexOf('.')));
	}
	const deleted = old.filter(([hash]) => !kept.has(hash));
	for (const [hash, path] of deleted) {
		savedSnapshots.delete(hash);
		await FS(path).unlinkIfExists();
	}
	await sprites.prune(before, shas);
	return deleted.map(([, path]) => path);
}

export async function accountOf(user: User) {
	if (!user.registered) throw new Chat.ErrorMessage(`You must be registered to make or edit dexes.`);
	let account = accounts.get(user.id);
	if (!account) {
		const [result] = await LoginServer.request('discord/names', { userid: user.id });
		if (!result?.discordid) throw new Chat.ErrorMessage(`Your account is not linked to Discord.`);
		account = `${result.discordid}`;
		accounts.set(user.id, account);
	}
	return account;
}

export function setAccount(userid: ID, account: string) {
	accounts.set(userid, account);
}

export function listed(loaded: LoadedDex, account: string | null) {
	return loaded.row.visibility === 'public' ||
		(!!account && (loaded.row.ownerid === account || loaded.editors.has(account)));
}

export function shown(loaded: LoadedDex, account: string | null) {
	return loaded.row.level === 'official' || (!!account && (loaded.row.ownerid === account || loaded.editors.has(account)));
}

export function search(text: string, account: string | null) {
	const query = toID(text);
	if (!query) return [];
	const match = (loaded: LoadedDex) => toID(loaded.row.name).includes(query) ? 1 :
		[loaded.row.ownername, ...loaded.editors.values()].some(name => toID(name).includes(query)) ? 2 :
		[...loaded.formats.values()].some(data => toID(data.name).includes(query)) ? 3 : 0;
	const found = [...currentDexes().values()].filter(loaded => listed(loaded, account) && match(loaded));
	return Utils.sortBy(found, loaded => [loaded.row.level !== 'official', match(loaded)]).slice(0, MAX_SEARCH_RESULTS);
}

export function iconOf(layers: LoadedDex[], speciesid: ID) {
	for (const layer of layers) {
		const entry = layer.entries.get(speciesid);
		const upload = entry && layer.uploads.get(spritesOf('Pokedex', entry).icon);
		if (upload) return `${upload.sha}.${upload.format}`;
	}
	return undefined;
}

let battleCounts: { time: number, rows: { formatid: ID, battles: number }[] } | null = null;

export async function popularFormats() {
	if (!battleCounts || Date.now() - battleCounts.time > POPULAR_CACHE_TIME) {
		const counts = new Map<ID, number>();
		for (let days = 0; days < POPULAR_DAYS; days++) {
			const day = Chat.toTimestamp(new Date(Date.now() - days * 24 * 60 * 60 * 1000)).split(' ')[0];
			const month = day.split('-', 2).join('-');
			for (const formatid of await Monitor.logPath(month).readdirIfExists() as ID[]) {
				const battles = (await Monitor.logPath(`${month}/${formatid}/${day}`).readdirIfExists()).length;
				if (battles) counts.set(formatid, (counts.get(formatid) || 0) + battles);
			}
		}
		battleCounts = {
			time: Date.now(),
			rows: Utils.sortBy([...counts], ([formatid, battles]) => [-battles, formatid])
				.slice(0, MAX_POPULAR_FORMATS).map(([formatid, battles]) => ({ formatid, battles })),
		};
	}
	const found = [];
	for (const { formatid, battles } of battleCounts.rows) {
		const loaded = currentDexes().get(formatDexes.get(formatid)!);
		const data = loaded?.formats.get(formatid);
		const format = Dex.formats.get(formatid);
		if (loaded ? !data || loaded.row.visibility === 'private' : !format.exists || format.effectType !== 'Format') continue;
		found.push({
			id: formatid, name: format.name, battles,
			...(loaded ? { dexid: loaded.row.dexid, dex: loaded.row.name } : {}),
			...(loaded && laddered(loaded, data!) ? { ladder: true } : {}),
		});
	}
	return found;
}

export function searchFormats(text: string, account: string | null) {
	const query = toID(text);
	if (!query) return [];
	const found = [];
	for (const loaded of currentDexes().values()) {
		if (!listed(loaded, account)) continue;
		for (const [formatid, data] of loaded.formats) {
			if (!formatid.includes(query) || !Dex.formats.get(formatid).exists) continue;
			found.push({
				id: formatid, name: Dex.formats.get(formatid).name, dexid: loaded.row.dexid, dex: loaded.row.name,
				...(laddered(loaded, data) ? { ladder: true } : {}),
			});
			if (found.length >= MAX_SEARCH_RESULTS) return found;
		}
	}
	return found;
}

export const setVisibility = mutation(async (loaded: LoadedDex, visibility: string) => {
	if (!VISIBILITIES.includes(visibility)) {
		throw new Chat.ErrorMessage(`"${visibility}" is not a valid visibility. Valid visibilities: ${VISIBILITIES.join(', ')}.`);
	}
	const { row } = stage(loaded.row.dexid);
	row.visibility = visibility as Visibility;
	if (visibility === 'private') row.password ||= Replays.generatePassword();
	return save(loaded);
});

export async function editable(user: User, name: string, ownerOnly = false) {
	const loaded = getDex(name);
	const account = await accountOf(user);
	if (loaded.row.ownerid !== account && (ownerOnly || !loaded.editors.has(account)) && !user.can('bypassall')) {
		throw new Chat.ErrorMessage(ownerOnly ? `Only the owner of ${loaded.row.name} can do that.` :
			`You do not have permission to edit ${loaded.row.name}.`);
	}
	return loaded;
}

function checkName(input: string, loaded?: LoadedDex) {
	const name = validateName(input, 'dex');
	if (toID(name).length > 20) throw new Chat.ErrorMessage(`Dex names must be at most 20 letters and numbers long.`);
	const other = [...currentDexes().values()].find(each => each.row.level === 'official' && toID(each.row.name) === toID(name));
	if (other && other !== loaded) throw new Chat.ErrorMessage(`An official dex named ${other.row.name} already exists.`);
	if (Dex.dexes[toID(name)]) throw new Chat.ErrorMessage(`"${name}" is already the name of a mod.`);
	if (/^gen\d/.test(toID(name))) throw new Chat.ErrorMessage(`Dex names can't start with a generation.`);
	return name;
}

function checkFormats(loaded: LoadedDex, row: DexRow, names: string[]) {
	for (const name of names) {
		const formatid = formatID(row, name);
		const owner = formatDexes.get(formatid);
		if (owner ? owner !== loaded.row.dexid : Dex.formats.get(formatid).exists) {
			throw new Chat.ErrorMessage(`A format named ${Dex.formats.get(formatid).name} already exists.`);
		}
	}
}

function resolveBase(on: string, mod?: string, height = 0) {
	const parts = on.split('+').map(part => part.trim());
	const parents = parts.length > 1 || findDex(on) ? parts.map(getDex) : [];
	const modid = toID(mod) || (parents.length ? parents[0].row.mod : toID(on));
	const base = Dex.dexes[modid];
	if (!base || isBuiltDex(modid)) {
		throw new Chat.ErrorMessage(mod ? `"${mod}" is not a valid mod.` :
			`"${on}" is not a dex or generation.`);
	}
	const otherGen = parents.find(parent => parent.dex.gen !== base.includeData().gen);
	if (otherGen) throw new Chat.ErrorMessage(`${otherGen.row.name} is a different generation from ${modid}.`);
	if (new Set(parents).size < parents.length) throw new Chat.ErrorMessage(`That has the same dex twice.`);
	if (parents.length > MAX_PARENTS) throw new Chat.ErrorMessage(`A dex can be based on at most ${MAX_PARENTS} dexes.`);
	if (parents.some(parent => depthOf(parent) + 1 + height >= MAX_DEPTH)) {
		throw new Chat.ErrorMessage(`Copies of copies can only go ${MAX_DEPTH} deep.`);
	}
	const species = parents.length ? [] : gameSpecies(base);
	return { parents, modid, base, species };
}

function isGen(id: string) {
	return /^gen[1-9]$/.test(id);
}

function gameSpecies(base: ModdedDex) {
	return base.includeData().species.all().filter(entry => entry.exists && entry.gen <= base.gen).map(entry => entry.id);
}

export function availableSpecies(loaded: LoadedDex) {
	const parents = parentsOf(loaded);
	return parents.length ? [...new Set(parents.flatMap(parent => parent.data.species))] : gameSpecies(Dex.mod(loaded.row.mod));
}

export const createDex = mutation(async (user: User, name: string, on: string, mod?: string) => {
	name = checkName(name);
	const { parents, modid, species } = resolveBase(on, mod);
	const account = await accountOf(user);
	const dexid = `d${Files.nextNumber()}` as ID;
	const now = Date.now();
	mutations.getStore()!.stored.set(dexid, {
		row: {
			dexid, ownerid: account, ownername: user.name, name, mod: modid, species, removed: [],
			parents: parents.map(parent => parent.row.dexid), level: 'normal', server: false,
			visibility: 'public', description: '', effectlists: {}, created: now, updated: now,
		},
		editors: new Map(), entries: new Map(), formats: new Map(), effects: noEffects(), uploads: new Map(), randbats: noRandbats(),
	});
	note(dexid, `create ${name}`);
	let loaded = (await refresh(dexid))!;
	if (parents.length === 1) {
		for (const data of parents[0].formats.values()) {
			try {
				({ loaded } = await putFormat(loaded, data));
			} catch {}
		}
	}
	return loaded;
});

export const setName = mutation(async (loaded: LoadedDex, name: string) => {
	if (loaded.row.server) throw new Chat.ErrorMessage(`A dex that runs on the server can't be renamed.`);
	name = checkName(name, loaded);
	checkFormats(loaded, { ...loaded.row, name }, [...loaded.formats.values()].map(data => data.name));
	stage(loaded.row.dexid).row.name = name;
	note(loaded.row.dexid, `rename to ${name}`);
	return save(loaded);
});

export const setBase = mutation(async (loaded: LoadedDex, on: string, mod?: string) => {
	const { parents, modid, base, species } = resolveBase(on, mod, heightOf(loaded));
	if (parents.some(parent => ancestorsOf(parent).includes(loaded))) {
		throw new Chat.ErrorMessage(`A dex can't be based on itself, or on a dex that is based on it.`);
	}
	const children = childrenOf(loaded);
	if (children.length && base.includeData().gen !== loaded.dex.gen) {
		throw new Chat.ErrorMessage(`${Chat.count(children, 'dexes are', 'dex is')} based on ${loaded.row.name}, so it has to stay Gen ${loaded.dex.gen}.`);
	}
	const row = { ...loaded.row, mod: modid, parents: parents.map(parent => parent.row.dexid), species, removed: [] };
	if (reaches(row.parents, row.dexid)) {
		throw new Chat.ErrorMessage(`That would loop: that dex follows ${loaded.row.name}, or a dex based on it.`);
	}
	const stale: string[] = [];
	check(compile(row, loaded.entries, loaded.effects, stale));
	Object.assign(stage(loaded.row.dexid).row, { mod: modid, parents: row.parents, species, removed: [] });
	note(loaded.row.dexid, `base on ${baseName(row)}`);
	return { loaded: await save(loaded), stale };
});

export const pushDex = mutation(async (
	loaded: LoadedDex, account: string, receive: (check: (folder: string) => Promise<void>) => Promise<void>
) => {
	const active = mutations.getStore()!;
	const { dexid } = loaded.row;
	const written: string[] = [];
	await receive(folder => mutations.run(active, async () => {
		const { description, species, removed, effectlists } = JSON.parse(FS(`${folder}/dex.json`).readSync());
		const row = { ...loaded.row, description, species, removed, effectlists };
		const unlimited = row.level !== 'normal';
		if (typeof description !== 'string' || (!unlimited && description.length > MAX_DESCRIPTION) || !isObject(effectlists) ||
			![species, removed].every(list => Array.isArray(list) && list.every(id => typeof id === 'string'))) {
			throw new Chat.ErrorMessage(`dex.json has an invalid description, species, removed or effectlists.`);
		}
		const files = await Files.loadDex(row, folder, source => {
			const other = currentDexes().get(source);
			if (!other || !listed(other, account)) throw new Chat.ErrorMessage(`The dex ${source} does not exist.`);
			return Promise.resolve();
		}, false).catch(e => {
			throw e instanceof Chat.ErrorMessage ? e : new Chat.ErrorMessage(e.message);
		});
		for (const [formatid, data] of files.formats) {
			const old = loaded.formats.get(formatid);
			if (JSON.stringify(old) !== JSON.stringify(data)) files.formats.set(formatid, validateFormat(loaded, data, old));
		}
		for (const type of RANDBATS_GAME_TYPES) {
			for (const [id, sets] of files.randbats[type]) {
				if (JSON.stringify(sets) === JSON.stringify(loaded.randbats[type].get(id))) continue;
				if (!Array.isArray(sets) || sets.length > MAX_RANDBATS_SETS) {
					throw new Chat.ErrorMessage(`A Pokemon can have at most ${MAX_RANDBATS_SETS} random sets.`);
				}
				files.randbats[type].set(id, Files.canonical(sets.map(set => randbatsSet(loaded, id, set))));
			}
		}
		if (!unlimited && randbatsSize(files.randbats) > randbatsSize(loaded.randbats)) {
			checkStorage(row, dataUsed(row.ownerid) - randbatsSize(loaded.randbats) + randbatsSize(files.randbats));
		}
		let added = 0;
		for (const upload of files.uploads.values()) {
			if (loaded.uploads.get(upload.uploadid)?.sha === upload.sha) continue;
			sprites.checkKind(upload.kind, unlimited);
			sprites.decode(upload.kind, FS(`${folder}/sprites/${upload.path}`).readBufferSync().toString('base64'), unlimited);
			sprites.toSettings(upload.display, unlimited);
			added += upload.bytes;
		}
		if (added && !unlimited && spritesUsed(row.ownerid, added) > MAX_SPRITE_STORAGE) {
			throw new Chat.ErrorMessage(`That push would use more than ${row.ownername}'s ${megabytes(MAX_SPRITE_STORAGE)} sprite storage.`);
		}
		const layer = compile(row, files.entries, files.effects);
		check(layer);
		const base = baseOf(row);
		const built = buildDex(layer, Dex);
		const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
		const changes = (after: AnyObject = {}, before: AnyObject = {}, value = (key: string) => after[key] ?? null) => (
			Object.fromEntries([...new Set([...Object.keys(after), ...Object.keys(before)])]
				.filter(key => !['name', 'num'].includes(key) && !same(after[key], before[key])).map(key => [key, value(key)]))
		);
		try {
			for (const [id, entry] of files.entries) {
				const old = loaded.entries.get(id);
				if (same(entry, old)) continue;
				const original = entry.trackdex ? originalOf(entry) || undefined : undefined;
				const resolved = (each: SpeciesEntry): AnyObject => ({ ...each.data, ...resolveSpecies(base, each, original), gen: 0 });
				const input = {
					name: resolved(entry).name, ...changes(resolved(entry), resolved(old || { ...entry, data: {} })),
					learnset: changes(entry.learnset, old?.learnset),
				};
				named(input, () => validateEntry(input, base, files.entries, built, original));
			}
			const lookup = lookupTables(base, layer.Pokedex, effectiveEffects(files.effects));
			for (const table of EFFECT_TABLES) {
				for (const [id, entry] of files.effects[table]) {
					const old = loaded.effects[table].get(id);
					if (same(entry, old)) continue;
					const original = entry.trackdex ? originalEffect(table, entry) as EffectEntry || undefined : undefined;
					const effective = (effectiveOf(table, entry) || entry) as EffectEntry;
					const before = old && (effectiveOf(table, old) || old) as EffectEntry;
					const input: AnyObject = {
						name: effective.data.name ?? built.data[table][id]?.name, ...changes(effective.data, before?.data),
					};
					if (!original && entry.inheritsfrom !== (old ? old.inheritsfrom : null) && !entry.inheritsfrom?.includes(':')) {
						input.inheritsFrom = entry.inheritsfrom;
					}
					input.events = changes(entry.events, old?.events);
					input.slots = {};
					const after = resolveEdits(base, effective, lookup, []).slots!;
					const slots = before ? resolveEdits(base, before, lookup, []).slots! : {};
					for (const path of new Set([...Object.keys(after), ...Object.keys(slots)])) {
						const edits = changes(after[path], slots[path], key => after[path]?.[key]?.[1] ?? null);
						for (const index in edits) input.slots[`${path}:${index}`] = edits[index];
					}
					named(input, () => validateEffect(input, table, base, loaded.effects[table], lookup, unlimited, original));
				}
			}
			for (const [id, entry] of files.effects.TypeChart) {
				const old = loaded.effects.TypeChart.get(id);
				if (same(entry, old)) continue;
				const after = (effectiveOf('TypeChart', entry) || entry).data;
				const before = old && (effectiveOf('TypeChart', old) || old).data;
				const input: AnyObject = {
					name: after.name, damageTaken: changes(after.damageTaken, before?.damageTaken),
					attacks: changes(after.attacks, before?.attacks),
				};
				if (after.removed !== before?.removed) input.removed = after.removed ?? null;
				named(input, () => validateType(input, base, files.effects.TypeChart, built));
			}
		} finally {
			releaseDex(built);
		}
		for (const upload of files.uploads.values()) {
			const path = Files.storeSprite(upload, FS(`${folder}/sprites/${upload.path}`).readBufferSync());
			if (path) written.push(path);
		}
		active.stored.set(dexid, { row, editors: loaded.editors, ...files });
		note(dexid, 'push');
		try {
			await save(loaded);
		} catch (e) {
			active.stored.delete(dexid);
			throw e;
		}
	})).catch(async e => {
		for (const path of written) await FS(path).unlinkIfExists();
		throw e;
	});
	active.stored.delete(dexid);
	return currentDexes().get(dexid)!;
});

export const setDescription = mutation(async (loaded: LoadedDex, description: string) => {
	if (loaded.row.level === 'normal' && description.length > MAX_DESCRIPTION) {
		throw new Chat.ErrorMessage(`The description is too long. It cannot exceed ${MAX_DESCRIPTION} characters.`);
	}
	stage(loaded.row.dexid).row.description = description.trim();
	note(loaded.row.dexid, `edit description`);
	return save(loaded);
});

export const setEditor = mutation(async (loaded: LoadedDex, name: string, add: boolean) => {
	const [result] = await LoginServer.request('discord/names', { userid: toID(name) });
	if (!result?.discordid) throw new Chat.ErrorMessage(`${name} has not logged in with Discord.`);
	const account = `${result.discordid}`;
	if (account === loaded.row.ownerid) throw new Chat.ErrorMessage(`${name} owns ${loaded.row.name}.`);
	if (!add) {
		if (!loaded.editors.has(account)) throw new Chat.ErrorMessage(`${name} is not an editor of ${loaded.row.name}.`);
		stage(loaded.row.dexid).editors.delete(account);
		return save(loaded);
	}
	if (loaded.row.level === 'normal' && !loaded.editors.has(account) &&
		loaded.editors.size >= MAX_EDITORS) {
		throw new Chat.ErrorMessage(`A dex can have at most ${MAX_EDITORS} editors.`);
	}
	stage(loaded.row.dexid).editors.set(account, Users.get(name)?.name || name.trim());
	return save(loaded);
});

export const setLevel = mutation(async (loaded: LoadedDex, level: string) => {
	if (!LEVELS.includes(level)) {
		throw new Chat.ErrorMessage(`"${level}" is not a valid level. Valid levels: ${LEVELS.join(', ')}.`);
	}
	const row = { ...loaded.row, level: level as Level };
	if (level === 'official') checkName(loaded.row.name, loaded);
	checkFormats(loaded, row, [...loaded.formats.values()].map(data => data.name));
	stage(loaded.row.dexid).row.level = row.level;
	return save(loaded);
});

export const setServer = mutation(async (loaded: LoadedDex, server: boolean) => {
	stage(loaded.row.dexid).row.server = server;
	return save(loaded);
});

export const deleteDex = mutation(async (loaded: LoadedDex) => {
	const dexid = loaded.row.dexid;
	const children = childrenOf(loaded);
	if (children.length) {
		throw new Chat.ErrorMessage(`${Chat.count(children, 'dexes are', 'dex is')} based on ${loaded.row.name}, so it can't be deleted.`);
	}
	pinFollowers(loaded, undefined, undefined, true);
	mutations.getStore()!.stored.set(dexid, null);
	await refresh(dexid);
});

export const clearDex = mutation(async (loaded: LoadedDex) => {
	const dexid = loaded.row.dexid;
	const species = parentsOf(loaded).length ? [] : gameSpecies(Dex.mod(loaded.row.mod));
	pinFollowers(loaded);
	Object.assign(stage(dexid), { entries: new Map(), effects: noEffects() });
	Object.assign(stage(dexid).row, { species, removed: [], effectlists: {} });
	note(dexid, `clear`);
	return save(loaded);
});

function staticOf(loaded: LoadedDex, table: Table, entry: Entry): Entry {
	const effective = table === 'Pokedex' ?
		staticSpecies(baseOf(loaded.row), entry as SpeciesEntry, originalOf(entry as SpeciesEntry)!) : effectiveOf(table, entry)!;
	const ref = `${entry.trackdex}/${'speciesid' in entry ? entry.speciesid : entry.effectid}`;
	const refs = table === 'Pokedex' ? { '*': ref } : Object.fromEntries(Object.keys(spritesOf(table, entry)).map(key => [key, ref]));
	const base = baseOf(loaded.row);
	const own = table === 'Pokedex' || table === 'TypeChart' ? effective :
		staticEffect(base, effective as EffectEntry, lookupTables(base, loaded.data.Pokedex, effectiveEffects(loaded.effects)));
	return { ...own, sprites: { ...refs, ...entry.sprites }, trackdex: null } as Entry;
}

function pinFollowers(loaded: LoadedDex, table?: Table, ids?: ID[], deleted = false) {
	for (const other of currentDexes().values()) {
		for (const each of table ? [table] : TABLES) {
			for (const [id, entry] of entriesOf(other, each)) {
				const follows = entry.trackdex === loaded.row.dexid && (!ids || ids.includes(id));
				if (!follows && !(deleted && entry.origin?.dexid === loaded.row.dexid)) continue;
				const kept = follows ? { ...staticOf(other, each, entry), sprites: entry.sprites } : entry;
				writeEntry(other.row.dexid, each, deleted ? { ...kept, origin: { ...kept.origin!, dexid: null, dex: loaded.row.name } } : kept);
				note(other.row.dexid, `keep ${entry.data.name} from ${loaded.row.name}`);
			}
		}
	}
}

export function originName(origin: Origin) {
	return (origin.dexid && currentDexes().get(origin.dexid)?.row.name) || origin.dex;
}

function stage(dexid: ID) {
	const { stored } = mutations.getStore()!;
	if (!stored.has(dexid)) stored.set(dexid, inputsOf(currentDexes().get(dexid)!));
	return stored.get(dexid)!;
}

function note(dexid: ID, text: string) {
	const active = mutations.getStore()!;
	active.notes.set(dexid, [...active.notes.get(dexid) || [], [active.depth, text]]);
}

function writeEntry(dexid: ID, table: Table, entry: Entry) {
	entriesOf(stage(dexid), table).set((entry as SpeciesEntry).speciesid || (entry as EffectEntry).effectid, Files.canonical(entry));
}

async function save(loaded: LoadedDex) {
	stage(loaded.row.dexid).row.updated = Date.now();
	return (await refresh(loaded.row.dexid))!;
}

export function findSpecies(loaded: LoadedDex, names: string[]) {
	const base = baseOf(loaded.row);
	const shown = new Set([...availableSpecies(loaded), ...loaded.data.species]);
	const ids = new Set<ID>();
	for (const name of names) {
		const species = base.species.get(name);
		if (!species.exists || !base.data.Pokedex[species.id]) {
			throw new Chat.ErrorMessage(`The Pokemon "${name}" does not exist in ${baseName(loaded.row)}.`);
		}
		const formes = species.baseSpecies === species.name ? species.formeOrder || [species.name] : [species.name];
		for (const forme of formes) {
			const id = toID(forme);
			if (base.data.Pokedex[id] && (id === species.id || shown.has(id))) ids.add(id);
		}
	}
	return ids;
}

export const setSpecies = mutation(async (loaded: LoadedDex, ids: Set<ID>, add: boolean) => {
	const inherited = new Set(parentsOf(loaded).flatMap(parent => parent.data.species));
	const species = add ?
		[...new Set([...loaded.row.species, ...[...ids].filter(id => !inherited.has(id))])] :
		loaded.row.species.filter(id => !ids.has(id));
	const removed = add ? loaded.row.removed.filter(id => !ids.has(id)) :
		[...new Set([...loaded.row.removed, ...[...ids].filter(id => inherited.has(id))])];
	compile({ ...loaded.row, species, removed }, loaded.entries, loaded.effects);
	Object.assign(stage(loaded.row.dexid).row, { species, removed });
	note(loaded.row.dexid, `${add ? 'add' : 'remove'} ${[...ids].map(id => loaded.dex.species.get(id).name).join(', ')}`);
	return save(loaded);
});

function named<T>(input: unknown, validate: () => T) {
	try {
		return validate();
	} catch (e: any) {
		if (!(e instanceof Chat.ErrorMessage) || !isObject(input) || !input.name) throw e;
		throw new Chat.ErrorMessage(`${input.name}: ${e.message}`);
	}
}

export const putEntries = mutation(async (loaded: LoadedDex, inputs: unknown[]) => {
	if (!inputs.length) throw new Chat.ErrorMessage(`No Pokemon specified.`);
	const base = baseOf(loaded.row);
	const entries = new Map(loaded.entries);
	const changed = new Map<ID, SpeciesEntry>();
	const effects = { ...loaded.effects, Conditions: new Map(loaded.effects.Conditions) };
	const conditions: EffectEntry[] = [];
	for (const input of inputs) {
		if (!isObject(input)) throw new Chat.ErrorMessage(`Each Pokemon must be a JSON object.`);
		const old = entries.get(toID(input.name));
		const original = old?.trackdex ? originalOf(old) || undefined : undefined;
		const from = entries.get(toID(input.inheritsFrom));
		const source = from && copySpecies(base, effectiveOf('Pokedex', from) as SpeciesEntry || from, originalOf(from) || undefined);
		const entry = named(input, () => validateEntry(input, base, entries, loaded.dex, original, source));
		if (!entry.num && !base.data.Pokedex[entry.speciesid]) {
			entry.num = newNum('Pokedex', entries.values());
		}
		const condition = !entries.has(entry.speciesid) && speciesCondition(loaded, entry);
		if (condition) {
			condition.num = condition.data.num = newNum('Conditions', effects.Conditions.values());
			effects.Conditions.set(condition.effectid, condition);
			conditions.push(condition);
		}
		entries.set(entry.speciesid, entry);
		changed.set(entry.speciesid, entry);
		for (const link of evolutionEdits(loaded, base, entries, input, entry)) {
			const other = entries.get(toID(link.name));
			const from = other?.trackdex ? originalOf(other) || undefined : undefined;
			const linked = named(link, () => validateEntry(link, base, entries, loaded.dex, from));
			entries.set(linked.speciesid, linked);
			changed.set(linked.speciesid, linked);
		}
	}
	check(compile(loaded.row, entries, effects));
	for (const entry of changed.values()) writeEntry(loaded.row.dexid, 'Pokedex', entry);
	for (const condition of conditions) writeEntry(loaded.row.dexid, 'Conditions', condition);
	note(loaded.row.dexid, `edit ${[...changed.values()].map(entry => entry.data.name).join(', ')}`);
	const updated = await save(loaded);
	return { loaded: currentDexes().get(updated.row.dexid) || updated, entries: [...changed.values()] };
});

function evolutionEdits(
	loaded: LoadedDex, base: ModdedDex, entries: Map<ID, SpeciesEntry>, input: AnyObject, entry: SpeciesEntry
) {
	const edits = new Map<ID, AnyObject>();
	if (input.prevo === undefined && input.evos === undefined) return [];
	const inDex = new Set(loaded.data.species);
	const raw = (id: ID): AnyObject | undefined => {
		const own = entries.get(id);
		return own ? resolveSpecies(base, own, (own.trackdex && originalOf(own)) || undefined) : base.data.Pokedex[id];
	};
	const find = (name: string) => {
		const id = entries.has(toID(name)) ? toID(name) : loaded.dex.species.get(name).id;
		return (entries.has(id) || inDex.has(id)) && raw(id) ? id : null;
	};
	const edit = (id: ID, fields: AnyObject) => edits.set(id, { name: raw(id)!.name, ...edits.get(id), ...fields });
	const setEvo = (parent: string, child: string, on: boolean) => {
		const id = find(parent);
		if (!id || id === entry.speciesid) return;
		const evos: string[] = edits.get(id)?.evos || raw(id)!.evos || [];
		if (evos.some(evo => toID(evo) === toID(child)) === on) return;
		edit(id, { evos: on ? [...evos, child] : evos.filter(evo => toID(evo) !== toID(child)) });
	};
	const name: string = entry.data.name;
	const before = loaded.dex.species.get(entry.speciesid);
	const own = raw(entry.speciesid)!;
	if (input.prevo !== undefined) {
		if (before.exists && before.prevo && toID(before.prevo) !== toID(own.prevo)) setEvo(before.prevo, name, false);
		if (own.prevo) setEvo(own.prevo, name, true);
	}
	if (input.evos !== undefined) {
		const evos: string[] = own.evos || [];
		for (const evo of before.exists ? before.evos : []) {
			const id = find(evo);
			if (id && !evos.some(other => toID(other) === toID(evo))) edit(id, { prevo: null });
		}
		for (const evo of evos) {
			const id = find(evo);
			if (!id || id === entry.speciesid) continue;
			const child = loaded.dex.species.get(id);
			const linked = child.exists && toID(child.prevo) === entry.speciesid;
			if (linked && loaded.dex.species.get(raw(id)!.prevo).exists) continue;
			if (!linked && child.exists && child.prevo) setEvo(child.prevo, child.name, false);
			edit(id, { prevo: name });
		}
	}
	return [...edits.values()];
}

function speciesCondition(loaded: LoadedDex, entry: SpeciesEntry): EffectEntry | null {
	const data = loaded.dex.data;
	if (!entry.inheritsfrom || data.Conditions[entry.speciesid]) return null;
	const from = [entry.inheritsfrom, toID(data.Pokedex[entry.inheritsfrom]?.baseSpecies)].find(id => data.Conditions[id]);
	if (!from) return null;
	const official = baseOf(loaded.row).data.Conditions[from];
	const engine = !official && engineOf(loaded, 'Conditions', from);
	const own = loaded.effects.Conditions.get(from);
	const copy = own ? Utils.deepClone(own) : { data: {}, code: {}, events: {}, sprites: {} };
	return {
		...copy, effecttable: 'Conditions', effectid: entry.speciesid, num: 0, data: { ...copy.data, name: entry.data.name },
		inheritsfrom: own?.inheritsfrom || (official ? from : engine ? `${engine}:${from}` : null),
		origin: null, trackdex: null,
	};
}

export const putEntry = mutation(async (loaded: LoadedDex, input: AnyObject) => {
	const { loaded: updated, entries } = await putEntries(loaded, [input]);
	return { loaded: updated, entry: entries[0] };
});

export function getEntry(loaded: LoadedDex, name: string) {
	const entry = loaded.entries.get(toID(name));
	if (!entry) throw new Chat.ErrorMessage(`${loaded.row.name} has no custom or edited Pokemon called "${name}".`);
	return entry;
}

function resets(loaded: LoadedDex, table: Table, ids: ID[]) {
	const reset = new Map<ID, Entry>();
	for (const id of ids) {
		const entry = entriesOf(loaded, table).get(id)!;
		if (entry.trackdex) reset.set(id, cleared(table, entry));
	}
	return reset;
}

export const deletePokemon = mutation(async (loaded: LoadedDex, names: string[]) => {
	const base = baseOf(loaded.row);
	const ids = new Set<ID>();
	for (const name of names) {
		const id = toID(name);
		if (base.data.Pokedex[id]) {
			for (const each of findSpecies(loaded, [name])) ids.add(each);
		} else if (loaded.entries.has(id)) {
			ids.add(id);
		} else {
			throw new Chat.ErrorMessage(`${loaded.row.name} has no Pokemon called "${name}".`);
		}
	}
	const entries = new Map(loaded.entries);
	const deleted = [...ids].filter(id => entries.delete(id));
	const inherited = new Set(parentsOf(loaded).flatMap(parent => parent.data.species));
	const species = loaded.row.species.filter(id => !ids.has(id));
	const removed = [...new Set([...loaded.row.removed, ...[...ids].filter(id => inherited.has(id))])];
	const effects = { ...loaded.effects, Conditions: new Map(loaded.effects.Conditions) };
	const conditions = deleted.filter(id => !base.data.Conditions[id] && effects.Conditions.delete(id));
	check(compile({ ...loaded.row, species, removed }, entries, effects));
	pinFollowers(loaded, 'Pokedex', deleted);
	pinFollowers(loaded, 'Conditions', conditions);
	const stored = stage(loaded.row.dexid);
	Object.assign(stored.row, { species, removed });
	for (const id of deleted) stored.entries.delete(id);
	for (const id of conditions) stored.effects.Conditions.delete(id);
	note(loaded.row.dexid, `delete ${names.join(', ')}`);
	const updated = await save(loaded);
	return currentDexes().get(updated.row.dexid) || updated;
});

function sourceOf(from: string) {
	const gen = /^gen([1-9])$/.exec(toID(from));
	const source = toID(from) && !gen ? getDex(from) : null;
	if (source && source.row.level !== 'official') throw new Chat.ErrorMessage(`Things can only be added from the main games and official dexes.`);
	return { gen: gen ? Number(gen[1]) : 0, source };
}

function sourceSpecies(loaded: LoadedDex, from: string) {
	const { gen, source } = sourceOf(from);
	if (source) return source.data.species as ID[];
	return gen ? gameSpecies(Dex.mod(`gen${gen}`)) : availableSpecies(loaded);
}

function effectListed(loaded: LoadedDex, table: ListTable, id: ID) {
	const data = loaded.dex.data[table][id] as AnyObject | undefined;
	if (!data || loaded.data.lists?.[table]?.removed.includes(id)) return false;
	return (loaded.dex[GETTERS[table]].get(id) as AnyObject).gen <= loaded.dex.gen ||
		ancestorsOf(loaded).some(layer => entriesOf(layer, table).has(id));
}

export function sourceIds(loaded: LoadedDex, table: 'Pokedex' | ListTable, from: string) {
	if (table === 'Pokedex') return sourceSpecies(loaded, from);
	const { gen, source } = sourceOf(from);
	const playable = (effect: AnyObject) => !effect.isZ && !effect.isMax;
	if (source) return Object.keys(source.dex.data[table]).filter(id => effectListed(source, table, id as ID)) as ID[];
	if (gen) {
		return ([...Dex.mod(`gen${gen}`)[GETTERS[table]].all()] as AnyObject[])
			.filter(effect => effect.exists && effect.gen <= gen && playable(effect)).map(effect => effect.id as ID);
	}
	const base = baseOf(loaded.row);
	return Object.keys(base.data[table]).filter(id => playable(base.data[table][id] as AnyObject)) as ID[];
}

async function setListed(loaded: LoadedDex, table: ListTable, ids: ID[]) {
	const lists = Utils.deepClone(loaded.row.effectlists || {});
	const list = lists[table] ||= {};
	list.removed = (list.removed || []).filter((id: ID) => !ids.includes(id));
	compile({ ...loaded.row, effectlists: lists }, loaded.entries, loaded.effects);
	stage(loaded.row.dexid).row.effectlists = Files.canonical(lists);
	return save(loaded);
}

async function forkAll(
	loaded: LoadedDex, source: LoadedDex, table: Table, names: string[], skipped: string[], frozen: boolean
) {
	try {
		const found = new Map<string, Fork>();
		for (const name of names) dependencies(source, table, toID(name), loaded, found);
		return { loaded: (await copyInto(loaded, [...found.values()], frozen)).loaded, names };
	} catch (e: any) {
		if (!(e instanceof Chat.ErrorMessage)) throw e;
	}
	const forked: string[] = [];
	for (const name of names) {
		try {
			({ loaded } = await forkEntry(loaded, source, table, name, frozen));
			forked.push(name);
		} catch (e: any) {
			if (!(e instanceof Chat.ErrorMessage)) throw e;
			skipped.push(`${name}: ${e.message}`);
		}
	}
	return { loaded, names: forked };
}

export const addEffects = mutation(async (
	target: LoadedDex, table: ListTable, from: string, names: string[], frozen = false
) => {
	const base = baseOf(target.row);
	const { gen, source } = sourceOf(from);
	const game = gen && gen !== base.gen ? Dex.mod(`gen${gen}`) : null;
	const skipped: string[] = [];
	const listed: ID[] = [];
	const inputs: AnyObject[] = [];
	const forks: string[] = [];
	let loaded = target;
	for (const name of names) {
		const id = toID(name);
		if (effectListed(loaded, table, id)) {
			skipped.push(`${name} is already in ${loaded.row.name}`);
			continue;
		}
		if (source && (ancestorsOf(source).some(layer => entriesOf(layer, table).has(id)) || !base.data[table][id])) {
			forks.push(name);
			continue;
		}
		const original = base.data[table][id] as AnyObject | undefined;
		if (!original) {
			skipped.push(`${name} does not exist in ${baseName(loaded.row)}`);
			continue;
		}
		if (game) {
			const effect = game[GETTERS[table]].get(id) as AnyObject;
			if (!effect.exists) {
				skipped.push(`${name} does not exist in Gen ${game.gen}`);
				continue;
			}
			const fields = table === 'Moves' ? ['type', 'category', 'basePower', 'accuracy', 'pp', 'priority']
				.filter(field => effect[field] !== original[field]) : [];
			if (fields.length) inputs.push({ name: effect.name, ...Object.fromEntries(fields.map(field => [field, effect[field]])) });
		}
		listed.push(id);
	}
	if (source && forks.length) {
		const forked = await forkAll(loaded, source, table, forks, skipped, frozen);
		loaded = forked.loaded;
		listed.push(...forked.names.map(toID).filter(id => base.data[table][id]));
	}
	try {
		if (inputs.length) ({ loaded } = await putEffects(loaded, 'Moves', inputs));
	} catch (e: any) {
		if (!(e instanceof Chat.ErrorMessage)) throw e;
		for (const input of inputs) {
			try {
				({ loaded } = await putEffect(loaded, 'Moves', input));
			} catch (err: any) {
				if (!(err instanceof Chat.ErrorMessage)) throw err;
				skipped.push(`${input.name}: ${err.message}`);
			}
		}
	}
	if (listed.length) loaded = await setListed(loaded, table, listed);
	note(loaded.row.dexid, `add ${names.join(', ')}${source ? ` from ${source.row.name}` : gen ? ` from Gen ${gen}` : ''}`);
	return { loaded, skipped };
});

export const deleteEffects = mutation(async (loaded: LoadedDex, table: EffectTable, names: string[]) => {
	const base = baseOf(loaded.row);
	const effects = { ...loaded.effects, [table]: new Map(entriesOf(loaded, table)) } as Effects;
	const lists = Utils.deepClone(loaded.row.effectlists || {});
	const deleted: ID[] = [];
	for (const name of names) {
		const id = toID(name);
		if (base.data[table][id]) {
			if (!LIST_TABLES.includes(table as ListTable)) {
				throw new Chat.ErrorMessage(`${name} can't be deleted.`);
			}
			const list = lists[table] ||= {};
			list.removed = [...new Set([...list.removed || [], id])];
			list.added = (list.added || []).filter((other: ID) => other !== id);
		} else if (!effects[table].has(id)) {
			throw new Chat.ErrorMessage(`${loaded.row.name} has no ${tableName(table)} called "${name}".`);
		}
		if (effects[table].delete(id)) deleted.push(id);
	}
	check(compile({ ...loaded.row, effectlists: lists }, loaded.entries, effects));
	pinFollowers(loaded, table, deleted);
	const stored = stage(loaded.row.dexid);
	stored.row.effectlists = Files.canonical(lists);
	for (const id of deleted) stored.effects[table].delete(id);
	note(loaded.row.dexid, `delete ${names.join(', ')}`);
	const updated = await save(loaded);
	return currentDexes().get(updated.row.dexid) || updated;
});

function vanillaInput(target: LoadedDex, game: ModdedDex, id: ID) {
	const species = game.species.get(id);
	const gen = baseOf(target.row).gen;
	const learnset: { [move: string]: string[] } = {};
	for (const [move, sources] of Object.entries(game.data.Learnsets[id]?.learnset || {})) {
		const kept = [...new Set(sources.filter(source => Number(source.charAt(0)) <= game.gen && /^\d[LMTER]/.test(source))
			.map(source => `${gen}${source.slice(1)}`))];
		if (kept.length) learnset[move] = kept;
	}
	return {
		name: species.name, types: species.types, baseStats: species.baseStats, eggGroups: species.eggGroups, weightkg: species.weightkg,
		...(game.gen >= 3 ? { abilities: species.abilities } : {}),
		...(Object.keys(learnset).length ? { learnset } : {}),
	};
}

export const addPokemon = mutation(async (target: LoadedDex, from: string, names: string[], frozen = false) => {
	const base = baseOf(target.row);
	const { gen, source } = sourceOf(from);
	const game = gen && gen !== base.gen ? Dex.mod(`gen${gen}`) : null;
	const skipped: string[] = [];
	const plain = new Set<ID>();
	const inputs: AnyObject[] = [];
	const forks: string[] = [];
	let loaded = target;
	for (const name of names) {
		const id = toID(name);
		if (loaded.entries.has(id) || loaded.data.species.includes(id)) {
			skipped.push(`${name} is already in ${loaded.row.name}`);
			continue;
		}
		if (source && ancestorsOf(source).some(layer => layer.entries.has(id))) {
			forks.push(name);
			continue;
		}
		if (game) {
			const species = game.species.get(id);
			if (!species.exists) {
				skipped.push(`${name} does not exist in Gen ${game.gen}`);
				continue;
			}
			inputs.push(vanillaInput(loaded, game, id));
			if (base.data.Pokedex[id]) plain.add(id);
			continue;
		}
		if (base.data.Pokedex[id]) {
			for (const each of findSpecies(loaded, [name])) plain.add(each);
		} else {
			skipped.push(`${name} does not exist in ${baseName(loaded.row)}`);
		}
	}
	if (source && forks.length) loaded = (await forkAll(loaded, source, 'Pokedex', forks, skipped, frozen)).loaded;
	if (inputs.length) ({ loaded } = await putEntries(loaded, inputs));
	if (plain.size) loaded = await setSpecies(loaded, plain, true);
	note(loaded.row.dexid, `add ${names.join(', ')}${source ? ` from ${source.row.name}` : gen ? ` from Gen ${gen}` : ''}`);
	return { loaded, skipped };
});

export function spriteSlot(loaded: LoadedDex, name: string, kind: string) {
	if (kind === 'item') {
		const item = loaded.dex.items.get(name);
		return { table: 'Items' as const, name: item.exists ? item.name : name, key: kind };
	}
	if (kind === 'type') {
		const type = loaded.dex.types.get(name);
		return { table: 'TypeChart' as const, name: type.exists ? type.name : name, key: kind };
	}
	const species = loaded.dex.species.get(name);
	if (!species.exists) return { table: 'Pokedex' as const, name, key: kind };
	if (species.isCosmeticForme) {
		return { table: 'Pokedex' as const, name: species.baseSpecies, key: `${species.id}:${kind}` };
	}
	return { table: 'Pokedex' as const, name: species.name, key: kind };
}

export const setSprite = mutation(async (
	user: User, loaded: LoadedDex, name: string, kind: string, image: string | null, settings: AnyObject = {}
) => {
	const slot = spriteSlot(loaded, name, kind);
	const id = toID(slot.name);
	const unlimited = loaded.row.level !== 'normal';
	if (image !== null) sprites.checkKind(kind, unlimited);
	const decoded = image === null ? null : sprites.decode(kind, image, unlimited);
	const options = sprites.toSettings(settings, unlimited);
	const account = await accountOf(user);
	if (decoded && !unlimited) {
		const used = spritesUsed(loaded.row.ownerid, decoded.data.length);
		if (used > MAX_SPRITE_STORAGE) {
			throw new Chat.ErrorMessage(`That would use ${megabytes(used)} of ${loaded.row.ownername}'s ${megabytes(MAX_SPRITE_STORAGE)} sprite storage.`);
		}
	}
	if (decoded && !entriesOf(loaded, slot.table).has(id)) {
		const exists = slot.table === 'Items' ? loaded.dex.items.get(id).exists :
			slot.table === 'TypeChart' ? loaded.dex.types.get(id).exists : loaded.data.species.includes(id);
		if (!exists) throw new Chat.ErrorMessage(`${loaded.row.name} has no ${tableName(slot.table)} called "${name}".`);
		const edited = slot.table === 'Items' ? await putEffect(loaded, 'Items', { name: slot.name }) :
			slot.table === 'TypeChart' ? await putType(loaded, { name: slot.name }) : await putEntry(loaded, { name: slot.name });
		loaded = edited.loaded;
	}
	const entry = slot.table === 'Pokedex' ? getEntry(loaded, slot.name) : getEffect(loaded, slot.table, slot.name);
	const entrySprites = { ...entry.sprites };
	if (!decoded) {
		const missing = missingSprites(slot.table, entry);
		if (!entrySprites[slot.key] && !missing.length && spritesOf(slot.table, entry)[slot.key]) {
			throw new Chat.ErrorMessage(`${name}'s ${kind} sprite comes from ${entry.origin ? originName(entry.origin) : 'its original'}, and so can't be deleted.`);
		}
		if (!entrySprites[slot.key] && !missing.length) throw new Chat.ErrorMessage(`${name} has no ${kind} sprite.`);
		for (const key of [slot.key, ...missing]) delete entrySprites[key];
	} else {
		const path = `${kind}/${slot.key.includes(':') ? slot.key.split(':')[0] : id}.${decoded.format}`;
		const upload = await sprites.upload(decoded, kind, loaded.row.dexid, path, account, user.name, options);
		stage(loaded.row.dexid).uploads.set(upload.uploadid, upload);
		entrySprites[slot.key] = upload.uploadid;
	}
	writeEntry(loaded.row.dexid, slot.table, { ...entry, sprites: entrySprites });
	note(loaded.row.dexid, `${decoded ? 'set' : 'delete'} ${slot.name} ${kind} sprite`);
	return save(loaded);
});

export const putEffects = mutation(async (loaded: LoadedDex, table: EffectTable, inputs: AnyObject[]) => {
	const base = baseOf(loaded.row);
	const lookup = lookupTables(base, loaded.data.Pokedex, effectiveEffects(loaded.effects));
	const effects = { ...loaded.effects, [table]: new Map(entriesOf(loaded, table)) } as Effects;
	const changed: EffectEntry[] = [];
	for (const input of inputs) {
		const old = effects[table].get(toID(input.name));
		const original = old?.trackdex ? originalEffect(table, old) as EffectEntry || undefined : undefined;
		const from = effects[table].get(toID(input.inheritsFrom));
		const source = from && effectiveOf(table, from) as EffectEntry || undefined;
		const entry = named(input, () => validateEffect(
			input, table, base, effects[table], lookup, loaded.row.level !== 'normal', original, source
		));
		if (!base.data[table][entry.effectid]) {
			entry.num ||= newNum(table, effects[table].values());
			entry.data.num = entry.num;
		}
		effects[table].set(entry.effectid, entry);
		changed.push(entry);
	}
	const stale: string[] = [];
	check(compile(loaded.row, loaded.entries, effects, stale));
	const broken = stale.filter(problem => !loaded.stale.includes(problem));
	if (broken.length) throw new Chat.ErrorMessage(`These changes are invalid: ${broken.join('; ')}`);
	for (const entry of changed) writeEntry(loaded.row.dexid, table, entry);
	note(loaded.row.dexid, `edit ${changed.map(entry => entry.data.name).join(', ')}`);
	const updated = await save(loaded);
	return { loaded: currentDexes().get(updated.row.dexid) || updated, entries: changed };
});

export const putEffect = mutation(async (loaded: LoadedDex, table: EffectTable, input: AnyObject) => {
	const { loaded: updated, entries } = await putEffects(loaded, table, [input]);
	return { loaded: updated, entry: entries[0] };
});

export function getEffect<T extends EffectTable | 'TypeChart'>(loaded: LoadedDex, table: T, name: string) {
	const entry = loaded.effects[table].get(toID(name)) as Effects[T] extends Map<ID, infer E> ? E : never;
	if (!entry) {
		throw new Chat.ErrorMessage(`${loaded.row.name} has no custom or edited ${tableName(table)} called "${name}".`);
	}
	return entry;
}

export const putType = mutation(async (loaded: LoadedDex, input: AnyObject) => {
	const entry = validateType(input, baseOf(loaded.row), loaded.effects.TypeChart, loaded.dex);
	const effects = { ...loaded.effects, TypeChart: new Map([...loaded.effects.TypeChart, [entry.effectid, entry]]) };
	check(compile(loaded.row, loaded.entries, effects));
	writeEntry(loaded.row.dexid, 'TypeChart', entry);
	note(loaded.row.dexid, `edit ${entry.data.name}`);
	return { loaded: await save(loaded), entry };
});

export const resetEntries = mutation(async (loaded: LoadedDex, table: Table, names: string[]) => {
	const ids = names.map(name => (
		table === 'Pokedex' ? getEntry(loaded, name).speciesid : getEffect(loaded, table, name).effectid
	));
	const entries = new Map(entriesOf(loaded, table));
	const reset = resets(loaded, table, ids);
	for (const id of ids) {
		if (reset.has(id)) entries.set(id, reset.get(id)!);
		else entries.delete(id);
	}
	check(table === 'Pokedex' ? compile(loaded.row, entries as Map<ID, SpeciesEntry>, loaded.effects) :
		compile(loaded.row, loaded.entries, { ...loaded.effects, [table]: entries } as Effects));
	const deleted = ids.filter(id => !reset.has(id));
	pinFollowers(loaded, table, deleted);
	for (const entry of reset.values()) writeEntry(loaded.row.dexid, table, entry);
	for (const id of deleted) entriesOf(stage(loaded.row.dexid), table).delete(id);
	note(loaded.row.dexid, `reset ${names.join(', ')}`);
	const updated = await save(loaded);
	return currentDexes().get(updated.row.dexid) || updated;
});

function originOf(source: LoadedDex, entry: Entry): Origin {
	return entry.origin || { dexid: source.row.dexid, dex: source.row.dexid, name: entry.data.name };
}

type Fork = [Table, ID, LoadedDex, (string | null)?];

export function serialize(value: unknown) {
	return JSON.stringify(value, (key, each) => (typeof each === 'function' ? String(each) : each));
}

export const QUOTED = /(['"`])([^'"`\n]{1,40})\1/g;

function engineOf(source: LoadedDex, table: Table, id: ID) {
	if (table === 'Pokedex' || table === 'TypeChart') return null;
	return ancestorsOf(source).map(layer => layer.row.mod).find(mod => Dex.mod(mod).data[table][id]) || null;
}

export function dependencies(
	source: LoadedDex, table: Table, id: ID, target: LoadedDex,
	found = new Map<string, Fork>(), missing: string[] = []
) {
	const layers = ancestorsOf(source);
	const owner = layers.find(layer => entriesOf(layer, table).has(id));
	const based = baseOf(target.row);
	const engine = !owner && !isBase(based, table, id) ? engineOf(source, table, id) : null;
	if (!owner && !engine) {
		throw new Chat.ErrorMessage(`${source.row.name} has no custom or edited ${tableName(table)} called "${id}".`);
	}
	if (found.has(`${table}:${id}`)) return found;
	found.set(`${table}:${id}`, [table, id, owner || source, engine]);
	const visit = (value: unknown, tables: readonly Table[] = TABLES): void => {
		if (Array.isArray(value)) return value.forEach(each => visit(each, tables));
		if (isObject(value)) return Object.values(value).forEach(each => visit(each, tables));
		const ref = toID(value);
		if (typeof value !== 'string' || !ref) return;
		for (const other of tables) {
			if ((other === table && ref === id) || isBase(based, other, ref) || found.has(`${other}:${ref}`)) continue;
			const layer: LoadedDex | undefined = layers.find(each => entriesOf(each, other).has(ref));
			const dep = layer && entriesOf(layer, other).get(ref)!;
			const inherited = dep?.inheritsfrom && (dep.inheritsfrom.includes(':') || isBase(based, other, dep.inheritsfrom));
			if (dep && !isBase(baseOf(layer.row), other, ref) && (!dep.inheritsfrom || inherited)) {
				dependencies(source, other, ref, target, found, missing);
			} else if (!dep && other === 'Conditions' && engineOf(source, other, ref)) {
				dependencies(source, other, ref, target, found, missing);
			} else if ((dep || isBase(source.dex, other, ref)) && !isBase(target.dex, other, ref)) {
				const what = `the ${tableName(other)} ${dep?.data.name || (source.dex.data[other][ref] as AnyObject).name || ref}`;
				if (!missing.includes(what)) missing.push(what);
			}
		}
	};
	if (engine) {
		visit([...serialize(Dex.mod(engine).data[table][id]).matchAll(QUOTED)].map(match => match[2]), ['Conditions', 'TypeChart']);
		return found;
	}
	const row = entriesOf(owner!, table).get(id)!;
	const entry = effectiveOf(table, row) || row;
	visit(entry.data);
	if (table === 'Pokedex') {
		const original = row.trackdex ? originalOf(row as SpeciesEntry) : null;
		if (original) visit(original.species);
		const learnset = { ...original?.learnset?.learnset, ...(row as SpeciesEntry).learnset };
		visit(Object.keys(learnset).filter(move => learnset[move]));
	} else if (table === 'TypeChart') {
		visit([...Object.keys(entry.data.damageTaken), ...Object.keys(entry.data.attacks)], ['TypeChart', 'Conditions']);
	} else {
		visit(Object.values(owner!.data.effects?.[table as EffectTable]?.[id]?.slots || {}).flatMap(edits => Object.values(edits).map(edit => edit[1])));
	}
	return found;
}

async function copyInto(target: LoadedDex, keys: Fork[], frozen = false) {
	const base = baseOf(target.row);
	const entries = new Map(target.entries);
	const effects = Object.fromEntries(TABLES.slice(1).map(table => [table, new Map(entriesOf(target, table))])) as Effects;
	const species = new Set(target.row.species);
	const copied: [Table, Entry][] = [];
	const followed: ID[] = [];
	for (const [table, id, source, engine] of keys) {
		if (target.row.dexid === source.row.dexid) throw new Chat.ErrorMessage(`That's the same dex.`);
		const sourceBase = baseOf(source.row);
		const row = engine ? null : entriesOf(source, table).get(id)!;
		const name: string = row ? row.data.name : (Dex.mod(engine!).data[table as EffectTable][id] as AnyObject).name;
		const into: Map<ID, Entry> = table === 'Pokedex' ? entries : effects[table];
		const existing = into.get(id);
		const what = `the ${tableName(table)} ${name}`;
		if (engine && existing?.inheritsfrom === `${engine}:${id}`) continue;
		if (existing?.trackdex === source.row.dexid) continue;
		if (existing) {
			throw new Chat.ErrorMessage(`${target.row.name} already has its own version of ${what}.`);
		}
		const official = isBase(base, table, id);
		const effective = row && effectiveOf(table, { ...row, trackdex: source.row.dexid });
		if (table !== 'Pokedex' && effective) {
			if (official !== isBase(sourceBase, table, id)) {
				throw new Chat.ErrorMessage(official ?
					`${what} is custom in ${source.row.name}, but ${baseName(target.row)} already has one.` :
					`${what} is an edit of something ${baseName(target.row)} does not have.`);
			}
			if (effective.inheritsfrom && !effective.inheritsfrom.includes(':') && !isBase(base, table, effective.inheritsfrom)) {
				throw new Chat.ErrorMessage(`${what} copies ${effective.inheritsfrom}, which ${baseName(target.row)} does not have.`);
			}
		}
		const num = official || table === 'TypeChart' ? 0 : newNum(table, into.values());
		const data: AnyObject = { name, ...(table !== 'Pokedex' && table !== 'TypeChart' && !official ? { num } : {}) };
		const copy = {
			...(table === 'Pokedex' ? { speciesid: id, learnset: {} } : { effecttable: table, effectid: id, code: {}, events: {} }),
			num, inheritsfrom: engine ? `${engine}:${id}` : null, data: table === 'TypeChart' ? { ...data, damageTaken: {}, attacks: {} } : data,
			sprites: {}, origin: row ? originOf(source, row) : null, trackdex: row ? source.row.dexid : null,
		} as Entry;
		const entry = row && frozen ? staticOf(target, table, copy) : copy;
		if (row && !frozen) followed.push(source.row.dexid);
		into.set(id, entry);
		if (table === 'Pokedex' && official) species.add(id);
		copied.push([table, entry]);
	}
	if (reaches(followed, target.row.dexid)) {
		throw new Chat.ErrorMessage(`${target.row.name} can't follow that: it comes from a dex based on ${target.row.name}, or that follows it.`);
	}
	const stale: string[] = [];
	check(compile({ ...target.row, species: [...species] }, entries, effects, stale));
	const warnings = stale.filter(problem => !target.stale.includes(problem));
	for (const [table, entry] of copied) writeEntry(target.row.dexid, table, entry);
	stage(target.row.dexid).row.species = [...species];
	const loaded = await save(target);
	return {
		loaded: currentDexes().get(loaded.row.dexid) || loaded, warnings,
		copied: copied.map(([table, entry]) => `${tableName(table)} ${entry.data.name}`),
	};
}

export const forkEntry = mutation(async (
	target: LoadedDex, source: LoadedDex, table: Table, name: string, frozen = false
) => {
	const missing: string[] = [];
	const found = dependencies(source, table, toID(name), target, undefined, missing);
	note(target.row.dexid, `add ${name} from ${source.row.name}`);
	return { ...await copyInto(target, [...found.values()], frozen), missing };
});

export const freeze = mutation(async (loaded: LoadedDex, table: Table, names: string[]) => {
	const into = entriesOf(loaded, table);
	const changed: Entry[] = [];
	for (const name of names) {
		const entry = into.get(toID(name));
		if (!entry?.trackdex || !effectiveOf(table, entry)) {
			throw new Chat.ErrorMessage(`${loaded.row.name} has no ${tableName(table)} called "${name}" that follows another dex.`);
		}
		changed.push(staticOf(loaded, table, entry));
	}
	for (const entry of changed) writeEntry(loaded.row.dexid, table, entry);
	note(loaded.row.dexid, `make ${names.join(', ')} static`);
	return save(loaded);
});

export function evoLine(loaded: LoadedDex, name: string) {
	const inDex = new Set(loaded.data.species);
	const get = (speciesName: string) => {
		const species = loaded.dex.species.get(speciesName);
		return species.exists && inDex.has(species.id) ? species : null;
	};
	const parentOf = (species: Species) => {
		const prevo = get(species.prevo);
		if (prevo) return prevo;
		const parents = [...inDex].map(get).filter(other => other?.evos.includes(species.name));
		return parents.length === 1 ? parents[0] : null;
	};
	const descend = (from: Species) => {
		const line = [from];
		for (const species of line) {
			for (const evo of species.evos) {
				const next = get(evo);
				if (next && !line.some(other => other.id === next.id)) line.push(next);
			}
		}
		return line;
	};
	const start = get(name);
	if (!start) throw new Chat.ErrorMessage(`${loaded.row.name} has no Pokemon called "${name}".`);
	const ancestors: Species[] = [];
	for (let parent = parentOf(start); parent && ancestors.length < MAX_DEPTH; parent = parentOf(parent)) {
		if (parent.id === start.id || ancestors.some(other => other.id === parent!.id)) break;
		ancestors.unshift(parent);
	}
	const family = descend(ancestors[0] || start);
	if (family.length <= 6) return family;
	return [...ancestors, ...descend(start).filter(species => !ancestors.some(other => other.id === species.id))];
}

export const forkLine = mutation(async (target: LoadedDex, source: LoadedDex, name: string, frozen = false) => {
	const line = evoLine(source, name);
	const custom = (id: ID) => ancestorsOf(source).some(layer => layer.entries.has(id));
	const found = new Map<string, Fork>();
	const missing: string[] = [];
	for (const species of line) {
		if (custom(species.id)) dependencies(source, 'Pokedex', species.id, target, found, missing);
	}
	note(target.row.dexid, `add ${line[0].name} line from ${source.row.name}`);
	const result = found.size ?
		await copyInto(target, [...found.values()], frozen) :
		{ loaded: target, copied: [] as string[], warnings: [] as string[] };
	const base = baseOf(result.loaded.row);
	const added: string[] = [];
	for (const species of line) {
		if (custom(species.id) || result.loaded.data.species.includes(species.id)) continue;
		if (base.data.Pokedex[species.id]) {
			added.push(species.name);
		} else {
			result.warnings.push(`${species.name} does not exist in ${baseName(result.loaded.row)}`);
		}
	}
	if (added.length) result.loaded = await setSpecies(result.loaded, new Set(added.map(toID)), true);
	return { ...result, added, missing };
});

export function effectEditor(loaded: LoadedDex, table: EffectTable, name: string) {
	const id = toID(name);
	const base = baseOf(loaded.row);
	if (!loaded.effects[table].has(id) && !base.data[table][id] && !(Files.isMod(loaded.row) && loaded.dex.data[table][id])) {
		throw new Chat.ErrorMessage(`${loaded.row.name} has no ${EFFECT_NAMES[table]} called "${name}".`);
	}
	const shown = effectiveEffects(loaded.effects);
	const lookup = lookupTables(base, loaded.data.Pokedex, shown);
	const effect = JSON.parse(JSON.stringify(loaded.dex.data[table][id]));
	const edit = loaded.data.effects?.[table]?.[id] || { data: {} };
	const { base: original } = baseEffect(base, table, id, edit);
	const described = describeEffect(base, table, id, shown[table].get(id), lookup);
	const built = handlersOf(loaded.dex.data[table][id]).map(([path, fn]): [string, string] => [path, dedent(fn.toString())]);
	let own: ReturnType<typeof ownHandlers> = null;
	for (const layer of Files.isMod(loaded.row) ? [loaded] : hostedLayers(loaded).reverse()) {
		const found = ownHandlers(Files.folderOf(layer.row), `${table.toLowerCase()}.ts`, id);
		if (!found) continue;
		const below: [string, string][] = found.inherit && own ? own.handlers.filter(([path]) => !found.handlers.some(([other]) => other === path)) : [];
		own = { handlers: [...below, ...found.handlers], inherit: found.inherit && (!own || own.inherit) };
	}
	const written = own?.handlers || [];
	const source = !own ? built : [
		...(Files.isMod(loaded.row) || own.inherit ? built : []).filter(([path]) => !written.some(([other]) => other === path)),
		...written.map(([path, src]): [string, string] => [path, dedent(src)]),
	];
	if (own || Files.isMod(loaded.row)) {
		described.handlers = [
			...described.handlers.filter(handler => source.some(([path]) => path === handler.path))
				.map(handler => (written.some(([path]) => path === handler.path) ? { ...handler, editable: false, slots: [] } : handler)),
			...source.filter(([path]) => !described.handlers.some(handler => handler.path === path)).map(([path]) => ({
				path, event: path.slice(path.lastIndexOf('.') + 1), events: [], editable: false, code: undefined, slots: [],
			})),
		];
	}
	return {
		...described,
		edited: loaded.effects[table].has(id), editable: loaded.row.level !== 'normal' ? null : EDITABLE[table],
		data: { ...effect, ...describeText(base, table, edit, id) },
		original: original ? {
			...JSON.parse(JSON.stringify(original)), ...describeText(base, table, { data: {}, inherit: edit.inherit }, id),
		} : null,
		source,
	};
}

function dedent(src: string) {
	const lines = src.split('\n');
	const indent = Math.min(...lines.slice(1).filter(line => line.trim()).map(line => /^\s*/.exec(line)![0].length));
	return lines.map((line, i) => i && Number.isFinite(indent) ? line.slice(indent) : line).join('\n');
}

function validateTiers(loaded: LoadedDex, input: unknown) {
	if (input === null) return null;
	if (!isObject(input)) {
		throw new Chat.ErrorMessage(`"tiers" must map Pokemon to tiers.`);
	}
	const tiers: AnyObject = {};
	for (const name of Object.keys(input)) {
		const species = loaded.dex.species.get(name);
		if (!species.exists || !loaded.data.species.includes(species.id)) {
			throw new Chat.ErrorMessage(`The Pokemon "${name}" does not exist in ${loaded.row.name}.`);
		}
		const entry = input[name];
		if (!isObject(entry)) throw new Chat.ErrorMessage(`The tiers of ${species.name} must be an object.`);
		const checked: AnyObject = {};
		for (const key of Object.keys(entry)) {
			const list = TIER_FIELDS.get(key);
			if (!list) {
				throw new Chat.ErrorMessage(`"${key}" is not a valid tier field. Valid tier fields: tier, natDexTier, doublesTier.`);
			}
			if (!list.includes(entry[key])) throw new Chat.ErrorMessage(`"${entry[key]}" is not a valid ${key}. Valid ${key}s: ${list.join(', ')}.`);
			checked[key] = entry[key];
		}
		if (Object.keys(checked).length) tiers[species.id] = checked;
	}
	return Object.keys(tiers).length ? tiers : null;
}

export const setTiers = mutation(async (loaded: LoadedDex, input: AnyObject) => {
	const field = `${input.field}`;
	if (!TIER_FIELDS.has(field)) {
		throw new Chat.ErrorMessage(`"field" must be tier, natDexTier or doublesTier.`);
	}
	const names: string[] = Array.isArray(input.species) ? input.species.map(String) : [];
	if (!input.reset && !names.length) throw new Chat.ErrorMessage(`No Pokemon specified.`);
	const tier = input.tier === null || input.tier === undefined ? null : `${input.tier}`;
	note(loaded.row.dexid, `set ${field}s`);
	if (!input.format) {
		if (tier === null) throw new Chat.ErrorMessage(`No tier specified.`);
		return (await putEntries(loaded, names.map(name => {
			const species: AnyObject = loaded.dex.species.get(name);
			const own: AnyObject = loaded.dex.data.FormatsData[species.id] || {};
			const resolved: AnyObject = {};
			for (const [key, list] of TIER_FIELDS) {
				if (!own[key] && list.includes(species[key])) resolved[key] = species[key];
			}
			return { name, ...resolved, [field]: tier };
		}))).loaded;
	}
	const formatid = toID(input.format);
	const old = loaded.formats.get(formatid);
	if (!old) throw new Chat.ErrorMessage(`${loaded.row.name} has no format called "${input.format}".`);
	if (input.reset) return (await putFormat(loaded, { id: formatid, name: old.name, tiers: null })).loaded;
	const tiers: AnyObject = Utils.deepClone((old as AnyObject).tiers || {});
	for (const name of names) {
		const species = loaded.dex.species.get(name);
		if (!species.exists) throw new Chat.ErrorMessage(`The Pokemon "${name}" does not exist.`);
		const entry = tiers[species.id] || {};
		if (tier === null || (species as AnyObject)[field] === tier) delete entry[field];
		else entry[field] = tier;
		if (Object.keys(entry).length) tiers[species.id] = entry;
		else delete tiers[species.id];
	}
	return (await putFormat(loaded, { id: formatid, name: old.name, tiers })).loaded;
});

function validateFormat(loaded: LoadedDex, input: AnyObject, old?: FormatData): FormatData {
	const data: AnyObject = { ...old, name: validateName(input.name, 'format') };
	if (input.from !== undefined) {
		const from = Dex.formats.get(`${input.from}`);
		if (!from.exists || from.effectType !== 'Format' || from.team || formatDexes.has(from.id)) {
			throw new Chat.ErrorMessage(`"from" must be a format on this server that is not a random battle or a dex's.`);
		}
		for (const field of ['gameType', ...FORMAT_LISTS, ...FORMAT_FLAGS]) {
			if (from[field as keyof Format] !== undefined) data[field] = Utils.deepClone(from[field as keyof Format]);
		}
		data.from = from.id;
		if (modOf(loaded, from.mod)) data.mod = from.mod;
		else delete data.mod;
	}
	for (const field in input) {
		const value = input[field];
		if (field === 'name' || field === 'from' || field === 'id') continue;
		if (field === 'gameType') {
			if (!GAME_TYPES.includes(value)) throw new Chat.ErrorMessage(`"gameType" must be one of: ${GAME_TYPES.join(', ')}.`);
		} else if (FORMAT_LISTS.includes(field)) {
			if (!Array.isArray(value) || value.some(rule => typeof rule !== 'string' || rule.length > 100)) {
				throw new Chat.ErrorMessage(`"${field}" must be a list of rule names.`);
			}
		} else if (FORMAT_FLAGS.includes(field)) {
			if (typeof value !== 'boolean') throw new Chat.ErrorMessage(`"${field}" must be true or false.`);
		} else if (field === 'mod') {
			continue;
		} else if (field === 'tiers') {
			const tiers = validateTiers(loaded, value);
			if (tiers) data.tiers = tiers;
			else delete data.tiers;
			continue;
		} else if (field === 'team') {
			if (value !== null && value !== 'random') {
				throw new Chat.ErrorMessage(`"team" must be "random" or null.`);
			}
			if (value) data.team = value;
			else delete data.team;
			continue;
		} else if (field === 'tierview') {
			if (value !== null && !TIER_VIEWS.includes(value)) {
				throw new Chat.ErrorMessage(`"tierview" must be one of: ${TIER_VIEWS.join(', ')}, or null.`);
			}
			if (value) data.tierview = value;
			else delete data.tierview;
			continue;
		} else {
			throw new Chat.ErrorMessage(`"${field}" is not a valid format field. Valid fields: name, from, gameType, team, mod, tiers, tierview, ${[...FORMAT_LISTS, ...FORMAT_FLAGS].join(', ')}.`);
		}
		data[field] = value;
	}
	if (!data.ruleset) data.ruleset = ['Standard'];
	if (input.mod !== undefined) {
		if (!formatMods(loaded).includes(input.mod)) {
			throw new Chat.ErrorMessage(`"mod" must be one of: ${formatMods(loaded).map(mod => mod || '""').join(', ')}.`);
		}
		if (input.mod) data.mod = input.mod;
		else delete data.mod;
	}
	try {
		Dex.formats.getRuleTable(buildFormat(formatDex(loaded, data as FormatData), formatData(loaded, data as FormatData, '' as ID)));
	} catch (e: any) {
		throw new Chat.ErrorMessage(`That format is invalid: ${e.message}`);
	}
	return data as FormatData;
}

function randbatsSet(loaded: LoadedDex, speciesid: ID, input: unknown) {
	let set: PokemonSet | undefined;
	try {
		set = isObject(input) && typeof input.species === 'string' ? Teams.unpack(Teams.pack([input as PokemonSet]), loaded.dex)?.[0] : undefined;
	} catch {}
	if (!set) throw new Chat.ErrorMessage(`That is not a valid set.`);
	const species = loaded.dex.species.get(set.species);
	if (species.id !== speciesid && toID(species.baseSpecies) !== speciesid) {
		throw new Chat.ErrorMessage(`${species.name || set.species}'s set can't be one of ${loaded.dex.species.get(speciesid).name}'s.`);
	}
	if (Number.isInteger((input as AnyObject).level) && (input as AnyObject).level > 0) set.level = (input as AnyObject).level;
	return set;
}

export const putRandbats = mutation(async (loaded: LoadedDex, gameType: string, changes: unknown) => {
	if (!RANDBATS_GAME_TYPES.includes(gameType as RandbatsGameType)) {
		throw new Chat.ErrorMessage(`"${gameType}" is not a valid game type. Valid game types: ${RANDBATS_GAME_TYPES.join(', ')}.`);
	}
	if (!isObject(changes)) throw new Chat.ErrorMessage(`Those are not valid random sets.`);
	const type = gameType as RandbatsGameType;
	const { randbats } = loaded;
	const own = new Map(randbats[type]);
	for (const [key, input] of Object.entries(changes)) {
		const speciesid = toID(key);
		if (!loaded.dex.species.get(speciesid).exists) throw new Chat.ErrorMessage(`The Pokemon "${key}" does not exist in ${loaded.row.name}.`);
		if (input === null) {
			own.delete(speciesid);
		} else if (!Array.isArray(input) || input.length > MAX_RANDBATS_SETS) {
			throw new Chat.ErrorMessage(`A Pokemon can have at most ${MAX_RANDBATS_SETS} random sets.`);
		} else {
			own.set(speciesid, Files.canonical(input.map(set => randbatsSet(loaded, speciesid, set))));
		}
	}
	const size = randbatsSize({ ...randbats, [type]: own });
	if (loaded.row.level === 'normal' && size > randbatsSize(randbats)) {
		checkStorage(loaded.row, dataUsed(loaded.row.ownerid) - randbatsSize(randbats) + size);
	}
	stage(loaded.row.dexid).randbats[type] = own;
	note(loaded.row.dexid, `edit ${type} random sets`);
	return save(loaded);
});

export const putFormat = mutation(async (loaded: LoadedDex, input: AnyObject) => {
	if (typeof input.name !== 'string') throw new Chat.ErrorMessage(`A format needs a name.`);
	const named = [...loaded.formats].find(([, data]) => toID(data.name) === toID(input.name))?.[0];
	const oldid = typeof input.id === 'string' && loaded.formats.has(toID(input.id)) ? toID(input.id) : named;
	if (named && named !== oldid) throw new Chat.ErrorMessage(`${loaded.row.name} already has a format called ${input.name}.`);
	if (toID(input.name) === toID(LOCKED_FORMAT) || oldid === formatID(loaded.row, LOCKED_FORMAT)) {
		throw new Chat.ErrorMessage(`The ${LOCKED_FORMAT} format can't be changed.`);
	}
	const old = oldid && loaded.formats.get(oldid);
	if (loaded.row.level !== 'official' && toID(`${loaded.row.name}${input.name}`).length > 40) {
		throw new Chat.ErrorMessage(`The dex and format names together must be at most 40 letters and numbers long.`);
	}
	const data = validateFormat(loaded, input, old || undefined);
	const added = Buffer.byteLength(JSON.stringify(data)) - (old ? Buffer.byteLength(JSON.stringify(old)) : 0);
	if (loaded.row.level === 'normal' && added > 0) {
		checkStorage(loaded.row, dataUsed(loaded.row.ownerid) + added);
	}
	const formatid = formatID(loaded.row, data.name);
	checkFormats(loaded, loaded.row, [data.name]);
	const { formats } = stage(loaded.row.dexid);
	if (oldid) formats.delete(oldid);
	formats.set(formatid, Files.canonical(data));
	note(loaded.row.dexid, `edit format ${data.name}`);
	return { loaded: await save(loaded), formatid };
});

export const deleteFormat = mutation(async (loaded: LoadedDex, name: string) => {
	const formatid = loaded.formats.has(toID(name)) ? toID(name) :
		[...loaded.formats].find(([, data]) => toID(data.name) === toID(name))?.[0] || toID(name);
	if (!loaded.formats.has(formatid)) throw new Chat.ErrorMessage(`${loaded.row.name} has no format called "${name}".`);
	if (formatid === formatID(loaded.row, LOCKED_FORMAT)) {
		throw new Chat.ErrorMessage(`The ${LOCKED_FORMAT} format can't be deleted.`);
	}
	stage(loaded.row.dexid).formats.delete(formatid);
	note(loaded.row.dexid, `delete format ${loaded.formats.get(formatid)!.name}`);
	return save(loaded);
});

const watching = new WeakMap<Connection, Set<ID>>();

export function watch(connection: Connection, dexid: ID) {
	if (!watching.has(connection)) watching.set(connection, new Set());
	watching.get(connection)!.add(dexid);
}

function announce(previous: Map<ID, LoadedDex>) {
	const changed = [...new Set([...previous.keys(), ...dexes.keys()])].filter(id => previous.get(id) !== dexes.get(id));
	if (!changed.length) return;
	for (const user of Users.users.values()) {
		for (const connection of user.connections) {
			const ids = changed.filter(id => watching.get(connection)?.has(id));
			if (ids.length) connection.send(`|queryresponse|dexchanged|${JSON.stringify(ids)}`);
		}
	}
}

function mutation<T extends (...args: any[]) => Promise<any>>(action: T): T {
	return (async (...args: Parameters<T>) => {
		const active = mutations.getStore();
		if (active) {
			active.depth++;
			try {
				return await action(...args);
			} finally {
				active.depth--;
			}
		}
		const next = writing.catch(() => {}).then(async () => {
			const previous = new Map(dexes);
			for (const loaded of previous.values()) buildDex(loaded.data, Dex);
			const [user] = args;
			const context = {
				dexes: new Map(previous), stored: new Map<ID, Stored | null>(), notes: new Map<ID, [number, string][]>(),
				author: user instanceof Users.User ? `${user.name} <${user.id}>` : `Pokemon Showdown <server>`, depth: 1,
				snapshots: [] as LoadedDex[],
			};
			try {
				const current = args.map(arg => {
					if (!arg?.row?.dexid || !arg.entries || !arg.dex) return arg;
					const loaded = currentDexes().get(arg.row.dexid);
					if (!loaded) throw new Chat.ErrorMessage(`That dex no longer exists.`);
					return loaded;
				}) as Parameters<T>;
				const result = await mutations.run(context, () => action(...current));
				await mutations.run(context, () => Files.commit([...context.stored.keys()].map(dexid => {
					const notes = context.notes.get(dexid) || [];
					const depth = Math.min(...notes.map(([each]) => each));
					return {
						before: previous.get(dexid), after: context.dexes.get(dexid),
						message: [...new Set(notes.filter(([each]) => each === depth).map(([, text]) => text))].join(', ') || 'edit',
					};
				}), context.author));
				for (const [id, loaded] of previous) {
					if (context.dexes.get(id) === loaded) releaseDex(loaded.dex);
					else unregister(loaded);
				}
				dexes.clear();
				for (const [id, loaded] of context.dexes) {
					dexes.set(id, loaded);
					if (previous.get(id) !== loaded) register(loaded);
				}
				pruneBases();
				announce(previous);
				for (const loaded of context.snapshots) {
					void saveSnapshots(loaded).catch(err => Monitor.crashlog(err, 'A dex snapshot'));
				}
				return result;
			} catch (err) {
				for (const loaded of context.dexes.values()) {
					if (previous.get(loaded.row.dexid) !== loaded) releaseEngines(loaded);
					releaseDex(loaded.dex);
				}
				pruneBases();
				throw err;
			}
		});
		writing = next;
		return next;
	}) as T;
}

export const transaction = mutation(async <T>(user: User | null, action: () => Promise<T>) => action());

export const setCredits = mutation(async (
	user: User, loaded: LoadedDex, uploadid: string, credits: { account?: string, name: string }[]
) => {
	const upload = loaded.uploads.get(uploadid);
	if (!upload) throw new Chat.ErrorMessage(`That sprite no longer exists.`);
	stage(loaded.row.dexid).uploads.set(uploadid, { ...upload, credits: Files.canonical(credits) });
	note(loaded.row.dexid, `credit ${upload.path}`);
	return save(loaded);
});
