import { AsyncLocalStorage } from 'async_hooks';
import * as crypto from 'crypto';
import * as zlib from 'zlib';
import { FS, Utils } from '../../lib';
import { SQL, PGDatabase } from '../../lib/database';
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
import { Replays } from '../replays';
import {
	copySpecies, linkEvolutions, resolveEntries, resolveSpecies, TIER_FIELDS, validateEntry, validateName,
	type Origin, type Original, type SpeciesEntry,
} from './species';
import {
	composeEffect, describeEffect, describeText, EDITABLE, EFFECT_NAMES, GETTERS, lookupTables, resolveEdits,
	validateEffect, type EffectEntry,
} from './effects';
import { composeType, resolveTypes, validateType, type TypeEntry } from './types';

export type Effects = { [table in EffectTable]: Map<ID, EffectEntry> } & { TypeChart: Map<ID, TypeEntry> };
export type Table = 'Pokedex' | EffectTable | 'TypeChart';
export type Visibility = 'public' | 'private';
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
	official: boolean;
	unlimited: boolean;
	visibility: Visibility;
	password?: string | null;
	description: string;
	effectlists: { [table in ListTable]?: { added?: ID[], removed?: ID[] } };
	created: number;
	updated: number;
}

export type ListTable = 'Moves' | 'Abilities' | 'Items';
export const LIST_TABLES: ListTable[] = ['Moves', 'Abilities', 'Items'];

export interface LoadedDex {
	row: DexRow;
	editors: Map<string, string>;
	entries: Map<ID, SpeciesEntry>;
	formats: Map<ID, FormatData>;
	effects: Effects;
	uploads: Map<string, sprites.Upload>;
	stale: string[];
	data: DexLayer;
	dex: ModdedDex;
	randbats: Randbats;
	world?: AnyObject;
}

const LOCKED_FORMAT = 'Custom Game';
export const MAX_SPRITE_STORAGE = 10 * 1024 * 1024;
export const MAX_DATA_STORAGE = 1024 * 1024;
export const MAX_DEPTH = 8;
const MAX_PARENTS = 8;
export const MAX_EDITORS = 8;
export const MAX_DESCRIPTION = 512;
export const MAX_RANDBATS_SETS = 200;
export const RANDBATS_GAME_TYPES: RandbatsGameType[] = ['singles', 'doubles'];
export const VISIBILITIES = ['public', 'private'];
const MAX_SEARCH_RESULTS = 50;
const MAX_POPULAR_FORMATS = 200;
const POPULAR_DAYS = 14;
const POPULAR_CACHE_TIME = 60 * 1000;

const GAME_TYPES = ['singles', 'doubles', 'triples', 'multi', 'freeforall'];
const FORMAT_LISTS = ['ruleset', 'banlist', 'unbanlist', 'restricted'];
const FORMAT_FLAGS = ['bestOfDefault', 'teraPreviewDefault', 'itemClauseDefault', 'debug'];
const TIER_VIEWS = ['singles', 'natdex', 'doubles', 'vgc', 'lc', 'dexorder'];
const TIER_TAGS: { [view: string]: string[] } = {
	singles: ['ag', 'uber', 'ou', 'uubl', 'uu', 'rubl', 'ru', 'nubl', 'nu', 'publ', 'pu', 'zubl', 'zu', 'nfe'],
	natdex: ['ndag', 'nduber', 'ndou', 'nduubl', 'nduu', 'ndrubl', 'ndru', 'ndnfe', 'ndlc'],
	doubles: ['duber', 'dou', 'dbl', 'duu', 'dnu'],
};

export const dexes = new Map<ID, LoadedDex>();
const formatDexes = new Map<ID, ID>();
const savedSnapshots = new Set<string>();
const savedLayers = new Set<string>();
const PRUNE_AGE = 24 * 60 * 60 * 1000;
const refreshing = new Map<ID, Promise<LoadedDex | null>>();
const accounts = new Map<ID, string>();
const bases = new Map<string, ModdedDex>();
let db: PGDatabase | null = null;
let registeredOn: typeof Dex | null = null;
let loading: Promise<void> | null = null;
const mutations = new AsyncLocalStorage<{
	db: PGDatabase, snapshots: LoadedDex[], dexes: Map<ID, LoadedDex>, files: (() => Promise<void>)[],
}>();
let writing: Promise<unknown> = Promise.resolve();

function currentDexes() {
	return mutations.getStore()?.dexes || dexes;
}

export function database() {
	const active = mutations.getStore();
	if (active) return active.db;
	if (!Config.usepostgres) throw new Chat.ErrorMessage(`Dexes need a Postgres database.`);
	return (db ||= new PGDatabase(Config.usepostgres));
}

const formatID = (row: DexRow, name: string) => `${toID(row.name)}${toID(name)}${row.official ? '' : row.dexid}` as ID;
const tableName = (table: Table) => (
	table === 'Pokedex' ? 'Pokemon' : table === 'TypeChart' ? 'type' : EFFECT_NAMES[table]
);
const TABLES: Table[] = ['Pokedex', ...EFFECT_TABLES, 'TypeChart'];

export function entriesOf(loaded: Pick<LoadedDex, 'entries' | 'effects'>, table: Table): Map<ID, Entry> {
	return table === 'Pokedex' ? loaded.entries : loaded.effects[table];
}

const MULTIPLIERS = [1, 2, 0.5, 0];

function liveOriginal(table: Table, entry: Entry): AnyObject | null {
	const layer = entry.trackdex ? currentDexes().get(entry.trackdex)?.data : undefined;
	const id = entry.trackid!;
	const sprites = layer?.sprites?.[table]?.[id] || {};
	if (table === 'Pokedex') {
		const species = layer?.Pokedex[id];
		return species ? { species, learnset: layer!.Learnsets[id], tiers: layer!.FormatsData[id] || {}, sprites } : null;
	}
	if (table === 'TypeChart') {
		const type = layer?.TypeChart?.[id];
		if (!type) return null;
		const attacks: AnyObject = {};
		for (const [other, data] of Object.entries(layer!.TypeChart!)) {
			if (other !== id && data.damageTaken[entry.data.name] !== undefined) attacks[other] = MULTIPLIERS[data.damageTaken[entry.data.name]];
		}
		const damageTaken = Object.fromEntries(Object.entries(type.damageTaken).map(([key, code]) => [key, MULTIPLIERS[code]]));
		return { data: { name: entry.data.name, damageTaken, attacks, ...((type as AnyObject).isNonstandard === 'Past' ? { removed: true } : {}) }, sprites };
	}
	const edit = layer?.effects?.[table as EffectTable]?.[id];
	if (!edit) return null;
	const slots: EffectEntry['slots'] = {};
	for (const [path, edits] of Object.entries(edit.slots || {})) {
		slots[path] = Object.fromEntries(Object.entries(edits).map(([index, [from, to]]) => [index, { from, to, nth: 0 }]));
	}
	return { inheritsfrom: edit.inherit || null, data: edit.data, slots, events: edit.events || {}, sprites };
}

function originalData(table: Table, entry: Entry) {
	return entry.trackid ? entry.pinned || liveOriginal(table, entry) : null;
}

export function originalOf(entry: SpeciesEntry): Original | null {
	const original = originalData('Pokedex', entry);
	return original && { species: original.species, learnset: original.learnset, tiers: original.tiers };
}

function originalEffect(table: Table, entry: Entry): Entry | null {
	const original = originalData(table, entry);
	return original && { ...entry, ...original } as Entry;
}

export function effectiveOf(table: Table, entry: Entry): Entry | null {
	if (!entry.trackid) return entry;
	if (table === 'Pokedex') {
		const original = originalData(table, entry);
		return original && { ...entry, sprites: { ...original.sprites, ...entry.sprites } };
	}
	const original = originalEffect(table, entry);
	if (!original) return null;
	if (table === 'TypeChart') return composeType(original as TypeEntry, entry as TypeEntry);
	return composeEffect(original as EffectEntry, entry as EffectEntry);
}

function spritesOf(table: Table, entry: Entry) {
	return (effectiveOf(table, entry) || entry).sprites;
}

export function isEdited(table: Table, entry: Entry) {
	const { name, num, ...data } = entry.data;
	if (Object.values(data).some(value => !isObject(value) || Object.keys(value).length)) return true;
	if (Object.keys(entry.sprites).length) return true;
	if (table === 'Pokedex') return !!Object.keys((entry as SpeciesEntry).learnset).length;
	return !!Object.keys((entry as EffectEntry).slots).length || !!Object.keys((entry as EffectEntry).events).length;
}

function cleared(table: Table, entry: Entry): Entry {
	const data: AnyObject = { name: entry.data.name, ...(entry.data.num !== undefined ? { num: entry.data.num } : {}) };
	if (table === 'Pokedex') return { ...entry, data, learnset: {}, sprites: {} } as SpeciesEntry;
	if (table === 'TypeChart') return { ...entry, data: { ...data, damageTaken: {}, attacks: {} }, sprites: {} } as TypeEntry;
	return { ...entry, data, slots: {}, events: {}, sprites: {} } as EffectEntry;
}

const followsCache = new WeakMap<object, Set<ID>>();

function followsOf(loaded: Pick<LoadedDex, 'entries' | 'effects'>) {
	let follows = followsCache.get(loaded);
	if (follows) return follows;
	follows = new Set();
	for (const table of TABLES) {
		for (const entry of entriesOf(loaded, table).values()) {
			if (entry.trackdex && !entry.pinned) follows.add(entry.trackdex);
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
		if (!parent) throw new Chat.ErrorMessage(`${row.name}'s world has a dex that isn't loaded.`);
		return parent;
	});
}

function baseKey(row: DexRow) {
	return `${row.mod}:${row.parents.map(dexid => currentDexes().get(dexid)?.data.hash).join(',')}`;
}

export function baseOf(row: DexRow): ModdedDex {
	const parents = parentLayers(row);
	if (!parents.length) return fusedEngine(Dex, row.mod);
	if (parents.length === 1 && parents[0].row.mod === row.mod) return parents[0].dex;
	const key = baseKey(row);
	if (!bases.has(key)) bases.set(key, buildBase({ mod: row.mod, parents: parents.map(parent => parent.data.hash) }, Dex));
	return bases.get(key)!;
}

function pruneBases() {
	const used = new Set([...currentDexes().values()].map(loaded => baseKey(loaded.row)));
	for (const [key, base] of bases) {
		if (used.has(key)) continue;
		releaseDex(base);
		bases.delete(key);
	}
}

