import * as fs from 'fs';
import * as zlib from 'zlib';
import { Dex, toID, type DexTable, type ModdedDex } from './dex';
import type { TypeData } from './dex-data';
import type { Format, FormatData } from './dex-formats';
import type { LearnsetData, SpeciesData, SpeciesFormatsData } from './dex-species';
import { BattleActions } from './battle-actions';
import type { Pokemon } from './pokemon';
import { Rulesets as PokeathlonRulesets } from '../data/pokeathlon-rulesets';
import { Fusions } from '../data/fusions';
import { fusionCheck } from './fusions';
import { countedAs } from './counts-as';
import {
	checkSlot, compileHandler, eventTargets, EVENT_SUFFIXES, handlersOf, parseHandler, render,
} from './dex-handlers';

export const EFFECT_TABLES = ['Moves', 'Abilities', 'Items', 'Conditions'] as const;
export type EffectTable = typeof EFFECT_TABLES[number];

export interface EffectEdit {
	inherit?: string;
	data: AnyObject;
	slots?: { [path: string]: { [index: string]: [string | number, string | number] } };
	events?: { [path: string]: string };
}

export interface DexLayer {
	hash: string;
	mod: string;
	parent?: string;
	parents?: string[];
	species: string[];
	Pokedex: DexTable<SpeciesData>;
	Learnsets: DexTable<LearnsetData>;
	FormatsData: DexTable<SpeciesFormatsData>;
	evolutions?: DexTable<{ prevo?: string, evos?: string[] }>;
	TypeChart?: DexTable<TypeData>;
	effects?: { [table in EffectTable]?: DexTable<EffectEdit> };
	lists?: { [table in 'Moves' | 'Abilities' | 'Items']?: { added: string[], removed: string[] } };
	sprites?: { [table: string]: { [id: string]: { [kind: string]: string } } };
	format?: FormatData;
}

export type DexData = DexLayer | { hash: string, format?: FormatData, engine?: string };

Object.assign(Dex.data.Rulesets, PokeathlonRulesets);

const NOT_INHERITED = ['num', 'name', 'gen', 'isNonstandard'];
const MERGED_TABLES = ['Pokedex', 'Learnsets', 'FormatsData', 'TypeChart', ...EFFECT_TABLES] as const;
export const UNSAFE = ['__proto__', 'constructor', 'prototype'];
export const REPLACED = ['megaStone', 'boosts', 'boost', 'anim'];

export const isObject = (value: unknown): value is AnyObject => (
	!!value && typeof value === 'object' && !Array.isArray(value)
);

function clone(value: any): any {
	if (Array.isArray(value)) return value.map(clone);
	return isObject(value) ? merge({}, value) : value;
}

function merge(target: AnyObject, source: AnyObject) {
	for (const key of Object.keys(source)) {
		const value = source[key];
		if (UNSAFE.includes(key) || typeof target[key] === 'function' || (/^on[A-Z]/.test(key) && isObject(value))) continue;
		if (value === null) {
			delete target[key];
		} else if (isObject(value) && isObject(target[key]) && !REPLACED.includes(key)) {
			merge(target[key], value);
		} else {
			target[key] = clone(value);
		}
	}
	return target;
}

function renameSelf(value: any, from: string, id: string, name: string): any {
	if (typeof value === 'string') return toID(value) === from ? (value === from ? id : name) : value;
	if (Array.isArray(value)) return value.map(entry => renameSelf(entry, from, id, name));
	if (!isObject(value)) return value;
	for (const key of Object.keys(value)) {
		if (key !== 'name') value[key] = renameSelf(value[key], from, id, name);
	}
	return value;
}

export function inheritedEffect(parent: ModdedDex, table: EffectTable, inherit: string | null | undefined) {
	const sourceName = inherit || '';
	const [mod, id] = sourceName.includes(':') ? sourceName.split(':') : ['', sourceName];
	const source = mod ? (Dex.dexes[toID(mod)] && !isBuiltDex(toID(mod)) ? parent.mod(toID(mod)) : null) : parent;
	const baseid = toID(id);
	return { baseid, base: baseid && source ? source.data[table][baseid] as AnyObject | undefined : undefined };
}

export function baseEffect(parent: ModdedDex, table: EffectTable, id: string, edit: EffectEdit) {
	const official = parent.data[table][id];
	const inherited = official ? { baseid: id, base: undefined } : inheritedEffect(parent, table, edit.inherit);
	const baseid = inherited.baseid;
	const base: AnyObject | undefined = official || inherited.base;
	const renames = !official && !!base && (table === 'Conditions' || !parent.data.Conditions[baseid]);
	return { official: !!official, baseid, base, renames };
}

export function effectSlots(
	parent: ModdedDex, table: EffectTable, id: string, edit: EffectEdit, name: string, data: AnyObject
) {
	const { baseid, base, renames } = baseEffect(parent, table, id, edit);
	if (!base) return [];
	return handlersOf(base).map(([path, fn]) => {
		const handler = parseHandler(fn, data);
		const changes = Object.hasOwn(edit.slots || {}, path) ? edit.slots![path] : {};
		const values = handler ? handler.slots.map((slot, index) => {
			const change = changes[index];
			if (Array.isArray(change) && change[0] === slot.value) return checkSlot(slot, change[1], data);
			if (renames && slot.kind === 'ref' && toID(slot.value) === baseid && slot.tables!.includes(table)) {
				return slot.form === 'id' ? id : name;
			}
			return slot.value;
		}) : [];
		return { path, fn, handler, values };
	});
}

function replaceAt(effect: AnyObject, path: string, fn: Function, compiled: Function) {
	const keys = path.split('.');
	const last = keys.pop()!;
	for (const key of keys) {
		effect = effect?.[key];
	}
	if (effect?.[last] === fn) effect[last] = compiled;
}

export function moveEvents(effect: AnyObject, base: AnyObject, events: { [path: string]: string }, held = true) {
	const moves = new Map<AnyObject, [string, string][]>();
	for (const path of Object.keys(events)) {
		const keys = path.split('.');
		const key = keys.pop()!;
		let owner: AnyObject | undefined = effect;
		let original: AnyObject | undefined = base;
		for (const segment of keys) {
			owner = owner?.[segment];
			original = original?.[segment];
		}
		const fn = original?.[key];
		if (!owner || typeof fn !== 'function' || typeof owner[key] !== 'function') continue;
		const targets = eventTargets(key, fn, held || path.startsWith('condition.'));
		if (!targets.includes(events[path])) {
			throw new Error(`${path} can't become ${events[path]}. Valid events: ${targets.join(', ') || 'none'}.`);
		}
		if (!moves.has(owner)) moves.set(owner, []);
		moves.get(owner)!.push([key, events[path]]);
	}
	for (const [owner, pairs] of moves) {
		const moved: AnyObject = {};
		for (const [from, to] of pairs) {
			for (const suffix of ['', ...EVENT_SUFFIXES]) {
				if (owner[from + suffix] !== undefined) moved[to + suffix] = owner[from + suffix];
				delete owner[from + suffix];
			}
		}
		for (const [, to] of pairs) {
			if (typeof owner[to] === 'function') throw new Error(`${to} already has its own handler.`);
		}
		for (const key of Object.keys(moved)) owner[key] = moved[key];
	}
}

function resolveEffects(parent: ModdedDex, effects: NonNullable<DexLayer['effects']>, data: AnyObject) {
	const resolved: [EffectTable, string, AnyObject, EffectEdit][] = [];
	for (const table of EFFECT_TABLES) {
		const edits = effects[table];
		if (!isObject(edits)) continue;
		data[table] = { ...data[table] };
		for (const id of Object.keys(edits)) {
			const edit = edits[id];
			if (!/^[a-z0-9]+$/.test(id) || UNSAFE.includes(id) || !isObject(edit?.data)) continue;
			const { official, baseid, base, renames } = baseEffect(parent, table, id, edit);
			let effect = base ? clone(base) : {};
			if (!official) {
				for (const field of NOT_INHERITED) delete effect[field];
				if (renames) effect = renameSelf(effect, baseid, id, `${edit.data.name}`);
			}
			merge(effect, edit.data);
			if (!official) {
				effect.name ||= id;
				effect.gen = parent.gen;
				if (base) effect.countsAs = baseid;
				const descs = base && (parent.loadTextData() as AnyObject)[table]?.[baseid];
				if (descs && effect.desc === undefined && effect.shortDesc === undefined) {
					effect.desc = descs.desc;
					effect.shortDesc = descs.shortDesc;
				}
			}
			data[table][id] = effect;
			resolved.push([table, id, effect, edit]);
		}
	}
	for (const [table, id, effect, edit] of resolved) {
		const { official, base } = baseEffect(parent, table, id, edit);
		for (const { path, fn, handler, values } of effectSlots(parent, table, id, edit, effect.name, data)) {
			if (!handler) continue;
			const replacements = handler.slots.flatMap((slot, index) => (
				values[index] === slot.value ? [] : [{ start: slot.start, end: slot.end, text: render(slot, values[index]) }]
			));
			if (!official && base!.name && base!.name !== effect.name) {
				for (const message of handler.messages) {
					if (!message.value.endsWith(`: ${base!.name}`)) continue;
					const text = JSON.stringify(message.value.slice(0, -base!.name.length) + effect.name);
					replacements.push({ start: message.start, end: message.end, text });
				}
			}
			if (replacements.length) replaceAt(effect, path, fn, compileHandler(handler, replacements, (fn as AnyObject).source));
		}
		if (base && isObject(edit.events)) moveEvents(effect, base, edit.events, table !== 'Moves');
	}
}