export function baseName(row: DexRow) {
	if (!row.parents.length) return row.mod;
	const parents = row.parents.map(dexid => currentDexes().get(dexid));
	const names = parents.map((parent, i) => parent?.row.name || row.parents[i]).join(' + ');
	return parents.every(parent => parent?.row.mod === row.mod) ? names : `${names} (on ${row.mod})`;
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

function layerSize(data: DexLayer, base: ModdedDex) {
	const known: AnyObject = {};
	const tables = { Pokedex: data.Pokedex, Learnsets: data.Learnsets, FormatsData: data.FormatsData, ...data.effects };
	for (const [table, entries] of Object.entries(tables)) {
		for (const id in entries) {
			const entry = (base.data as AnyObject)[table][id];
			if (entry) (known[table] ||= {})[id] = entry;
		}
	}
	return zlib.zstdCompressSync(JSON.stringify(data), {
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
		throw new Chat.ErrorMessage(`That would use ${megabytes(used)} of ${row.ownername}'s ${megabytes(MAX_DATA_STORAGE)} dex data storage. Remove dexes or edits they don't need first.`);
	}
}

function ownedDexes(account: string) {
	return [...currentDexes().values()].filter(loaded => (
		loaded.row.ownerid === account && !loaded.row.official && !loaded.row.unlimited
	));
}

export function dataUsed(account: string, except?: ID) {
	return ownedDexes(account).filter(loaded => loaded.row.dexid !== except)
		.reduce((total, loaded) => total + dataSize(loaded), 0);
}

export function spritesUsed(account: string, adding?: { sha: string, bytes: number }) {
	const sizes = new Map<string, number>();
	const owned = ownedDexes(account);
	for (const loaded of owned) {
		for (const image of loaded.uploads.values()) {
			if (owned.some(dex => dex.row.dexid === image.dexid)) sizes.set(image.sha, image.bytes);
		}
	}
	if (adding) sizes.set(adding.sha, adding.bytes);
	return [...sizes.values()].reduce((total, bytes) => total + bytes, 0);
}

export function load() {
	return (loading ||= (async () => {
		if (!Config.usepostgres) return;
		const rows = await database().query<DexRow>(SQL`SELECT * FROM dexes`);
		for (const row of rows) {
			if (!currentDexes().has(row.dexid)) await refresh(row.dexid);
		}
		setInterval(() => {
			if (registeredOn !== Dex) reregister();
		}, 5 * 1000).unref();
		await saveWorlds();
		const pruning = () => void prune().catch(err => Monitor.crashlog(err, 'Pruning dex snapshots'));
		setInterval(pruning, PRUNE_AGE).unref();
		pruning();
	})());
}

function reregister() {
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

export function laddered(loaded: LoadedDex, data: FormatData) {
	return loaded.row.visibility === 'public' && !data.debug;
}

function formatData(loaded: LoadedDex, data: FormatData, formatid: ID): FormatData {
	return {
		...data, id: formatid, name: `[${loaded.row.name}] ${data.name}`,
		searchShow: laddered(loaded, data), challengeShow: true, tournamentShow: true,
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
		const champions = Object.keys(Dex.dexes).filter(id => id.startsWith('champions') && builtOn(id) &&
			Dex.mod(Dex.mod(id).includeData().parentMod!).currentMod === own);
		formatModsCache.set(own, [
			'', ...new Set([...champions, ...[...used].filter(builtOn)]),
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

function register(loaded: LoadedDex) {
	for (const [formatid, data] of loaded.formats) {
		Dex.formats.rulesetCache.set(formatid, buildFormat(formatDex(loaded, data), formatData(loaded, data, formatid)));
		formatDexes.set(formatid, loaded.row.dexid);
	}
}

function unregister(loaded: LoadedDex) {
	for (const formatid of loaded.formats.keys()) {
		Dex.formats.rulesetCache.delete(formatid);
		formatDexes.delete(formatid);
	}
	releaseEngines(loaded);
	releaseDex(loaded.dex);
}

const noEffects = (): Effects => ({
	Moves: new Map(), Abilities: new Map(), Items: new Map(), Conditions: new Map(), TypeChart: new Map(),
});

function effectiveEffects(effects: Effects, gone: (entry: Entry) => void = () => {}) {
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

function compile(
	row: DexRow, entries: Map<ID, SpeciesEntry>, effects: Effects, stale?: string[], limit = true
): DexLayer {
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
		if (!entry.trackid) continue;
		const original = originalOf(entry);
		if (original) originals.set(id, original);
		else fail(`${entry.data.name}'s original can't be found.`, () => listed.delete(id));
	}
	const shown = effectiveEffects(effects, entry => fail(`${entry.data.name}'s original can't be found.`, () => {}));
	const custom = sorted(listed).map(([id]) => id).filter(id => !base.data.Pokedex[id]);
	const resolved = resolveEntries(base, sorted(listed).map(([, entry]) => entry), originals);
	for (const id of originals.keys()) {
		const learnset: AnyObject = resolved.Learnsets[id]?.learnset || {};
		for (const move of Object.keys(learnset)) {
			if (base.data.Moves[move] || shown.Moves.has(move as ID)) continue;
			delete learnset[move];
			problems.push(`${resolved.Pokedex[id].name} learns ${move}, which isn't in this dex.`);
		}
	}
	const TypeChart = resolveTypes(base, sorted(shown.TypeChart).map(([, entry]) => entry));
	const lookup = lookupTables(base, resolved.Pokedex, shown);
	const edits: NonNullable<DexLayer['effects']> = {};
	for (const table of EFFECT_TABLES) {
		for (const [id, entry] of sorted(shown[table])) {
			(edits[table] ||= {})[id] = resolveEdits(base, entry, lookup, problems);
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
	for (let dropped = true; dropped;) {
		dropped = false;
		for (const [id, species] of Object.entries(resolved.Pokedex)) {
			const missing = species.types?.find(type => type !== '???' && !TypeChart[toID(type)] &&
				!base.data.TypeChart[toID(type)] && !base.data.Pokedex[id]?.types.includes(type));
			const baseSpecies = species.baseSpecies || '';
			if (!species.types) {
				fail(`${species.name || id} no longer has what a Pokemon needs.`, drop(id));
			} else if (missing) {
				fail(`${species.name} is ${missing} type, which isn't in this dex.`, drop(id));
			} else if (baseSpecies && !exists(baseSpecies)) {
				fail(`${species.name} is a forme of ${baseSpecies}, which isn't in this dex.`, drop(id));
			} else {
				continue;
			}
			dropped = true;
		}
	}
	for (const species of Object.values(resolved.Pokedex) as AnyObject[]) {
		if (species.otherFormes) species.otherFormes = species.otherFormes.filter(exists);
		if (species.formeOrder) species.formeOrder = species.formeOrder.filter(exists);
	}
	for (const [id, edit] of Object.entries(edits.Moves || {})) {
		const type = edit.data.type;
		if (type && type !== '???' && !TypeChart[toID(type)] && !base.data.TypeChart[toID(type)]) {
			fail(`${edit.data.name || 'A move'} is ${type} type, which isn't in this dex.`, () => delete edits.Moves![id]);
		}
	}
	const parents = parentLayers(row).map(parent => parent.data);
	const species = parents.length ? [...new Set([
		...parents.flatMap(parent => parent.species).filter(id => !row.removed.includes(id as ID)), ...row.species, ...custom,
	])] : [...row.species, ...custom];
	const world = new Set<string>([...gameSpecies(Dex.mod(row.mod)), ...parents.flatMap(parent => parent.species)]);
	const evolutions = linkEvolutions(base, resolved.Pokedex, species, world, listed);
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
	for (const table of TABLES) {
		const from = table === 'Pokedex' ? listed : shown[table];
		for (const [id, entry] of sorted(from as Map<ID, Entry>)) {
			const kept = spritesOf(table, entry);
			if (Object.keys(kept).length) (images[table] ||= {})[id] = kept;
		}
	}
	const content = {
		mod: row.mod, ...(parents.length ? { parents: parents.map(parent => parent.hash) } : {}), species, ...resolved,
		...(Object.keys(evolutions).length ? { evolutions } : {}),
		...(Object.keys(TypeChart).length ? { TypeChart } : {}),
		...(Object.keys(edits).length ? { effects: edits } : {}),
		...(Object.keys(lists).length ? { lists } : {}),
		...(Object.keys(images).length ? { sprites: images } : {}),
	};
	const hash = crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 20);
	const data = { hash, ...content };
	const old = currentDexes().get(row.dexid);
	if (limit && !row.official && !row.unlimited && mutations.getStore()) {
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
		throw new Chat.ErrorMessage(`That doesn't work: ${e.message}`);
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

function make(
	row: DexRow, editors: Map<string, string>, entries: Map<ID, SpeciesEntry>, formats: Map<ID, FormatData>,
	effects: Effects, uploads: Map<string, sprites.Upload>, randbats: Randbats, limit = true
) {
	const stale: string[] = [];
	const data = compile(row, entries, effects, stale, limit);
	check(data);
	return { row, editors, entries, formats, effects, uploads, randbats, stale, data, dex: buildDex(data, Dex) };
}

const noRandbats = (): Randbats => ({ singles: new Map(), doubles: new Map() });

export function refresh(dexid: ID, cascade = false): Promise<LoadedDex | null> {
	const next = (refreshing.get(dexid) || Promise.resolve(null)).catch(() => null).then(async () => {
		const loaded = await reload(dexid, cascade);
		for (const other of [...currentDexes().values()]) {
			if (other.row.parents.includes(dexid) || followsOf(other).has(dexid)) await refresh(other.row.dexid, true);
		}
		return loaded;
	});
	refreshing.set(dexid, next);
	return next;
}

async function reload(dexid: ID, cascade = false) {
	const [[row], editors, entries, formats, effectRows, parents, randbatsRows] = await Promise.all([
		database().query<DexRow>(SQL`SELECT * FROM dexes WHERE dexid = ${dexid}`),
		database().query<{ accountid: string, name: string }>(SQL`SELECT * FROM dex_editors WHERE dexid = ${dexid}`),
		database().query<SpeciesEntry>(SQL`SELECT * FROM dex_species WHERE dexid = ${dexid}`),
		database().query<{ formatid: ID, data: FormatData }>(SQL`SELECT * FROM dex_formats WHERE dexid = ${dexid}`),
		database().query<EffectEntry>(SQL`SELECT * FROM dex_effects WHERE dexid = ${dexid}`),
		database().query<{ parentid: ID }>(SQL`SELECT parentid FROM dex_parents WHERE dexid = ${dexid} ORDER BY position`),
		database().query<{ gametype: RandbatsGameType, speciesid: ID, sets: PokemonSet[] }>(
			SQL`SELECT gametype, speciesid, sets FROM dex_randbats WHERE dexid = ${dexid}`
		),
	]);
	if (row) row.parents = parents.map(parent => parent.parentid);
	for (const entry of [...entries, ...effectRows] as (Entry & { origindex?: ID | null })[]) {
		if (entry.origin) entry.origin.dexid = entry.origindex || null;
		delete entry.origindex;
	}
	for (const parent of row?.parents || []) {
		if (!currentDexes().has(parent)) await refresh(parent);
	}
	const effects = noEffects();
	for (const entry of effectRows) effects[entry.effecttable]?.set(entry.effectid, entry);
	const rows = { entries: new Map(entries.map(entry => [entry.speciesid, entry])), effects };
	for (const source of row ? followsOf(rows) : []) {
		if (!currentDexes().has(source)) await refresh(source);
	}
	const uploads = await sprites.getUploads([...new Set(TABLES.flatMap(table => (
		[...entriesOf(rows, table).values()].flatMap(entry => Object.values(spritesOf(table, entry)))
	)).filter(Boolean))]);
	if (registeredOn !== Dex) reregister();
	const randbats = noRandbats();
	for (const { gametype, speciesid, sets } of randbatsRows) randbats[gametype]?.set(speciesid, sets);
	const loaded = row ? make(
		{ ...row, created: Number(row.created), updated: Number(row.updated) },
		new Map(editors.map(editor => [editor.accountid, editor.name])),
		rows.entries, new Map(formats.map(format => [formatID(row, format.data.name), format.data])), effects, uploads, randbats, !cascade,
	) : null;
	if (loaded) {
		const from = Dex.formats.get(`gen${loaded.dex.gen}customgame`);
		loaded.formats.set(formatID(loaded.row, LOCKED_FORMAT), {
			name: LOCKED_FORMAT, from: from.id, gameType: from.gameType, ruleset: [...from.ruleset], debug: true,
		} as FormatData);
	}
	const old = currentDexes().get(dexid);
	if (old) {
		if (mutations.getStore()) releaseDex(old.dex);
		else unregister(old);
	}
	if (loaded) {
		currentDexes().set(dexid, loaded);
		if (!mutations.getStore()) register(loaded);
		if (loaded.row.official) {
			const active = mutations.getStore();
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
	return currentDexes().get(id) || [...currentDexes().values()].find(loaded => loaded.row.official && toID(loaded.row.name) === id);
}

const genDexes = new Map<ID, LoadedDex>();

export function viewDex(name: string) {
	const id = toID(name);
	if (!isWorld(id)) return findDex(name);
	if (!genDexes.has(id)) {
		const row: DexRow = {
			dexid: id, ownerid: '', ownername: '', name: `Gen ${id.slice(3)}`, mod: id,
			species: gameSpecies(Dex.mod(id)), removed: [], parents: [], official: true, unlimited: false,
			visibility: 'public', description: '', effectlists: {}, created: 0, updated: 0,
		};
		const formats = new Map(Dex.formats.all().filter(format => format.effectType === 'Format' && format.id.startsWith(id)).map(format => [format.id, {
			name: format.name.replace(/^\[[^\]]*\] /, ''), gameType: format.gameType,
			ruleset: format.ruleset, banlist: format.banlist,
			unbanlist: format.unbanlist, restricted: format.restricted,
		} as FormatData]));
		const loaded: LoadedDex = make(row, new Map(), new Map(), formats, noEffects(), new Map(), noRandbats());
		const tables = worldTables(id);
		if (tables) {
			const next = id === 'gen9' ? null : viewDex(`gen${Number(id.slice(3)) + 1}`)!;
			const world = { ...tables, ...(next?.world ? { world: next.world.hash, worldid: next.row.dexid } : {}) };
			const hash = crypto.createHash('sha256').update(loaded.data.hash + JSON.stringify(world)).digest('hex').slice(0, 20);
			loaded.world = { hash, ...world };
		}
		genDexes.set(id, loaded);
	}
	return genDexes.get(id);
}

function worldTables(id: ID) {
	try {
		return JSON.parse(FS(`${Config.dextablespath || '../../play.pokemonshowdown.com/data/tables'}/${id}.json`).readSync());
	} catch {
		return null;
	}
}

export function worlds() {
	const hashes: { [dexid: string]: string } = {};
	for (let gen = 9; gen >= 1; gen--) {
		const loaded = viewDex(`gen${gen}`)!;
		if (loaded.world) hashes[loaded.row.dexid] = loaded.world.hash;
	}
	return hashes;
}

async function saveWorlds() {
	for (let gen = 9; gen >= 1; gen--) {
		const loaded = viewDex(`gen${gen}`)!;
		if (!loaded.world) continue;
		await saveSnapshots(loaded);
		for (const hash of new Set<string>(Object.values(loaded.world.parts))) {
			if (savedSnapshots.has(hash)) continue;
			const data = worldTables(hash as ID);
			if (!data) continue;
			await database().query(SQL`INSERT INTO dex_snapshots (${{
				hash, dexid: loaded.row.dexid, data: JSON.stringify(data), created: Date.now(),
			}}) ON CONFLICT (hash) DO NOTHING`);
			await writeSnapshot(hash, data);
			savedSnapshots.add(hash);
		}
	}
}

function formatOwner(formatid: ID) {
	const dexid = formatDexes.get(formatid);
	if (dexid) return currentDexes().get(dexid);
	const format = Dex.formats.get(formatid);
	return format.exists && /^gen[1-9]/.test(format.id) ? viewDex(format.id.slice(0, 4)) : undefined;
}

export function getDex(name: string) {
	const loaded = findDex(name);
	if (!loaded) throw new Chat.ErrorMessage(`There's no dex called "${name}".`);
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
	const world = baseOf(loaded.row);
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
	const isBanned = (kind: string, effect: { id: ID, isNonstandard?: string | null }) =>
		!effect.isNonstandard || ruleTable.has(`-${kind}:${effect.id}`);
	const set = {
		name: 'Set', species: 'Pikachu', moves: [], ability: '', item: '', evs: {}, ivs: {}, level: 100, nature: '',
	} as unknown as PokemonSet;
	for (const species of dex.species.all()) {
		if (!species.exists || species.isCosmeticForme || unbuildableForme(species)) continue;
		if (!genDexes.has(loaded.row.dexid) && !inDex.has(species.id) && world.data.Pokedex[species.id]) continue;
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
	set.name = 'Set';
	set.species = 'Pikachu';
	for (const move of dex.moves.all()) {
		if (!move.exists || removed('Moves', move.id) || legal.move.includes(move.id) || banned.move.includes(move.id)) continue;
		if (!validator.checkMove(set, move, {})) legal.move.push(move.id);
		else if (isBanned('move', move)) banned.move.push(move.id);
	}
	for (const ability of dex.abilities.all()) {
		if (!ability.exists || removed('Abilities', ability.id)) continue;
		if (!validator.checkAbility(set, ability, {})) legal.ability.push(ability.id);
		else if (isBanned('ability', ability)) banned.ability.push(ability.id);
	}
	for (const item of dex.items.all()) {
		if (!item.exists || !item.id || removed('Items', item.id)) continue;
		if (!validator.checkItem(set, item, {})) legal.item.push(item.id);
		else if (isBanned('item', item)) banned.item.push(item.id);
	}
	const bans: {
		tags: { [tagid: string]: { state: string, source?: string } },
		other: { name: string, state: string, desc?: string, source?: string }[],
	} = { tags: {}, other: [] };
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

export function battleData(formatid: string) {
	const loaded = currentDexes().get(formatDexes.get(toID(formatid))!);
	const data = loaded?.formats.get(toID(formatid));
	if (!loaded || !data) return undefined;
	for (const layer of ancestorsOf(loaded)) saveLayer(layer.row.dexid, layer.data);
	const mod = modOf(loaded, data.mod);
	const sets = data.team === 'random' ? randbatsFile(loaded, data.gameType === 'doubles' ? 'doubles' : 'singles') : '';
	return {
		hash: loaded.data.hash, format: { ...formatData(loaded, data, toID(formatid)), ...(sets ? { sets } : {}) },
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
	saveLayer(loaded.row.dexid, { hash, sets });
	return hash;
}

export function hiddenFormat(formatid: string) {
	return currentDexes().get(formatDexes.get(toID(formatid))!)?.row.visibility === 'private';
}

function saveLayer(dexid: ID, data: { hash: string, sets?: PokemonSet[] }) {
	if (savedLayers.has(data.hash)) return;
	const path = FS(`${Config.dexdatapath || 'dex-data'}/${data.hash}.json`);
	if (!path.existsSync()) {
		path.parentDir().mkdirpSync();
		path.writeSync(JSON.stringify(data));
	}
	savedLayers.add(data.hash);
	void database().query(SQL`INSERT INTO dex_layers (${{
		hash: data.hash, dexid, data: JSON.stringify(data), created: Date.now(),
	}}) ON CONFLICT (hash) DO NOTHING`).catch(err => Monitor.crashlog(err, 'Saving a dex version'));
}

function usedSprites(loaded: LoadedDex, entrySprites: { [kind: string]: string }) {
	return Object.fromEntries(Object.entries(entrySprites).filter(([, uploadid]) => loaded.uploads.has(uploadid)));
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

export function clientData(loaded: LoadedDex) {
	const speciesSprites: { [speciesid: string]: { [kind: string]: string } } = {};
	const images: { [uploadid: string]: AnyObject } = {};
	for (const image of loaded.uploads.values()) {
		images[image.uploadid] = {
			file: `${image.sha}.${image.format}`, width: image.width, height: image.height,
			uploader: image.uploadername, dex: currentDexes().get(image.dexid!)?.row.name || image.dexname, ...(image.artist ? { artist: image.artist } : {}), ...image.display, pixelated: true,
		};
	}
	const origins: { [speciesid: string]: string } = {};
	for (const entry of loaded.entries.values()) {
		if (entry.origin) origins[entry.speciesid] = originName(entry.origin);
		for (const [key, uploadid] of Object.entries(usedSprites(loaded, spritesOf('Pokedex', entry)))) {
			const [speciesid, kind] = key.includes(':') ? key.split(':') : [entry.speciesid, key];
			(speciesSprites[speciesid] ||= {})[kind] = uploadid;
		}
	}
	const { hash, mod, parents, species, Pokedex, Learnsets, FormatsData, evolutions } = loaded.data;
	const { TypeChart: engineTypes, ...effects } = engineData(mod);
	const TypeChart = engineTypes || loaded.data.TypeChart ? { ...engineTypes, ...loaded.data.TypeChart } : undefined;
	const itemSprites: { [itemid: string]: string } = {};
	for (const table of EFFECT_TABLES) {
		for (const [id, entry] of loaded.effects[table]) {
			const effect = JSON.parse(JSON.stringify(loaded.dex.data[table][id]));
			const edit = loaded.data.effects![table]![id];
			(effects[table] ||= {})[id] = { ...effect, ...describeText(baseOf(loaded.row), table, edit, id) };
			const uploadid = usedSprites(loaded, spritesOf(table, entry)).item;
			if (uploadid) itemSprites[id] = uploadid;
		}
	}
	const typeSprites: { [typeid: string]: string } = {};
	for (const [id, entry] of loaded.effects.TypeChart) {
		const uploadid = usedSprites(loaded, spritesOf('TypeChart', entry)).type;
		if (uploadid) typeSprites[id] = uploadid;
	}
	return {
		...loaded.world, hash: loaded.world?.hash || hash,
		dexid: loaded.row.dexid, name: loaded.row.name, mod, ...(parents ? { parents } : {}), species,
		Pokedex, Learnsets, FormatsData, ...(evolutions ? { evolutions } : {}),
		sprites: speciesSprites, ...effects, ...(TypeChart ? { TypeChart } : {}),
		...(Object.keys(itemSprites).length ? { itemSprites } : {}),
		...(Object.keys(typeSprites).length ? { typeSprites } : {}),
		...(Object.keys(images).length ? { images } : {}),
		...(Object.keys(origins).length ? { origins } : {}),
	};
}

export function saveSnapshot(formatid: string) {
	return saveSnapshots(currentDexes().get(formatDexes.get(toID(formatid))!));
}

async function saveSnapshots(used?: LoadedDex) {
	for (const loaded of used ? ancestorsOf(used) : []) {
		if (savedSnapshots.has(loaded.world?.hash || loaded.data.hash)) continue;
		const data = clientData(loaded);
		await database().query(SQL`INSERT INTO dex_snapshots (${{
			hash: data.hash, dexid: data.dexid, data: JSON.stringify(data), created: Date.now(),
		}}) ON CONFLICT (hash) DO NOTHING`);
		await database().query(SQL`INSERT INTO dex_snapshot_sprites (hash, sha)
			SELECT DISTINCT dex_snapshots.hash, split_part(image.value->>'file', '.', 1)
			FROM dex_snapshots, jsonb_each(dex_snapshots.data->'images') AS image
			WHERE dex_snapshots.hash = ${data.hash} AND jsonb_typeof(dex_snapshots.data->'images') = 'object'
			ON CONFLICT DO NOTHING`);
		await writeSnapshot(data.hash, data);
		savedSnapshots.add(data.hash);
	}
}

const writingSnapshots = new Set<string>();

async function writeSnapshot(hash: string, data: AnyObject, folder = Config.dexsnapshotpath || 'dex-snapshots') {
	const path = FS(`${folder}/${hash}.json`);
	if (path.existsSync() || writingSnapshots.has(path.path)) return false;
	writingSnapshots.add(path.path);
	try {
		await path.parentDir().mkdirp();
		const text = JSON.stringify(data);
		await path.write(text);
		if (folder === (Config.dexsnapshotpath || 'dex-snapshots')) {
			zlib.brotliCompress(text, (err, compressed) => {
				if (err) return Monitor.crashlog(err, 'Compressing a dex snapshot');
				void FS(`${path.path}.br`).safeWrite(compressed).catch(e => Monitor.crashlog(e, 'Compressing a dex snapshot'));
			});
		}
	} finally {
		writingSnapshots.delete(path.path);
	}
	return true;
}

export async function rebuildFiles() {
	let written = 0;
	const hashes = await database().query<{ hash: string }>(SQL`SELECT hash FROM dex_snapshots`);
	for (const { hash } of hashes) {
		const row = await database().queryOne<{ data: AnyObject }>(SQL`SELECT data FROM dex_snapshots WHERE hash = ${hash}`);
		if (row && await writeSnapshot(hash, row.data)) written++;
	}
	const layers = await database().query<{ hash: string }>(SQL`SELECT hash FROM dex_layers`);
	for (const { hash } of layers) {
		const row = await database().queryOne<{ data: AnyObject }>(SQL`SELECT data FROM dex_layers WHERE hash = ${hash}`);
		if (row && await writeSnapshot(hash, row.data, Config.dexdatapath || 'dex-data')) written++;
	}
	return { snapshots: hashes.length + layers.length, written };
}

export async function prune(age = PRUNE_AGE) {
	if (!Config.usepostgres) return;
	const before = Date.now() - age;
	const current = [...currentDexes().values()].map(loaded => loaded.data.hash);
	const worldHashes = [...genDexes.values()].flatMap(loaded => (
		loaded.world ? [loaded.world.hash, ...Object.values(loaded.world.parts) as string[]] : []
	));
	const battles = [...Rooms.rooms.values()].map(room => (
		room.battle && room.log.log.find(line => line.startsWith('|dex|'))?.slice(5)
	));
	const replays = await (Replays.db as PGDatabase | null)?.query<{ hash: string }>(SQL`
		SELECT DISTINCT substring(log from '[|]dex[|]([0-9a-f]{20})') AS hash FROM replays WHERE log LIKE '%|dex|%'`) || [];
	const used = ['', ...current, ...worldHashes, ...battles, ...replays.map(replay => replay.hash)].filter(hash => typeof hash === 'string');
	const snapshots = await database().query<{ hash: string }>(SQL`WITH RECURSIVE kept AS (
		SELECT hash FROM dex_snapshots WHERE created > ${before} OR hash IN (${used})
		UNION SELECT parent.value FROM kept JOIN dex_snapshots USING (hash), jsonb_array_elements_text(
			CASE WHEN jsonb_typeof(dex_snapshots.data->'parents') = 'array' THEN dex_snapshots.data->'parents' ELSE '[]' END
		) AS parent
	) DELETE FROM dex_snapshots WHERE hash NOT IN (SELECT hash FROM kept) RETURNING hash`);
	for (const { hash } of snapshots) {
		savedSnapshots.delete(hash);
		await FS(`${Config.dexsnapshotpath || 'dex-snapshots'}/${hash}.json`).unlinkIfExists();
		await FS(`${Config.dexsnapshotpath || 'dex-snapshots'}/${hash}.json.br`).unlinkIfExists();
	}
	const layers = await database().query<{ hash: string }>(SQL`DELETE FROM dex_layers
		WHERE created <= ${before} AND hash NOT IN (${['', ...current]}) RETURNING hash`);
	for (const { hash } of layers) {
		savedLayers.delete(hash);
		await FS(`${Config.dexdatapath || 'dex-data'}/${hash}.json`).unlinkIfExists();
	}
	await sprites.prune(before);
	return { snapshots: snapshots.length, layers: layers.length };
}

export async function accountOf(user: User) {
	if (!user.registered) throw new Chat.ErrorMessage(`Log in with your Discord account to make or edit dexes.`);
	let account = accounts.get(user.id);
	if (!account) {
		const [result] = await LoginServer.request('discord/names', { userid: user.id });
		if (!result?.discordid) throw new Chat.ErrorMessage(`Dexes belong to Discord accounts, and yours isn't linked.`);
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
	return loaded.row.official || (!!account && (loaded.row.ownerid === account || loaded.editors.has(account)));
}

export function search(text: string, account: string | null) {
	const query = toID(text);
	if (!query) return [];
	return [...currentDexes().values()].filter(loaded => listed(loaded, account) && (
		[loaded.row.name, loaded.row.ownername, ...loaded.editors.values()].some(name => toID(name).includes(query)) ||
		[...loaded.formats.values()].some(data => toID(data.name).includes(query))
	)).slice(0, MAX_SEARCH_RESULTS);
}

export function iconOf(layers: LoadedDex[], speciesid: ID) {
	for (const layer of layers) {
		const entry = layer.entries.get(speciesid);
		const upload = entry && layer.uploads.get(spritesOf('Pokedex', entry).icon);
		if (upload) return `${upload.sha}.${upload.format}`;
	}
	return undefined;
}

function battleDay() {
	return Math.floor(Date.now() / (24 * 60 * 60 * 1000));
}

let battleCounts: { day: number, time: number, rows: { formatid: ID, battles: number }[] } | null = null;

export async function countBattle(formatid: string) {
	if (!Config.usepostgres || formatid.includes('@@@') || hiddenFormat(formatid)) return;
	await database().query(SQL`INSERT INTO dex_battles (formatid, day, battles) VALUES (${toID(formatid)}, ${battleDay()}, 1)
		ON CONFLICT (formatid, day) DO UPDATE SET battles = dex_battles.battles + 1`);
}

export async function popularFormats(account: string | null) {
	const day = battleDay();
	if (!battleCounts || battleCounts.day !== day || Date.now() - battleCounts.time > POPULAR_CACHE_TIME) {
		if (battleCounts?.day !== day) await database().query(SQL`DELETE FROM dex_battles WHERE day <= ${day - POPULAR_DAYS}`);
		const rows = await database().query<{ formatid: ID, battles: string }>(SQL`SELECT formatid, SUM(battles) AS battles FROM dex_battles
			WHERE day > ${day - POPULAR_DAYS} GROUP BY formatid ORDER BY SUM(battles) DESC, formatid LIMIT ${MAX_POPULAR_FORMATS}`);
		battleCounts = { day, time: Date.now(), rows: rows.map(row => ({ formatid: row.formatid, battles: Number(row.battles) })) };
	}
	const found = [];
	for (const { formatid, battles } of battleCounts.rows) {
		const loaded = currentDexes().get(formatDexes.get(formatid)!);
		const data = loaded?.formats.get(formatid);
		const format = Dex.formats.get(formatid);
		if (loaded ? !data || !listed(loaded, account) : !format.exists || format.effectType !== 'Format') continue;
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
			if (!formatid.includes(query)) continue;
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
		throw new Chat.ErrorMessage(`A dex can be ${VISIBILITIES.join(' or ')}.`);
	}
	await database().query(SQL`UPDATE dexes SET visibility = ${visibility} WHERE dexid = ${loaded.row.dexid}`);
	if (visibility === 'private') {
		await database().query(SQL`UPDATE dexes SET password = ${Replays.generatePassword()}
			WHERE dexid = ${loaded.row.dexid} AND password IS NULL`);
	}
	return save(loaded);
});

export async function editable(user: User, name: string, ownerOnly = false) {
	const loaded = getDex(name);
	const account = await accountOf(user);
	if (loaded.row.ownerid !== account && (ownerOnly || !loaded.editors.has(account)) && !user.can('bypassall')) {
		throw new Chat.ErrorMessage(ownerOnly ? `Only the owner of ${loaded.row.name} can do that.` :
			`You can't edit ${loaded.row.name}.`);
	}
	return loaded;
}

function checkName(input: string, loaded?: LoadedDex) {
	const name = validateName(input, 'dex');
	if (toID(name).length > 20) throw new Chat.ErrorMessage(`Dex names can be at most 20 letters and numbers long.`);
	const other = [...currentDexes().values()].find(each => each.row.official && toID(each.row.name) === toID(name));
	if (other && other !== loaded) throw new Chat.ErrorMessage(`There's already an official dex called ${other.row.name}.`);
	if (Dex.dexes[toID(name)]) throw new Chat.ErrorMessage(`"${name}" is the name of a mod, so a dex can't use it.`);
	if (/^gen\d/.test(toID(name))) throw new Chat.ErrorMessage(`Dex names can't start with a generation, like "Gen 9".`);
	return name;
}

function checkFormats(loaded: LoadedDex, row: DexRow, names: string[]) {
	for (const name of names) {
		const formatid = formatID(row, name);
		const owner = formatDexes.get(formatid);
		if (owner ? owner !== loaded.row.dexid : Dex.formats.get(formatid).exists) {
			throw new Chat.ErrorMessage(`There's already a format called ${Dex.formats.get(formatid).name}.`);
		}
	}
}

function resolveBase(on: string, mod?: string, height = 0) {
	const parts = on.split('+').map(part => part.trim());
	const parents = parts.length > 1 || findDex(on) ? parts.map(getDex) : [];
	const modid = toID(mod) || (parents.length ? parents[0].row.mod : toID(on));
	const base = Dex.dexes[modid];
	if (!base || isBuiltDex(modid)) {
		throw new Chat.ErrorMessage(mod ? `"${mod}" isn't a mod a dex can run on.` :
			`"${on}" isn't a world. Try gen9, another mod's id, a dex's name, or dex names joined with +.`);
	}
	const otherGen = parents.find(parent => parent.dex.gen !== base.includeData().gen);
	if (otherGen) throw new Chat.ErrorMessage(`${otherGen.row.name} is a different generation from ${modid}.`);
	if (new Set(parents).size < parents.length) throw new Chat.ErrorMessage(`That has the same dex twice.`);
	if (parents.length > MAX_PARENTS) throw new Chat.ErrorMessage(`A world can join at most ${MAX_PARENTS} dexes.`);
	if (parents.some(parent => depthOf(parent) + 1 + height >= MAX_DEPTH)) {
		throw new Chat.ErrorMessage(`Dexes can only be each other's worlds ${MAX_DEPTH} deep.`);
	}
	const species = parents.length ? [] : gameSpecies(base);
	return { parents, modid, base, species };
}

function isWorld(id: string) {
	return /^gen[1-9]$/.test(id);
}

function gameSpecies(base: ModdedDex) {
	return base.includeData().species.all().filter(entry => entry.exists && entry.gen <= base.gen).map(entry => entry.id);
}

export function worldSpecies(loaded: LoadedDex) {
	const parents = parentsOf(loaded);
	return parents.length ? [...new Set(parents.flatMap(parent => parent.data.species))] : gameSpecies(Dex.mod(loaded.row.mod));
}

async function writeParents(dexid: ID, parents: ID[]) {
	await database().query(SQL`DELETE FROM dex_parents WHERE dexid = ${dexid}`);
	for (const [position, parentid] of parents.entries()) {
		await database().query(SQL`INSERT INTO dex_parents (${{ dexid, position, parentid }})`);
	}
}

export const createDex = mutation(async (user: User, name: string, on: string, mod?: string) => {
	name = checkName(name);
	const { parents, modid, species } = resolveBase(on, mod);
	const account = await accountOf(user);
	const [{ num }] = await database().query<{ num: string }>(SQL`SELECT nextval('dex_ids') AS num`);
	const dexid = `d${num}` as ID;
	const now = Date.now();
	await database().query(SQL`INSERT INTO dexes (${{
		dexid, ownerid: account, ownername: user.name, name, mod: modid, species: JSON.stringify(species),
		removed: '[]', official: 'false', visibility: 'public', created: now, updated: now,
	}})`);
	await writeParents(dexid, parents.map(parent => parent.row.dexid));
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
	name = checkName(name, loaded);
	checkFormats(loaded, { ...loaded.row, name }, [...loaded.formats.values()].map(data => data.name));
	await database().query(SQL`UPDATE dexes SET name = ${name} WHERE dexid = ${loaded.row.dexid}`);
	return save(loaded);
});

export const setBase = mutation(async (loaded: LoadedDex, on: string, mod?: string) => {
	const { parents, modid, base, species } = resolveBase(on, mod, heightOf(loaded));
	if (parents.some(parent => ancestorsOf(parent).includes(loaded))) {
		throw new Chat.ErrorMessage(`A dex can't be in its own world, or in the world of a dex in its world.`);
	}
	const children = childrenOf(loaded);
	if (children.length && base.includeData().gen !== loaded.dex.gen) {
		throw new Chat.ErrorMessage(`${Chat.count(children, 'dexes are', 'dex is')} set in ${loaded.row.name}, so it has to stay Gen ${loaded.dex.gen}.`);
	}
	const row = { ...loaded.row, mod: modid, parents: parents.map(parent => parent.row.dexid), species, removed: [] };
	if (reaches(row.parents, row.dexid)) {
		throw new Chat.ErrorMessage(`That would loop: a dex in that world follows ${loaded.row.name}, or a dex set in it.`);
	}
	const stale: string[] = [];
	check(compile(row, loaded.entries, loaded.effects, stale));
	await database().query(SQL`UPDATE dexes SET mod = ${modid}, species = ${JSON.stringify(species)},
		removed = '[]' WHERE dexid = ${loaded.row.dexid}`);
	await writeParents(loaded.row.dexid, row.parents);
	return { loaded: await save(loaded), stale };
});

export const setDescription = mutation(async (loaded: LoadedDex, description: string) => {
	if (!loaded.row.official && !loaded.row.unlimited && description.length > MAX_DESCRIPTION) {
		throw new Chat.ErrorMessage(`A description can be at most ${MAX_DESCRIPTION} characters.`);
	}
	await database().query(SQL`UPDATE dexes SET description = ${description.trim()} WHERE dexid = ${loaded.row.dexid}`);
	return save(loaded);
});

export const setEditor = mutation(async (loaded: LoadedDex, name: string, add: boolean) => {
	const [result] = await LoginServer.request('discord/names', { userid: toID(name) });
	if (!result?.discordid) throw new Chat.ErrorMessage(`${name} hasn't logged in with Discord, so they can't edit dexes.`);
	const account = `${result.discordid}`;
	if (account === loaded.row.ownerid) throw new Chat.ErrorMessage(`${name} owns ${loaded.row.name}.`);
	if (!add) {
		if (!loaded.editors.has(account)) throw new Chat.ErrorMessage(`${name} isn't an editor of ${loaded.row.name}.`);
		await database().query(SQL`DELETE FROM dex_editors WHERE dexid = ${loaded.row.dexid} AND accountid = ${account}`);
		return save(loaded);
	}
	if (!loaded.row.official && !loaded.row.unlimited && !loaded.editors.has(account) &&
		loaded.editors.size >= MAX_EDITORS) {
		throw new Chat.ErrorMessage(`A dex can have at most ${MAX_EDITORS} editors.`);
	}
	await database().query(SQL`INSERT INTO dex_editors (${{
		dexid: loaded.row.dexid, accountid: account, name: Users.get(name)?.name || name.trim(), added: Date.now(),
	}}) ON CONFLICT (dexid, accountid) DO UPDATE SET name = EXCLUDED.name`);
	return save(loaded);
});

export const setOfficial = mutation(async (loaded: LoadedDex, official: boolean) => {
	if (official) checkName(loaded.row.name, loaded);
	checkFormats(loaded, { ...loaded.row, official }, [...loaded.formats.values()].map(data => data.name));
	await database().query(SQL`UPDATE dexes SET official = ${JSON.stringify(official)} WHERE dexid = ${loaded.row.dexid}`);
	return save(loaded);
});

export const setUnlimited = mutation(async (loaded: LoadedDex, unlimited: boolean) => {
	await database().query(SQL`UPDATE dexes SET unlimited = ${JSON.stringify(unlimited)} WHERE dexid = ${loaded.row.dexid}`);
	return save(loaded);
});

export const deleteDex = mutation(async (loaded: LoadedDex) => {
	const dexid = loaded.row.dexid;
	const children = childrenOf(loaded);
	if (children.length) {
		throw new Chat.ErrorMessage(`${Chat.count(children, 'dexes are', 'dex is')} set in ${loaded.row.name}, so it can't be deleted.`);
	}
	await pinFollowers(loaded);
	await database().query(SQL`DELETE FROM dexes WHERE dexid = ${dexid}`);
	await refresh(dexid);
	await sweepSprites([...loaded.uploads.keys()]);
});

export const clearDex = mutation(async (loaded: LoadedDex) => {
	const dexid = loaded.row.dexid;
	const species = parentsOf(loaded).length ? [] : gameSpecies(Dex.mod(loaded.row.mod));
	await pinFollowers(loaded);
	await database().query(SQL`DELETE FROM dex_species WHERE dexid = ${dexid}`);
	await database().query(SQL`DELETE FROM dex_effects WHERE dexid = ${dexid}`);
	await database().query(SQL`UPDATE dexes SET species = ${JSON.stringify(species)}, removed = '[]', effectlists = '{}' WHERE dexid = ${dexid}`);
	return save(loaded);
});

async function pinFollowers(loaded: LoadedDex, table?: Table, ids?: ID[]) {
	for (const other of currentDexes().values()) {
		for (const each of table ? [table] : TABLES) {
			for (const entry of entriesOf(other, each).values()) {
				if (entry.trackdex !== loaded.row.dexid || entry.pinned || (ids && !ids.includes(entry.trackid!))) continue;
				const pinned = JSON.stringify(liveOriginal(each, entry));
				const id = (entry as SpeciesEntry).speciesid || (entry as EffectEntry).effectid;
				await database().query(each === 'Pokedex' ?
					SQL`UPDATE dex_species SET pinned = ${pinned} WHERE dexid = ${other.row.dexid} AND speciesid = ${id}` :
					SQL`UPDATE dex_effects SET pinned = ${pinned} WHERE dexid = ${other.row.dexid} AND effecttable = ${each} AND effectid = ${id}`);
			}
		}
	}
}

const liveDex = (dexid: ID | null) => (dexid && currentDexes().has(dexid) ? dexid : null);
const originDex = (origin: Origin | null) => liveDex(origin?.dexid || null);
const storedOrigin = (origin: Origin | null) => JSON.stringify(origin && { dex: origin.dex, owner: origin.owner, name: origin.name });

export function originName(origin: Origin) {
	return (origin.dexid && currentDexes().get(origin.dexid)?.row.name) || origin.dex;
}

function sweepSprites(ids: string[]) {
	const active = mutations.getStore();
	return sprites.sweep(ids, active ? remove => active.files.push(remove) : undefined);
}

async function writeEntry(dexid: ID, table: Table, entry: Entry) {
	const row = {
		dexid, num: entry.num, inheritsfrom: entry.inheritsfrom, data: JSON.stringify(entry.data),
		sprites: JSON.stringify(entry.sprites), origin: storedOrigin(entry.origin), origindex: originDex(entry.origin),
		trackdex: liveDex(entry.trackdex), trackid: entry.trackid, pinned: JSON.stringify(entry.pinned || null), updated: Date.now(),
	};
	if (table === 'Pokedex') {
		const { speciesid, learnset } = entry as SpeciesEntry;
		const species = { ...row, speciesid, learnset: JSON.stringify(learnset) };
		await database().query(SQL`INSERT INTO dex_species (${species})
			ON CONFLICT (dexid, speciesid) DO UPDATE SET ${species}`);
		return;
	}
	const { effectid, slots, events } = entry as EffectEntry;
	const effect = { ...row, effecttable: table, effectid, slots: JSON.stringify(slots), events: JSON.stringify(events) };
	await database().query(SQL`INSERT INTO dex_effects (${effect})
		ON CONFLICT (dexid, effecttable, effectid) DO UPDATE SET ${effect}`);
}

async function save(loaded: LoadedDex) {
	await database().query(SQL`UPDATE dexes SET updated = ${Date.now()} WHERE dexid = ${loaded.row.dexid}`);
	const updated = (await refresh(loaded.row.dexid))!;
	await sweepSprites([...loaded.uploads.keys()].filter(uploadid => !updated.uploads.has(uploadid)));
	return updated;
}

export function findSpecies(loaded: LoadedDex, names: string[]) {
	const base = baseOf(loaded.row);
	const shown = new Set([...worldSpecies(loaded), ...loaded.data.species]);
	const ids = new Set<ID>();
	for (const name of names) {
		const species = base.species.get(name);
		if (!species.exists || !base.data.Pokedex[species.id]) {
			throw new Chat.ErrorMessage(`"${name}" isn't a Pokemon in ${baseName(loaded.row)}.`);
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
	await database().query(SQL`UPDATE dexes SET species = ${JSON.stringify(species)}, removed = ${JSON.stringify(removed)}
		WHERE dexid = ${loaded.row.dexid}`);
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
	if (!inputs.length) throw new Chat.ErrorMessage(`Send at least one Pokemon.`);
	const base = baseOf(loaded.row);
	const entries = new Map(loaded.entries);
	const changed = new Map<ID, SpeciesEntry>();
	const effects = { ...loaded.effects, Conditions: new Map(loaded.effects.Conditions) };
	const conditions: EffectEntry[] = [];
	for (const input of inputs) {
		if (!isObject(input)) throw new Chat.ErrorMessage(`Each Pokemon needs to be a JSON object, like {"name": "Pikachu"}.`);
		const old = entries.get(toID(input.name));
		const original = old?.trackid ? originalOf(old) || undefined : undefined;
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
			const from = other?.trackid ? originalOf(other) || undefined : undefined;
			const linked = named(link, () => validateEntry(link, base, entries, loaded.dex, from));
			entries.set(linked.speciesid, linked);
			changed.set(linked.speciesid, linked);
		}
	}
	check(compile(loaded.row, entries, effects));
	for (const entry of changed.values()) await writeEntry(loaded.row.dexid, 'Pokedex', entry);
	for (const condition of conditions) await writeEntry(loaded.row.dexid, 'Conditions', condition);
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
		return own ? resolveSpecies(base, own, (own.trackid && originalOf(own)) || undefined) : base.data.Pokedex[id];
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
	const copy = own ? Utils.deepClone(own) : { data: {}, slots: {}, events: {}, sprites: {} };
	return {
		...copy, effecttable: 'Conditions', effectid: entry.speciesid, num: 0, data: { ...copy.data, name: entry.data.name },
		inheritsfrom: own?.inheritsfrom || (official ? from : engine ? `${engine}:${from}` : null),
		origin: null, trackdex: null, trackid: null, pinned: null,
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
		if (entry.trackid) reset.set(id, cleared(table, entry));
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
	await database().query(SQL`UPDATE dexes SET species = ${JSON.stringify(species)}, removed = ${JSON.stringify(removed)}
		WHERE dexid = ${loaded.row.dexid}`);
	await pinFollowers(loaded, 'Pokedex', deleted);
	await pinFollowers(loaded, 'Conditions', conditions);
	for (const id of deleted) {
		await database().query(SQL`DELETE FROM dex_species WHERE dexid = ${loaded.row.dexid} AND speciesid = ${id}`);
	}
	for (const id of conditions) {
		await database().query(SQL`DELETE FROM dex_effects
			WHERE dexid = ${loaded.row.dexid} AND effecttable = 'Conditions' AND effectid = ${id}`);
	}
	const updated = await save(loaded);
	return currentDexes().get(updated.row.dexid) || updated;
});

function sourceOf(from: string) {
	const gen = /^gen([1-9])$/.exec(toID(from));
	const source = toID(from) && !gen ? getDex(from) : null;
	if (source && !source.row.official) throw new Chat.ErrorMessage(`Things can only be added from the main games and official dexes.`);
	return { gen: gen ? Number(gen[1]) : 0, source };
}

function sourceSpecies(loaded: LoadedDex, from: string) {
	const { gen, source } = sourceOf(from);
	if (source) return source.data.species as ID[];
	return gen ? gameSpecies(Dex.mod(`gen${gen}`)) : worldSpecies(loaded);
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
	const base = baseOf(loaded.row);
	const lists = Utils.deepClone(loaded.row.effectlists || {});
	const list = lists[table] ||= {};
	list.removed = (list.removed || []).filter((id: ID) => !ids.includes(id));
	compile({ ...loaded.row, effectlists: lists }, loaded.entries, loaded.effects);
	await database().query(SQL`UPDATE dexes SET effectlists = ${JSON.stringify(lists)} WHERE dexid = ${loaded.row.dexid}`);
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
			skipped.push(`${name} isn't in ${baseName(loaded.row)}`);
			continue;
		}
		if (game) {
			const effect = game[GETTERS[table]].get(id) as AnyObject;
			if (!effect.exists) {
				skipped.push(`${name} isn't in Gen ${game.gen}`);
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
				throw new Chat.ErrorMessage(`${name} comes with the moves, abilities and items that need it, so it can't be deleted.`);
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
	await database().query(SQL`UPDATE dexes SET effectlists = ${JSON.stringify(lists)} WHERE dexid = ${loaded.row.dexid}`);
	await pinFollowers(loaded, table, deleted);
	for (const id of deleted) {
		await database().query(SQL`DELETE FROM dex_effects
			WHERE dexid = ${loaded.row.dexid} AND effecttable = ${table} AND effectid = ${id}`);
	}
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
				skipped.push(`${name} isn't in Gen ${game.gen}`);
				continue;
			}
			inputs.push(vanillaInput(loaded, game, id));
			if (base.data.Pokedex[id]) plain.add(id);
			continue;
		}
		if (base.data.Pokedex[id]) {
			for (const each of findSpecies(loaded, [name])) plain.add(each);
		} else {
			skipped.push(`${name} isn't in ${baseName(loaded.row)}`);
		}
	}
	if (source && forks.length) loaded = (await forkAll(loaded, source, 'Pokedex', forks, skipped, frozen)).loaded;
	if (inputs.length) ({ loaded } = await putEntries(loaded, inputs));
	if (plain.size) loaded = await setSpecies(loaded, plain, true);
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
	const unlimited = loaded.row.official || loaded.row.unlimited;
	if (image !== null) sprites.checkKind(kind, unlimited);
	const decoded = image === null ? null : sprites.decode(kind, image, unlimited);
	const options = sprites.toSettings(settings, unlimited);
	const account = await accountOf(user);
	if (decoded && !unlimited) {
		const used = spritesUsed(loaded.row.ownerid, { sha: decoded.sha, bytes: decoded.data.length });
		if (used > MAX_SPRITE_STORAGE) {
			throw new Chat.ErrorMessage(`That would use ${megabytes(used)} of ${loaded.row.ownername}'s ${megabytes(MAX_SPRITE_STORAGE)} sprite storage. Remove sprites they don't need first.`);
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
		if (!entrySprites[slot.key] && spritesOf(slot.table, entry)[slot.key]) {
			throw new Chat.ErrorMessage(`${name}'s ${kind} sprite comes from ${entry.origin ? originName(entry.origin) : 'its original'}. Upload your own to replace it.`);
		}
		if (!entrySprites[slot.key]) throw new Chat.ErrorMessage(`${name} has no ${kind} sprite.`);
		delete entrySprites[slot.key];
	} else {
		entrySprites[slot.key] = await sprites.upload(decoded, kind, account, user.name, loaded.row, options);
	}
	await writeEntry(loaded.row.dexid, slot.table, { ...entry, sprites: entrySprites });
	return save(loaded);
});

export const deleteSprite = mutation(async (user: User, uploadid: string) => {
	const image = (await sprites.getUploads([uploadid])).get(uploadid);
	if (!image) throw new Chat.ErrorMessage(`That sprite doesn't exist.`);
	if (image.accountid !== await accountOf(user) && !user.can('bypassall')) {
		throw new Chat.ErrorMessage(`Only ${image.uploadername}, who uploaded it, can delete that sprite.`);
	}
	const changed = new Set<ID>();
	const without = (images: AnyObject) => Object.fromEntries(Object.entries(images).filter(([, id]) => id !== uploadid));
	const species = await database().query<{ dexid: ID, speciesid: ID, sprites: AnyObject }>(SQL`
		SELECT dexid, speciesid, sprites FROM dex_species
		WHERE EXISTS (SELECT 1 FROM jsonb_each_text(sprites) AS sprite WHERE sprite.value = ${uploadid})`);
	for (const row of species) {
		await database().query(SQL`UPDATE dex_species SET sprites = ${JSON.stringify(without(row.sprites))}
			WHERE dexid = ${row.dexid} AND speciesid = ${row.speciesid}`);
		changed.add(row.dexid);
	}
	const effects = await database().query<{ dexid: ID, effecttable: string, effectid: ID, sprites: AnyObject }>(SQL`
		SELECT dexid, effecttable, effectid, sprites FROM dex_effects
		WHERE EXISTS (SELECT 1 FROM jsonb_each_text(sprites) AS sprite WHERE sprite.value = ${uploadid})`);
	for (const row of effects) {
		await database().query(SQL`UPDATE dex_effects SET sprites = ${JSON.stringify(without(row.sprites))}
			WHERE dexid = ${row.dexid} AND effecttable = ${row.effecttable} AND effectid = ${row.effectid}`);
		changed.add(row.dexid);
	}
	const active = mutations.getStore();
	await sprites.remove(image, active ? remove => active.files.push(remove) : undefined);
	for (const dexid of changed) await refresh(dexid);
	return { image, uses: species.length + effects.length };
});

export const putEffects = mutation(async (loaded: LoadedDex, table: EffectTable, inputs: AnyObject[]) => {
	const base = baseOf(loaded.row);
	const lookup = lookupTables(base, loaded.data.Pokedex, effectiveEffects(loaded.effects));
	const effects = { ...loaded.effects, [table]: new Map(entriesOf(loaded, table)) } as Effects;
	const changed: EffectEntry[] = [];
	for (const input of inputs) {
		const old = effects[table].get(toID(input.name));
		const original = old?.trackid ? originalEffect(table, old) as EffectEntry || undefined : undefined;
		const from = effects[table].get(toID(input.inheritsFrom));
		const source = from && effectiveOf(table, from) as EffectEntry || undefined;
		const entry = named(input, () => validateEffect(
			input, table, base, effects[table], lookup, loaded.row.official || loaded.row.unlimited, original, source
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
	if (broken.length) throw new Chat.ErrorMessage(`These changes don't work: ${broken.join('; ')}`);
	for (const entry of changed) await writeEntry(loaded.row.dexid, table, entry);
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
	await writeEntry(loaded.row.dexid, 'TypeChart', entry);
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
	await pinFollowers(loaded, table, deleted);
	for (const entry of reset.values()) await writeEntry(loaded.row.dexid, table, entry);
	for (const id of deleted) {
		await database().query(table === 'Pokedex' ?
			SQL`DELETE FROM dex_species WHERE dexid = ${loaded.row.dexid} AND speciesid = ${id}` :
			SQL`DELETE FROM dex_effects WHERE dexid = ${loaded.row.dexid} AND effecttable = ${table} AND effectid = ${id}`);
	}
	const updated = await save(loaded);
	return currentDexes().get(updated.row.dexid) || updated;
});

function originOf(source: LoadedDex, entry: Entry): Origin {
	return entry.origin || { dexid: source.row.dexid, dex: source.row.name, owner: source.row.ownername, name: entry.data.name };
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
	const world = baseOf(target.row);
	const engine = !owner && !isBase(world, table, id) ? engineOf(source, table, id) : null;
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
			if ((other === table && ref === id) || isBase(world, other, ref) || found.has(`${other}:${ref}`)) continue;
			const layer: LoadedDex | undefined = layers.find(each => entriesOf(each, other).has(ref));
			const dep = layer && entriesOf(layer, other).get(ref)!;
			const inherited = dep?.inheritsfrom && (dep.inheritsfrom.includes(':') || isBase(world, other, dep.inheritsfrom));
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
		const original = row.trackid ? originalOf(row as SpeciesEntry) : null;
		if (original) visit(original.species);
		const learnset = { ...original?.learnset?.learnset, ...(row as SpeciesEntry).learnset };
		visit(Object.keys(learnset).filter(move => learnset[move]));
	} else if (table === 'TypeChart') {
		visit([...Object.keys(entry.data.damageTaken), ...Object.keys(entry.data.attacks)], ['TypeChart', 'Conditions']);
	} else {
		visit(Object.values((entry as EffectEntry).slots).flatMap(edits => Object.values(edits).map(edit => edit.to)));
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
		if (existing?.trackdex === source.row.dexid && existing.trackid === id) continue;
		if (existing) {
			throw new Chat.ErrorMessage(`${target.row.name} already has its own version of ${what}. Delete it first to add ${source.row.name}'s.`);
		}
		const official = isBase(base, table, id);
		const effective = row && effectiveOf(table, { ...row, trackdex: source.row.dexid, trackid: id, pinned: null });
		if (table !== 'Pokedex' && effective) {
			if (official !== isBase(sourceBase, table, id)) {
				throw new Chat.ErrorMessage(official ?
					`${what} is custom in ${source.row.name}, but ${baseName(target.row)} already has one.` :
					`${what} is an edit of something ${baseName(target.row)} doesn't have.`);
			}
			if (effective.inheritsfrom && !effective.inheritsfrom.includes(':') && !isBase(base, table, effective.inheritsfrom)) {
				throw new Chat.ErrorMessage(`${what} copies ${effective.inheritsfrom}, which ${baseName(target.row)} doesn't have.`);
			}
		}
		const num = official ? 0 : newNum(table, into.values());
		const data: AnyObject = { name, ...(table !== 'Pokedex' && table !== 'TypeChart' && !official ? { num } : {}) };
		const copy = {
			...(table === 'Pokedex' ? { speciesid: id, learnset: {} } : { effecttable: table, effectid: id, slots: {}, events: {} }),
			num, inheritsfrom: engine ? `${engine}:${id}` : null, data: table === 'TypeChart' ? { ...data, damageTaken: {}, attacks: {} } : data,
			sprites: {}, origin: row ? originOf(source, row) : null, trackdex: row ? source.row.dexid : null, trackid: row ? id : null,
			pinned: null,
		} as Entry;
		if (row && frozen) copy.pinned = liveOriginal(table, copy);
		if (row && !frozen) followed.push(source.row.dexid);
		into.set(id, copy);
		if (table === 'Pokedex' && official) species.add(id);
		copied.push([table, copy]);
	}
	if (reaches(followed, target.row.dexid)) {
		throw new Chat.ErrorMessage(`${target.row.name} can't follow that: it comes from a dex set in ${target.row.name}, or that follows it.`);
	}
	const stale: string[] = [];
	check(compile({ ...target.row, species: [...species] }, entries, effects, stale));
	const warnings = stale.filter(problem => !target.stale.includes(problem));
	for (const [table, entry] of copied) await writeEntry(target.row.dexid, table, entry);
	if (species.size !== target.row.species.length) {
		await database().query(SQL`UPDATE dexes SET species = ${JSON.stringify([...species])} WHERE dexid = ${target.row.dexid}`);
	}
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
	return { ...await copyInto(target, [...found.values()], frozen), missing };
});

export const freeze = mutation(async (loaded: LoadedDex, table: Table, names: string[]) => {
	const into = entriesOf(loaded, table);
	const changed: Entry[] = [];
	for (const name of names) {
		const entry = into.get(toID(name));
		const pinned = entry?.trackdex && !entry.pinned ? liveOriginal(table, entry) : null;
		if (!pinned) throw new Chat.ErrorMessage(`${loaded.row.name} has no ${tableName(table)} called "${name}" that follows another dex.`);
		changed.push({ ...entry!, pinned });
	}
	for (const entry of changed) await writeEntry(loaded.row.dexid, table, entry);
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
			result.warnings.push(`${species.name} isn't in ${baseName(result.loaded.row)}`);
		}
	}
	if (added.length) result.loaded = await setSpecies(result.loaded, new Set(added.map(toID)), true);
	return { ...result, added, missing };
});

export function effectEditor(loaded: LoadedDex, table: EffectTable, name: string) {
	const id = toID(name);
	const base = baseOf(loaded.row);
	if (!loaded.effects[table].has(id) && !base.data[table][id]) {
		throw new Chat.ErrorMessage(`There's no ${EFFECT_NAMES[table]} called "${name}" in ${loaded.row.name}.`);
	}
	const shown = effectiveEffects(loaded.effects);
	const lookup = lookupTables(base, loaded.data.Pokedex, shown);
	const effect = JSON.parse(JSON.stringify(loaded.dex.data[table][id]));
	const edit = loaded.data.effects?.[table]?.[id] || { data: {} };
	const { base: original } = baseEffect(base, table, id, edit);
	return {
		...describeEffect(base, table, id, shown[table].get(id), lookup),
		edited: loaded.effects[table].has(id), editable: loaded.row.official || loaded.row.unlimited ? null : EDITABLE[table],
		data: { ...effect, ...describeText(base, table, edit, id) },
		original: original ? {
			...JSON.parse(JSON.stringify(original)), ...describeText(base, table, { data: {}, inherit: edit.inherit }, id),
		} : null,
		source: handlersOf(loaded.dex.data[table][id]).map(([path, fn]) => [path, dedent(fn.toString())]),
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
		throw new Chat.ErrorMessage(`"tiers" must map Pokemon to tiers, like {"pikachu": {"tier": "UU"}}.`);
	}
	const tiers: AnyObject = {};
	for (const name of Object.keys(input)) {
		const species = loaded.dex.species.get(name);
		if (!species.exists || !loaded.data.species.includes(species.id)) {
			throw new Chat.ErrorMessage(`"${name}" isn't a Pokemon in ${loaded.row.name}.`);
		}
		const entry = input[name];
		if (!isObject(entry)) throw new Chat.ErrorMessage(`The tiers of ${species.name} must be like {"tier": "UU"}.`);
		const checked: AnyObject = {};
		for (const key of Object.keys(entry)) {
			const list = TIER_FIELDS.get(key);
			if (!list) throw new Chat.ErrorMessage(`"${key}" isn't a tier field: use tier, natDexTier or doublesTier.`);
			if (!list.includes(entry[key])) throw new Chat.ErrorMessage(`"${entry[key]}" isn't a ${key}: use one of ${list.join(', ')}.`);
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
	if (!input.reset && !names.length) throw new Chat.ErrorMessage(`Pick some Pokemon.`);
	const tier = input.tier === null || input.tier === undefined ? null : `${input.tier}`;
	if (!input.format) {
		if (tier === null) throw new Chat.ErrorMessage(`Pick a tier.`);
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
	if (!old) throw new Chat.ErrorMessage(`${loaded.row.name} has no format "${input.format}".`);
	if (input.reset) return (await putFormat(loaded, { id: formatid, name: old.name, tiers: null })).loaded;
	const tiers: AnyObject = Utils.deepClone((old as AnyObject).tiers || {});
	for (const name of names) {
		const species = loaded.dex.species.get(name);
		if (!species.exists) throw new Chat.ErrorMessage(`"${name}" isn't a Pokemon.`);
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
			throw new Chat.ErrorMessage(`"from" must be a format on this server that isn't a random battle or a dex's, like "gen9ou".`);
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
				throw new Chat.ErrorMessage(`"team" must be "random", or null for teams the players bring.`);
			}
			if (value) data.team = value;
			else delete data.team;
			continue;
		} else if (field === 'tierview') {
			if (value !== null && !TIER_VIEWS.includes(value)) {
				throw new Chat.ErrorMessage(`"tierview" must be one of: ${TIER_VIEWS.join(', ')}, or null for the default.`);
			}
			if (value) data.tierview = value;
			else delete data.tierview;
			continue;
		} else {
			throw new Chat.ErrorMessage(`"${field}" isn't something you can set. You can set: name, from, gameType, team, mod, tiers, tierview, ${[...FORMAT_LISTS, ...FORMAT_FLAGS].join(', ')}.`);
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
		throw new Chat.ErrorMessage(`That format doesn't work: ${e.message}`);
	}
	return data as FormatData;
}

function randbatsSet(loaded: LoadedDex, speciesid: ID, input: unknown) {
	let set: PokemonSet | undefined;
	try {
		set = isObject(input) && typeof input.species === 'string' ? Teams.unpack(Teams.pack([input as PokemonSet]), loaded.dex)?.[0] : undefined;
	} catch {}
	if (!set) throw new Chat.ErrorMessage(`That isn't a set.`);
	const species = loaded.dex.species.get(set.species);
	if (species.id !== speciesid && toID(species.baseSpecies) !== speciesid) {
		throw new Chat.ErrorMessage(`${species.name || set.species}'s set can't be one of ${loaded.dex.species.get(speciesid).name}'s.`);
	}
	if (Number.isInteger((input as AnyObject).level) && (input as AnyObject).level > 0) set.level = (input as AnyObject).level;
	return set;
}

export const putRandbats = mutation(async (loaded: LoadedDex, gameType: string, changes: unknown) => {
	if (!RANDBATS_GAME_TYPES.includes(gameType as RandbatsGameType)) {
		throw new Chat.ErrorMessage(`Random sets are for ${RANDBATS_GAME_TYPES.join(' or ')}.`);
	}
	if (!isObject(changes)) throw new Chat.ErrorMessage(`Those aren't random sets.`);
	const type = gameType as RandbatsGameType;
	const { randbats } = loaded;
	const own = new Map(randbats[type]);
	for (const [key, input] of Object.entries(changes)) {
		const speciesid = toID(key);
		if (!loaded.dex.species.get(speciesid).exists) throw new Chat.ErrorMessage(`"${key}" isn't a Pokemon in ${loaded.row.name}.`);
		if (input === null) {
			own.delete(speciesid);
		} else if (!Array.isArray(input) || input.length > MAX_RANDBATS_SETS) {
			throw new Chat.ErrorMessage(`A Pokemon can have at most ${MAX_RANDBATS_SETS} random sets.`);
		} else {
			own.set(speciesid, input.map(set => randbatsSet(loaded, speciesid, set)));
		}
	}
	const size = randbatsSize({ ...randbats, [type]: own });
	if (!loaded.row.official && !loaded.row.unlimited && size > randbatsSize(randbats)) {
		checkStorage(loaded.row, dataUsed(loaded.row.ownerid) - randbatsSize(randbats) + size);
	}
	for (const key of Object.keys(changes)) {
		const speciesid = toID(key);
		const sets = own.get(speciesid);
		if (!sets) {
			await database().query(SQL`DELETE FROM dex_randbats
				WHERE dexid = ${loaded.row.dexid} AND gametype = ${type} AND speciesid = ${speciesid}`);
			continue;
		}
		const row = { dexid: loaded.row.dexid, gametype: type, speciesid, sets: JSON.stringify(sets), updated: Date.now() };
		await database().query(SQL`INSERT INTO dex_randbats (${row}) ON CONFLICT (dexid, gametype, speciesid) DO UPDATE SET ${row}`);
	}
	randbats[type] = own;
	return loaded;
});

export const putFormat = mutation(async (loaded: LoadedDex, input: AnyObject) => {
	if (typeof input.name !== 'string') throw new Chat.ErrorMessage(`A format needs a name.`);
	const named = [...loaded.formats].find(([, data]) => toID(data.name) === toID(input.name))?.[0];
	const oldid = typeof input.id === 'string' && loaded.formats.has(toID(input.id)) ? toID(input.id) : named;
	if (named && named !== oldid) throw new Chat.ErrorMessage(`${loaded.row.name} already has a format called ${input.name}.`);
	if (toID(input.name) === toID(LOCKED_FORMAT) || oldid === formatID(loaded.row, LOCKED_FORMAT)) {
		throw new Chat.ErrorMessage(`Every dex has a ${LOCKED_FORMAT}, and it can't be changed.`);
	}
	const old = oldid && loaded.formats.get(oldid);
	if (!loaded.row.official && toID(`${loaded.row.name}${input.name}`).length > 40) {
		throw new Chat.ErrorMessage(`The dex and format names together can be at most 40 letters and numbers.`);
	}
	const data = validateFormat(loaded, input, old || undefined);
	const added = Buffer.byteLength(JSON.stringify(data)) - (old ? Buffer.byteLength(JSON.stringify(old)) : 0);
	if (!loaded.row.official && !loaded.row.unlimited && added > 0) {
		checkStorage(loaded.row, dataUsed(loaded.row.ownerid) + added);
	}
	const formatid = formatID(loaded.row, data.name);
	checkFormats(loaded, loaded.row, [data.name]);
	if (old) {
		await database().query(SQL`UPDATE dex_formats SET formatid = ${toID(data.name)}
			WHERE dexid = ${loaded.row.dexid} AND formatid = ${toID(old.name)}`);
	}
	const row = { formatid: toID(data.name), dexid: loaded.row.dexid, data: JSON.stringify(data), updated: Date.now() };
	await database().query(SQL`INSERT INTO dex_formats (${row}) ON CONFLICT (dexid, formatid) DO UPDATE SET ${row}`);
	return { loaded: await save(loaded), formatid };
});

export const deleteFormat = mutation(async (loaded: LoadedDex, name: string) => {
	const formatid = loaded.formats.has(toID(name)) ? toID(name) :
		[...loaded.formats].find(([, data]) => toID(data.name) === toID(name))?.[0] || toID(name);
	if (!loaded.formats.has(formatid)) throw new Chat.ErrorMessage(`${loaded.row.name} has no format called "${name}".`);
	if (formatid === formatID(loaded.row, LOCKED_FORMAT)) {
		throw new Chat.ErrorMessage(`Every dex has a ${LOCKED_FORMAT}, and it can't be deleted.`);
	}
	await database().query(SQL`DELETE FROM dex_formats
		WHERE dexid = ${loaded.row.dexid} AND formatid = ${toID(loaded.formats.get(formatid)!.name)}`);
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
		if (mutations.getStore()) return action(...args);
		const next = writing.catch(() => {}).then(async () => {
			const connection = await database().connection.connect();
			const previous = new Map(dexes);
			for (const loaded of previous.values()) buildDex(loaded.data, Dex);
			const transactional = Object.create(database()) as PGDatabase;
			transactional._query = (sql, values) => connection.query(sql, values).then(result => result.rows);
			transactional._queryExec = (sql, values) => connection.query(sql, values)
				.then(result => ({ affectedRows: result.rowCount }));
			const context = {
				db: transactional, snapshots: [] as LoadedDex[], dexes: new Map(previous), files: [] as (() => Promise<void>)[],
			};
			let committed = false;
			try {
				await connection.query('BEGIN');
				const current = args.map(arg => {
					if (!arg?.row?.dexid || !arg.entries || !arg.dex) return arg;
					const loaded = currentDexes().get(arg.row.dexid);
					if (!loaded) throw new Chat.ErrorMessage(`That dex no longer exists.`);
					return loaded;
				}) as Parameters<T>;
				const result = await mutations.run(context, () => action(...current));
				await connection.query('COMMIT');
				committed = true;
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
				return result;
			} catch (err) {
				await connection.query('ROLLBACK').catch(err => Monitor.crashlog(err, 'Rolling back a dex edit'));
				for (const loaded of context.dexes.values()) {
					if (previous.get(loaded.row.dexid) !== loaded) releaseEngines(loaded);
					releaseDex(loaded.dex);
				}
				pruneBases();
				throw err;
			} finally {
				connection.release();
				if (committed) {
					for (const unlink of context.files) {
						await unlink().catch(err => Monitor.crashlog(err, 'Removing a dex sprite'));
					}
					for (const loaded of context.snapshots) {
						void saveSnapshots(loaded).catch(err => Monitor.crashlog(err, 'A dex snapshot'));
					}
				}
			}
		});
		writing = next;
		return next;
	}) as T;
}

export const transaction = mutation(async <T>(action: () => Promise<T>) => action());