function countCopies(data: AnyObject) {
	const dex = { data } as ModdedDex;
	const originals = new Set<string>();
	for (const table of EFFECT_TABLES) {
		for (const id in data[table]) {
			if (data[table][id]?.countsAs) originals.add(toID(data[table][id].countsAs));
		}
	}
	if (!originals.size) return;
	const named = (id: string) => EFFECT_TABLES.map(table => data[table][id]?.name).find(Boolean) || id;
	const words = [...originals].flatMap(id => [id, named(id)]);
	for (const table of EFFECT_TABLES) {
		let copied = false;
		for (const id of Object.keys(data[table])) {
			let effect = data[table][id];
			for (const [path, fn] of handlersOf(effect)) {
				const src = fn.toString();
				if (!words.some(word => src.includes(word))) continue;
				const handler = parseHandler(fn, data);
				if (!handler) continue;
				const replacements: { start: number, end: number, text: string }[] = [];
				for (const slot of handler.slots) {
					const tables = slot.kind === 'status' || slot.condition ? ['Conditions'] as const :
						slot.tables?.length === 1 ? slot.tables : [];
					const copies = slot.context && [...new Set(tables.flatMap(effectTable => (
						EFFECT_TABLES.includes(effectTable as EffectTable) ? countedAs(dex, effectTable as EffectTable, toID(slot.value)) : []
					)))];
					if (!copies?.length) continue;
					const { kind, start, end, other, negate } = slot.context!;
					if (replacements.some(entry => entry.start < end && start < entry.end)) continue;
					const texts = copies.map(copy => JSON.stringify(slot.form === 'name' ? named(copy) : copy));
					const own = handler.src.slice(slot.start, slot.end);
					let text = texts.map(copy => `, ${copy}`).join('');
					if (kind === 'case') text = texts.map(copy => `case ${copy}: `).join('');
					if (kind === 'compare') {
						text = `(${negate ? '!' : ''}[${own}${text}].includes(${handler.src.slice(other![0], other![1])}))`;
					}
					replacements.push({ start, end, text });
				}
				if (!replacements.length) continue;
				if (!copied) data[table] = { ...data[table] };
				copied = true;
				if (data[table][id] === effect) effect = data[table][id] = clone(effect);
				replaceAt(effect, path, fn, compileHandler(handler, replacements, (fn as AnyObject).source));
			}
		}
	}
}

const built = new Map<string, {
	dex: ModdedDex, base: ModdedDex, refs: number, parents: ModdedDex[], data?: DexLayer,
}>();

export function loadLayer(hash: string): DexLayer {
	if (!/^[0-9a-f]{20}$/.test(hash)) throw new Error(`"${hash}" is not a valid dex version.`);
	for (const entry of built.values()) {
		if (entry.data?.hash === hash) return entry.data;
	}
	const path = `${(global as any).Config?.dexdatapath || 'dexes/built/data'}/${hash}.json.br`;
	const data = JSON.parse(zlib.brotliDecompressSync(fs.readFileSync(path)).toString());
	return { ...data, ...data.sim };
}

function linked(Pokedex: DexTable<SpeciesData>, evolutions: DexLayer['evolutions'] = {}) {
	for (const [id, links] of Object.entries(evolutions)) {
		if (Pokedex[id]) Pokedex[id] = { ...Pokedex[id], ...links };
	}
	return Pokedex;
}

function inheritedPokedex(data: DexLayer, base: typeof Dex) {
	const ids = new Set(Object.keys(base.mod(data.mod).data.Pokedex));
	const visit = (layer: DexLayer) => {
		for (const id in layer.Pokedex) ids.add(id);
		for (const hash of layer.parents || (layer.parent ? [layer.parent] : [])) visit(loadLayer(hash));
	};
	visit(data);
	return ids;
}

const fusedEngines = new Set<string>();

export function isBuiltDex(mod: string) {
	return built.has(mod) || fusedEngines.has(mod) || stacked.has(mod);
}

function mergeEntry(
	table: string, target: AnyObject, entry: AnyObject, original: AnyObject | undefined, taken: Set<string>
) {
	for (const key of Object.keys(entry)) {
		const value = entry[key];
		if (original && (value === original[key] ||
			(typeof value !== 'function' && JSON.stringify(value) === JSON.stringify(original[key])))) continue;
		if (table === 'Learnsets' && key === 'learnset') {
			const learnset: AnyObject = target.learnset = { ...target.learnset };
			for (const move of Object.keys(value)) learnset[move] = [...new Set([...learnset[move] || [], ...value[move]])];
		} else if (!taken.has(key)) {
			target[key] = value;
		} else if (table === 'Pokedex' && key === 'abilities') {
			target.abilities = { ...value, ...target.abilities };
		} else if (table === 'Pokedex' && key === 'evos') {
			target.evos = [...new Set([...target.evos, ...value])];
		} else if (table === 'TypeChart' && key === 'damageTaken') {
			target.damageTaken = { ...value, ...target.damageTaken };
		}
		taken.add(key);
	}
}

export function buildBase(
	data: Pick<DexLayer, 'mod' | 'parent' | 'parents'>, base = Dex, engine = data.mod
): ModdedDex {
	const hashes = data.parents || (data.parent ? [data.parent] : []);
	if (!hashes.length) return fusedEngine(base, engine);
	if (hashes.length === 1) return buildDex({ hash: hashes[0] }, base, engine);
	const id = `${engine}dex${hashes.join('')}`;
	const cached = built.get(id);
	if (cached) {
		cached.refs++;
		return cached.dex;
	}
	const parents = hashes.map(hash => buildDex({ hash }, base, engine));
	const original = fusedEngine(base, engine);
	const dex = new base.ModdedDex(id);
	dex.parentMod = original.currentMod;
	dex.gen = original.gen;
	const dataCache: AnyObject = { ...original.data };
	for (const table of MERGED_TABLES) {
		const merged: AnyObject = { ...original.data[table] };
		const taken = new Map<string, Set<string>>();
		for (const parent of parents) {
			for (const [entryid, entry] of Object.entries(parent.data[table])) {
				const old: AnyObject | undefined = original.data[table][entryid];
				if (entry === old) continue;
				if (!taken.has(entryid)) {
					taken.set(entryid, new Set());
					merged[entryid] = { ...old };
				}
				mergeEntry(table, merged[entryid], entry, old, taken.get(entryid)!);
			}
		}
		dataCache[table] = merged;
	}
	dex.dataCache = dataCache as ModdedDex['dataCache'];
	const own = (alias: ID) => !dataCache.Pokedex[alias]?.isCosmeticForme &&
		['Pokedex', ...EFFECT_TABLES].some(table => dataCache[table][alias]);
	dex.getAlias = alias => (own(alias) ? undefined : parents.map(parent => parent.getAlias(alias)).find(Boolean));
	dex.forGen = gen => (!gen || gen === dex.gen ? dex : base.forGen(gen));
	base.dexes[id] = dex;
	built.set(id, { dex, base, refs: 1, parents });
	return dex;
}

function canMegaEvo(this: BattleActions, pokemon: Pokemon) {
	const species = pokemon.baseSpecies;
	const item = pokemon.getItem();
	if (!item.megaStone || species.otherFormes && this.dex.species.get(species.otherFormes[0]).requiredMove) {
		return BattleActions.prototype.canMegaEvo.call(this, pokemon);
	}
	if (item.megaStone[species.name]) {
		const female = this.dex.species.get(item.megaStone[species.name].replace(/-M$/, '-F'));
		return pokemon.gender === 'F' && female.exists ? female.name : item.megaStone[species.name];
	}
	const megaEvolution = typeof species.battleOnly === 'string' && item.megaStone[species.battleOnly];
	return megaEvolution && megaEvolution !== species.name ? megaEvolution : null;
}

function copyPrevoMoves(dex: ModdedDex, engine?: ModdedDex) {
	const { Pokedex, Learnsets } = dex.data;
	for (const id in Pokedex) {
		if (!Learnsets[id]?.learnset) continue;
		for (let prevo = Pokedex[id].prevo; prevo; prevo = Pokedex[toID(prevo)]?.prevo) {
			const prevoid = toID(prevo);
			const root = engine?.mod(`gen${engine.gen}`).data;
			const known = (moveid: string) => {
				for (let own = prevoid; root?.Pokedex[own]; own = toID(root.Pokedex[own].prevo)) {
					if ((root.Learnsets[own]?.learnset as AnyObject)?.[moveid]) return true;
				}
				return false;
			};
			for (const [moveid, sources] of Object.entries(Learnsets[prevoid]?.learnset || {})) {
				if (known(moveid) || (Learnsets[id].learnset as AnyObject)[moveid]) continue;
				(dex.modData('Learnsets', id).learnset as AnyObject)[moveid] = sources;
			}
		}
	}
}

const FUSION_TABLES = ['Abilities', 'Items', 'Moves', 'Conditions'];

function fusionVersion(table: string, id: string, gen: number) {
	const entries: AnyObject[] = [];
	for (let fusionGen = 9; fusionGen >= gen; fusionGen--) {
		const entry = (Fusions[fusionGen] as AnyObject | undefined)?.[table]?.[id];
		if (entry) entries.push(entry);
	}
	if (!entries.length) return null;
	const conditions = entries.map(entry => entry.condition).filter(Boolean);
	const condition = conditions.length ? Object.assign({}, ...conditions) : undefined;
	return Object.assign({}, ...entries, { condition }) as AnyObject;
}

function fuseEntry(entry: AnyObject, upstream: AnyObject | undefined, fusion: AnyObject): AnyObject | null {
	const condition = fusion.condition && entry.condition && upstream?.condition &&
		fuseEntry(entry.condition, upstream.condition, fusion.condition);
	const isUpstream = (key: string) => typeof fusion[key] === 'function' && entry[key] === upstream?.[key];
	if (!condition && !Object.keys(fusion).some(key => isUpstream(key) && upstream?.[key])) return null;
	const fused: AnyObject = { ...entry };
	if (condition) fused.condition = condition;
	for (const key of Object.keys(fusion)) {
		if (key !== 'condition' && isUpstream(key)) fused[key] = fusion[key];
	}
	return fused;
}

function fuseEffects(data: AnyObject, base: typeof Dex, gen: number) {
	for (const table of FUSION_TABLES) {
		const entries: AnyObject = data[table] = { ...data[table] };
		const ids = new Set(Object.values(Fusions).flatMap(tables => Object.keys((tables as AnyObject)[table] || {})));
		for (const id of ids) {
			if (!entries[id]) continue;
			for (let upstreamGen = gen; upstreamGen <= 9; upstreamGen++) {
				const fusion = fusionVersion(table, id, upstreamGen);
				const fused = fusion && fuseEntry(entries[id], (base.mod(`gen${upstreamGen}`).data as AnyObject)[table][id], fusion);
				if (fused) {
					entries[id] = fused;
					break;
				}
			}
		}
	}
}

export function copyEngine(dex: ModdedDex, mod: string, tables: readonly string[]) {
	const own: AnyObject = dex.mod(mod).data;
	const base: AnyObject = dex.mod(`gen${dex.mod(mod).gen}`).data;
	for (const table of tables) {
		const data: AnyObject = (dex.data as AnyObject)[table];
		const parent: AnyObject = (dex.mod(dex.parentMod).data as AnyObject)[table];
		for (const id in own[table]) {
			const entry = own[table][id];
			const original = base[table][id];
			if (entry === original) continue;
			const written = data[id] !== parent[id];
			if (!written && (!original || Object.keys(original).some(key => !(key in entry)))) {
				data[id] = entry;
				continue;
			}
			data[id] = { ...data[id] };
			for (const key in entry) {
				if (original && NOT_INHERITED.includes(key)) continue;
				if (entry[key] !== original?.[key] && (!written || data[id][key] === parent[id]?.[key])) data[id][key] = entry[key];
			}
		}
	}
}

const STACKED_TABLES = ['Moves', 'Abilities', 'Items', 'Conditions', 'Rulesets', 'FormatsData', 'TypeChart', 'Scripts'];
const STACKED_SKIPPED = ['init', 'inherit', 'gen'];

const text = (value: unknown) => JSON.stringify(value, (key, part) => (typeof part === 'function' ? `${part}` : part));

function changedKeys(entry: AnyObject, original: AnyObject | undefined) {
	return Object.keys(entry).filter(key => !original || (entry[key] !== original[key] &&
		(typeof entry[key] === 'function' || text(entry[key]) !== text(original[key]))));
}

export function canStack(base: typeof Dex, engine: string, id: string) {
	const own = base.mod(engine);
	const root = base.mod(`gen${own.gen}`);
	if (own === root || !base.dexes[id] || isBuiltDex(id)) return false;
	const mod = base.mod(id);
	if (mod === own || mod === root || mod.gen !== own.gen || base.mod(mod.parentMod) !== root) return false;
	return (id.startsWith('champions') ? ['Pokedex'] : ['Pokedex', 'Learnsets']).every(table => {
		const entries: AnyObject = (mod.data as AnyObject)[table];
		return Object.keys(entries).every(id => entries[id] === (root.data as AnyObject)[table][id]);
	});
}

const stacked = new Set<string>();

function stackedEngine(base: typeof Dex, engine: string) {
	base.mod('base');
	if (base.dexes[engine]) return base.mod(engine);
	const modid = Object.keys(base.dexes).find(id => engine.startsWith(id) && base.dexes[engine.slice(id.length)] &&
		canStack(base, engine.slice(id.length), id));
	if (!modid) return base.mod(engine);
	const own = base.mod(engine.slice(modid.length));
	const mod: AnyObject = base.mod(modid).data;
	const root: AnyObject = base.mod(`gen${own.gen}`).data;
	const champions = modid.startsWith('champions');
	const skips: string[] = (own.data.Scripts as AnyObject).engineSkips || [];
	const dex = new base.ModdedDex(engine);
	dex.parentMod = own.currentMod;
	dex.gen = own.gen;
	const dataCache: AnyObject = { ...own.data, Learnsets: { ...own.data.Learnsets } };
	for (const table of STACKED_TABLES) {
		if (champions && table === 'FormatsData') continue;
		const target: AnyObject = dataCache[table] = { ...dataCache[table] };
		for (const id in mod[table]) {
			const entry = mod[table][id];
			const original = root[table][id];
			if (entry === original || (table === 'Scripts' && (skips.includes(id) ||
				(STACKED_SKIPPED.includes(id) && !(champions && id === 'init'))))) {
				continue;
			}
			if (!isObject(entry) || !isObject(target[id])) {
				target[id] = entry;
				continue;
			}
			target[id] = { ...target[id] };
			for (const key of changedKeys(entry, original)) {
				if ((champions && key === 'isNonstandard') || skips.includes(`${table === 'Scripts' ? id : table}.${key}`)) continue;
				const condition = key === 'condition' && isObject(target[id].condition) && original?.condition &&
					Object.keys(original.condition).every(part => part in entry.condition);
				target[id][key] = condition ? {
					...target[id].condition,
					...Object.fromEntries(changedKeys(entry.condition, original.condition).map(part => [part, entry.condition[part]])),
				} : entry[key];
			}
		}
	}
	dex.dataCache = dataCache as ModdedDex['dataCache'];
	dex.getAlias = alias => own.getAlias(alias);
	dex.forGen = gen => (!gen || gen === dex.gen ? dex : base.forGen(gen));
	base.dexes[engine] = dex;
	stacked.add(engine);
	if (champions) {
		dataCache.Scripts.init.call(dex);
		copyPrevoMoves(dex);
	}
	return dex;
}

export function fusedEngine(base: typeof Dex, engine: string) {
	const original = stackedEngine(base, engine);
	const id = `${original.currentMod}fusions`;
	if (base.dexes[id]) return base.dexes[id];
	const dex = new base.ModdedDex(id);
	dex.parentMod = original.currentMod;
	dex.gen = original.gen;
	const dataCache: AnyObject = { ...original.data };
	fuseEffects(dataCache, base, original.gen);
	fusionChecks(dataCache);
	dex.dataCache = dataCache as ModdedDex['dataCache'];
	dex.getAlias = alias => original.getAlias(alias);
	dex.forGen = gen => (!gen || gen === dex.gen ? dex : base.forGen(gen));
	base.dexes[id] = dex;
	fusedEngines.add(id);
	return dex;
}

function fusionChecks(data: AnyObject) {
	const items: AnyObject = {};
	for (const [id, entry] of Object.entries(data.Items as AnyObject)) {
		let checked: AnyObject | null = null;
		for (const key of Object.keys(entry)) {
			if (typeof entry[key] !== 'function') continue;
			const check = fusionCheck(key, entry[key]);
			if (check !== entry[key]) (checked ||= { ...entry })[key] = check;
		}
		items[id] = checked || entry;
	}
	data.Items = items;
}

function buildEngineDex(hash: string, engine: string, base: typeof Dex) {
	const id = `${engine}engine${hash}`;
	const cached = built.get(id);
	if (cached) {
		cached.refs++;
		return cached.dex;
	}
	const parent = buildDex({ hash }, base, engine);
	const dex = new base.ModdedDex(id);
	dex.parentMod = parent.currentMod;
	dex.gen = parent.gen;
	const dataCache: AnyObject = {};
	for (const [table, entries] of Object.entries(parent.data)) dataCache[table] = { ...entries };
	dex.dataCache = dataCache as ModdedDex['dataCache'];
	dex.getAlias = alias => parent.getAlias(alias);
	dex.forGen = gen => (!gen || gen === dex.gen ? dex : base.forGen(gen));
	base.dexes[id] = dex;
	try {
		try {
			dataCache.Scripts.init?.call(dex);
		} catch {
			for (const [table, entries] of Object.entries(parent.data)) dataCache[table] = { ...entries };
		}
		if (id.startsWith('champions')) copyPrevoMoves(dex, base.mod(engine));
		fusionChecks(dataCache);
	} catch (err) {
		delete base.dexes[id];
		releaseDex(parent);
		throw err;
	}
	built.set(id, { dex, base, refs: 1, parents: [parent] });
	return dex;
}

const LINKS = ['evos', 'otherFormes', 'formeOrder', 'cosmeticFormes'];

function carried(data: DexLayer, from: ModdedDex, to: ModdedDex) {
	const Pokedex: AnyObject = {};
	const Learnsets: AnyObject = {};
	const FormatsData: AnyObject = {};
	for (const [id, entry] of Object.entries(data.Pokedex) as [string, AnyObject][]) {
		const original: AnyObject | undefined = from.data.Pokedex[id];
		const target: AnyObject | undefined = to.data.Pokedex[id];
		Pokedex[id] = original && target ? {
			...target,
			...Object.fromEntries(Object.entries(entry)
				.filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key]))
				.map(([key, value]) => [key, LINKS.includes(key) && target[key] ? [...new Set([...target[key], ...value])] : value])),
		} : entry;
		if (!original || !target) FormatsData[id] = data.FormatsData[id];
	}
	for (const [id, entry] of Object.entries(data.Learnsets)) {
		const learnset: AnyObject = { ...to.data.Learnsets[id]?.learnset };
		for (const [move, sources] of Object.entries(entry.learnset || {})) {
			learnset[move] = [...new Set([...learnset[move] || [], ...sources.map(
				source => `${to.gen}${'MTL'.includes(source.charAt(1)) ? source.slice(1) : 'M'}`
			)])];
		}
		Learnsets[id] = { ...(to.data.Pokedex[id] ? to.data.Learnsets[id] : entry), learnset };
	}
	return { Pokedex, Learnsets, FormatsData };
}

export function buildDex(input: DexData, base = Dex, engine?: string): ModdedDex {
	if ('engine' in input && input.engine) return buildEngineDex(input.hash, input.engine, base);
	const data = 'mod' in input ? input : loadLayer(input.hash);
	const id = `${engine || data.mod}dex${input.hash}`;
	const cached = built.get(id);
	if (cached) {
		cached.refs++;
		return cached.dex;
	}
	const parent = buildBase(data, base, engine || data.mod);
	try {
		const from = parent.gen === base.mod(data.mod).gen ? null : buildBase(data, base, data.mod);
		const { Pokedex, Learnsets, FormatsData } = from ? carried(data, from, parent) : data;
		if (from) releaseDex(from);
		const species = new Set(data.species);
		let inherited: Set<string> | null = null;
		const removed = (table: 'Moves' | 'Abilities' | 'Items') => new Set(data.lists?.[table]?.removed || []);
		const removedMoves = removed('Moves');
		const removedAbilities = removed('Abilities');
		const removedItems = removed('Items');
		const dex = new base.ModdedDex(id);
		dex.parentMod = parent.currentMod;
		dex.gen = parent.gen;
		dex.dataCache = {
			...parent.data,
			Pokedex: linked({ ...parent.data.Pokedex, ...Pokedex }, from ? {} : data.evolutions),
			Learnsets: { ...parent.data.Learnsets, ...Learnsets },
			FormatsData: { ...parent.data.FormatsData, ...FormatsData },
			TypeChart: { ...parent.data.TypeChart, ...data.TypeChart },
			Scripts: {
				...parent.data.Scripts,
				actions: {
					canMegaEvo,
					...parent.data.Scripts.actions,
				},
			},
			Rulesets: {
				...PokeathlonRulesets,
				...parent.data.Rulesets,
				dexpokemon: {
					effectType: 'ValidatorRule',
					name: 'Dex Pokemon',
					desc: "Only Pok&eacute;mon, moves, abilities and items in this dex can be used",
					onValidateSet(set) {
						const { outOfBattleSpecies, tierSpecies } = this.getValidationSpecies(set);
						const fusion = this.ruleTable.has('fusionsmod') && set.fusion ? [this.dex.species.get(set.fusion)] : [];
						inherited ||= inheritedPokedex(data, base);
						for (const forme of [outOfBattleSpecies, tierSpecies, ...fusion]) {
							const formeid = forme.isCosmeticForme ? toID(forme.baseSpecies) : forme.id;
							if (!species.has(formeid) && inherited.has(formeid)) {
								return [`${forme.name} does not exist in this dex.`];
							}
						}
						const problems = set.moves.filter(move => removedMoves.has(toID(move)))
							.map(move => `${this.dex.moves.get(move).name} does not exist in this dex.`);
						if (removedAbilities.has(toID(set.ability))) {
							problems.push(`${this.dex.abilities.get(set.ability).name} does not exist in this dex.`);
						}
						if (removedItems.has(toID(set.item))) problems.push(`${this.dex.items.get(set.item).name} does not exist in this dex.`);
						if (problems.length) return problems;
					},
				},
				officialteratypes: {
					effectType: 'ValidatorRule',
					name: 'Official Tera Types',
					desc: "Pok&eacute;mon can only Terastallize into types from the main games",
					onValidateSet(set) {
						if (set.teraType && !base.data.TypeChart[toID(set.teraType)]) {
							return [`${set.name || set.species}'s Tera type ${set.teraType} is banned.`];
						}
					},
				},
				dexsnapshot: {
					effectType: 'Rule',
					name: 'Dex Snapshot',
					onBegin() {
						this.add('dex', data.hash);
					},
				},
			},
		};
		if (data.effects && (!from || /^gen\d$/.test(data.mod))) resolveEffects(parent, data.effects, dex.dataCache);
		for (const table of ['Moves', 'Abilities', 'Items'] as const) {
			const added = data.lists?.[table]?.added || [];
			if (!added.length) continue;
			const entries: AnyObject = { ...dex.dataCache[table] };
			for (const id of added) {
				if (entries[id]?.isNonstandard) entries[id] = { ...entries[id], isNonstandard: null };
			}
			(dex.dataCache as AnyObject)[table] = entries;
		}
		countCopies(dex.dataCache);
		fusionChecks(dex.dataCache);
		const cosmetic = new Map(Object.entries(data.Pokedex).flatMap(([speciesid, entry]) => (
			(entry.cosmeticFormes || []).map(forme => [toID(forme), speciesid as ID] as const)
		)));
		const own = (alias: ID) => !dex.dataCache!.Pokedex[alias]?.isCosmeticForme &&
			['Pokedex', ...EFFECT_TABLES].some(table => dex.dataCache![table as 'Moves'][alias]);
		dex.getAlias = alias => cosmetic.get(alias) || (own(alias) ? undefined : parent.getAlias(alias));
		dex.forGen = gen => (!gen || gen === dex.gen ? dex : base.forGen(gen));
		const getText = dex.text.get.bind(dex.text);
		dex.text.get = ((effect: any, lang: any) => {
			const text: AnyObject = getText(effect, lang);
			if (!text.shortDesc) return text;
			return { ...text, shortDesc: text.shortDesc.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') };
		}) as typeof dex.text.get;
		base.dexes[id] = dex;
		built.set(id, { dex, base, refs: 1, parents: [parent], data });
		return dex;
	} catch (err) {
		releaseDex(parent);
		throw err;
	}
}

const tiered = new Map<string, { dex: ModdedDex, parent: string }>();

function hashText(text: string) {
	let hash = 5381;
	for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
	return hash.toString(16);
}

function tieredDex(dex: ModdedDex, tiers: AnyObject) {
	const id = `${dex.currentMod}tiers${hashText(JSON.stringify(tiers))}`;
	const cached = tiered.get(id);
	if (cached) return cached.dex;
	const FormatsData: AnyObject = { ...dex.data.FormatsData };
	for (const speciesid of Object.keys(tiers)) {
		const species = dex.species.get(speciesid);
		if (UNSAFE.includes(speciesid) || !isObject(tiers[speciesid]) || !species.exists) continue;
		FormatsData[species.id] = {
			...FormatsData[species.id], tier: species.tier, doublesTier: species.doublesTier, natDexTier: species.natDexTier,
			...tiers[speciesid],
		};
	}
	const child = new Dex.ModdedDex(id);
	child.parentMod = dex.currentMod;
	child.gen = dex.gen;
	child.dataCache = { ...dex.data, FormatsData };
	child.getAlias = alias => dex.getAlias(alias);
	child.forGen = gen => (!gen || gen === dex.gen ? child : dex.forGen(gen));
	Dex.dexes[id] = child;
	tiered.set(id, { dex: child, parent: dex.currentMod });
	return child;
}

export function releaseDex(dex: ModdedDex) {
	const tierParent = tiered.get(dex.currentMod)?.parent;
	if (tierParent) dex = Dex.mod(tierParent);
	const cached = built.get(dex.currentMod);
	if (!cached || --cached.refs > 0) return;
	built.delete(dex.currentMod);
	delete cached.base.dexes[dex.currentMod];
	for (const [id, entry] of tiered) {
		if (entry.parent !== dex.currentMod) continue;
		tiered.delete(id);
		delete Dex.dexes[id];
	}
	for (const parent of cached.parents) releaseDex(parent);
}

const FORMAT_SCRIPTS = ['battle', 'side', 'pokemon', 'actions', 'field', 'queue'];

export function buildFormat(dex: ModdedDex, formatData: FormatData): Format {
	const source = Dex.formats.get(`${(formatData as AnyObject).from || ''}`);
	const code: AnyObject = {};
	for (const [key, value] of source.exists ? Object.entries(source) : []) {
		const hook = /^on\w+(?:Priority|Order|SubOrder)$/.test(key);
		if (typeof value === 'function' || hook || FORMAT_SCRIPTS.includes(key)) code[key] = value;
	}
	const { trunc, ...scripts } = code.battle || {};
	const battle = formatData.debug ? { ...scripts, trunc: Math.trunc } : Object.keys(scripts).length ? scripts : undefined;
	const tiers = (formatData as AnyObject).tiers;
	const formatDex = isObject(tiers) && Object.keys(tiers).length ? tieredDex(dex, tiers) : dex;
	const { engineRules } = formatDex.data.Scripts as ModdedBattleScriptsData;
	const ruleset = ['Dex Pokemon', 'Dex Snapshot', ...engineRules || [], ...formatData.ruleset || []];
	const build = (rules: string[]) => {
		const format = new formatDex.Format({
			...code, ...formatData, battle, effectType: 'Format', mod: formatDex.currentMod, ruleset: rules, baseRuleset: rules,
		});
		if (formatData.id) (format as AnyObject).id = formatData.id;
		return format;
	};
	const isReplaced = (rule: string) => rule.trim().startsWith('!') && FUSION_REPLACEMENTS.includes(toID(rule));
	const probe = ruleset.filter(rule => !isReplaced(rule));
	const format = build(probe);
	const fusionRules = fusionRuleset(formatDex, format);
	if (!fusionRules.length && probe.length === ruleset.length) return format;
	return build([...probe, ...fusionRules, ...ruleset.filter(isReplaced)]);
}

const FUSION_REPEALS: [string, string | null][] = [
	['obtainableabilities', null], ['speciesclause', 'fusionspeciesclause'], ['nicknameclause', null],
];
const FUSION_REPLACEMENTS = FUSION_REPEALS.map(([, replacement]) => replacement).filter(Boolean) as string[];

function fusionRuleset(dex: ModdedDex, format: Format) {
	let ruleTable;
	try {
		ruleTable = dex.formats.getRuleTable(format);
	} catch {
		return [];
	}
	if (!ruleTable.has('fusionsmod')) return [];
	const rules = [];
	for (const [ruleid, replacement] of FUSION_REPEALS) {
		if (!ruleTable.has(ruleid) || (replacement && ruleTable.has(replacement))) continue;
		if (ruleid === 'obtainableabilities' && dex.gen <= 2) continue;
		rules.push(`!${dex.formats.get(ruleid).name}`);
		if (replacement) rules.push(dex.formats.get(replacement).name);
	}
	return rules;
}
