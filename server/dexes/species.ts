import type { ModdedDex } from '../../sim/dex';
import { isObject } from '../../sim/dex-custom';
import type { LearnsetData, SpeciesData, SpeciesFormatsData } from '../../sim/dex-species';

export interface Origin {
	dexid: ID | null;
	dex: string;
	name: string;
}

export interface SpeciesEntry {
	speciesid: ID;
	num: number;
	inheritsfrom: ID | null;
	data: AnyObject;
	learnset: AnyObject;
	sprites: { [kind: string]: string };
	origin: Origin | null;
	trackdex: ID | null;
}

export interface Original {
	species: AnyObject;
	learnset?: AnyObject;
	tiers: AnyObject;
}

const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const COLORS = ['Green', 'Red', 'Blue', 'White', 'Brown', 'Yellow', 'Purple', 'Pink', 'Gray', 'Black'];
const EGG_GROUPS = [
	'Amorphous', 'Bug', 'Ditto', 'Dragon', 'Fairy', 'Field', 'Flying', 'Grass', 'Human-Like',
	'Mineral', 'Monster', 'Undiscovered', 'Water 1', 'Water 2', 'Water 3',
];
const EVO_TYPES = ['trade', 'useItem', 'levelMove', 'levelExtra', 'levelFriendship', 'levelHold', 'other'];
const TIERS = [
	'AG', 'Uber', '(Uber)', 'OU', '(OU)', 'UUBL', 'UU', 'RUBL', 'RU', 'NUBL', 'NU', '(NU)', 'PUBL', 'PU', '(PU)',
	'ZUBL', 'ZU', 'NFE', 'LC', 'Illegal', 'Unreleased',
];
export const TIER_FIELDS = new Map([
	['tier', TIERS],
	['doublesTier', ['DUber', '(DUber)', 'DOU', '(DOU)', 'DBL', 'DUU', '(DUU)', 'NFE', 'LC', 'Illegal', 'Unreleased']],
	['natDexTier', TIERS],
]);
const MOVE_SOURCE_REGEX = /^[1-9][MTLREDSVC][a-zA-Z0-9]*$/;
const LEARNSET_FIELDS = ['eventOnly', 'eventData'];
const REQUIRED_FIELDS = ['types', 'abilities', 'baseStats', 'eggGroups', 'weightkg'];
const MERGED_FIELDS = ['baseStats', 'abilities'];
const NOT_INHERITED = [
	'name', 'num', 'isNonstandard', 'baseSpecies', 'forme', 'formeOrder', 'otherFormes', 'cosmeticFormes',
	'isCosmeticForme', 'changesFrom', 'battleOnly', 'requiredItem', 'requiredItems', 'requiredAbility', 'requiredMove',
	'canGigantamax', 'gmaxUnreleased',
	'prevo', 'evos', 'evoType', 'evoLevel', 'evoItem', 'evoMove', 'evoCondition', 'evoRegion',
];

function fromDex(table: { get: (name: string) => AnyObject }, value: unknown, what: string): string {
	if (typeof value !== 'string') throw new Chat.ErrorMessage(`Each ${what} must be a string.`);
	const entry = table.get(value);
	if (!entry.exists) throw new Chat.ErrorMessage(`"${value}" is not a valid ${what}.`);
	return entry.name;
}

function fromList(value: unknown, options: string[], what: string) {
	const match = typeof value === 'string' &&
		(options.find(entry => entry === value) || options.find(entry => toID(entry) === toID(value)));
	if (!match) throw new Chat.ErrorMessage(`"${value}" isn't a valid ${what}. Valid ${what}s: ${options.join(', ')}.`);
	return match;
}

function number(value: unknown, field: string, min: number, max: number, integer = false) {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
		(integer && !Number.isInteger(value))) {
		throw new Chat.ErrorMessage(`"${field}" must be a${integer ? ' whole' : ''} number from ${min} to ${max}.`);
	}
	return integer ? value : Math.round(value * 1000) / 1000;
}

function text(value: unknown, field: string) {
	if (typeof value !== 'string' || !value.trim()) throw new Chat.ErrorMessage(`"${field}" must be some text.`);
	return value.trim();
}

function list<T>(value: unknown, field: string, each: (entry: unknown) => T) {
	if (!Array.isArray(value) || !value.length) throw new Chat.ErrorMessage(`"${field}" must be a list.`);
	return value.map(each);
}

function relative(value: unknown, field: string, dex: ModdedDex, names: Map<ID, string>) {
	if (typeof value !== 'string') throw new Chat.ErrorMessage(`"${field}" must be a species name.`);
	const name = names.get(toID(value)) || (dex.species.get(value).exists && dex.species.get(value).name);
	if (!name) throw new Chat.ErrorMessage(`"${value}" (${field}) isn't a Pokemon in this dex.`);
	return name;
}

type Field = (value: unknown, dex: ModdedDex, names: Map<ID, string>) => any;

const FIELDS = new Map<string, Field>([
	['types', (value, dex) => {
		const types = list(value, 'types', type => (type === '???' ? type : fromDex(dex.types, type, 'type')));
		if (types.length > 4) throw new Chat.ErrorMessage(`A Pokemon can have at most 4 types.`);
		if (new Set(types).size < types.length) throw new Chat.ErrorMessage(`A Pokemon can't have the same type twice.`);
		const future = types.find(type => dex.types.get(type).isNonstandard === 'Future');
		if (future) throw new Chat.ErrorMessage(`${future} isn't a type in Gen ${dex.gen}.`);
		return types;
	}],
	['baseStats', (value, dex) => {
		if (!value || typeof value !== 'object' || Object.keys(value).some(stat => !STATS.includes(stat))) {
			throw new Chat.ErrorMessage(`"baseStats" must be an object with ${STATS.join(', ')}.`);
		}
		const baseStats: AnyObject = {};
		for (const stat of STATS) baseStats[stat] = number((value as AnyObject)[stat], `baseStats.${stat}`, 0, 255, true);
		if (dex.gen === 1) baseStats.spd = baseStats.spa;
		return baseStats;
	}],
	['abilities', (value, dex) => {
		if (!value || typeof value !== 'object' || Array.isArray(value)) {
			throw new Chat.ErrorMessage(`"abilities" must be an object like {"0": "Levitate", "H": "Sturdy"}.`);
		}
		const abilities: AnyObject = {};
		for (const slot in value) {
			if (!['0', '1', 'H', 'S'].includes(slot)) throw new Chat.ErrorMessage(`"${slot}" isn't an ability slot.`);
			abilities[slot] = fromDex(dex.abilities, (value as AnyObject)[slot], 'ability');
		}
		if (!abilities['0']) {
			abilities['0'] = abilities['1'] || 'No Ability';
			delete abilities['1'];
		}
		return abilities;
	}],
	['eggGroups', value => (Array.isArray(value) && !value.length ? [] : list(value, 'eggGroups', group => (
		EGG_GROUPS.find(entry => toID(entry) === toID(group)) || validateName(group, 'egg group')
	)))],
	['weightkg', value => number(value, 'weightkg', 0, 10000)],
	['heightm', value => number(value, 'heightm', 0.01, 200)],
	['color', value => fromList(value, COLORS, 'color')],
	['gender', value => fromList(value, ['M', 'F', 'N'], 'gender')],
	['genderRatio', value => {
		const { M, F } = (value || {}) as AnyObject;
		if (typeof M !== 'number' || typeof F !== 'number' || M < 0 || F < 0 || Math.abs(M + F - 1) > 0.001) {
			throw new Chat.ErrorMessage(`"genderRatio" must be like {"M": 0.5, "F": 0.5}, adding up to 1.`);
		}
		return { M, F };
	}],
	['prevo', (value, dex, names) => relative(value, 'prevo', dex, names)],
	['evos', (value, dex, names) => {
		if (!Array.isArray(value)) throw new Chat.ErrorMessage(`"evos" must be a list.`);
		return value.map(evo => relative(evo, 'evos', dex, names));
	}],
	['evoType', value => fromList(value, EVO_TYPES, 'evoType')],
	['evoLevel', value => number(value, 'evoLevel', 1, 100, true)],
	['evoItem', (value, dex) => fromDex(dex.items, value, 'item')],
	['evoMove', (value, dex) => fromDex(dex.moves, value, 'move')],
	['evoCondition', value => {
		if (/<[a-z!/?]/i.test(text(value, 'evoCondition'))) throw new Chat.ErrorMessage(`"evoCondition" can't contain HTML.`);
		return text(value, 'evoCondition');
	}],
	['baseSpecies', (value, dex, names) => relative(value, 'baseSpecies', dex, names)],
	['forme', value => validateName(value, 'forme')],
	['cosmeticFormes', value => list(value, 'cosmeticFormes', forme => validateName(forme, 'forme'))],
	['requiredItem', (value, dex) => fromDex(dex.items, value, 'item')],
	['requiredAbility', (value, dex) => fromDex(dex.abilities, value, 'ability')],
	['requiredMove', (value, dex) => fromDex(dex.moves, value, 'move')],
	['battleOnly', (value, dex, names) => (Array.isArray(value) ?
		list(value, 'battleOnly', entry => relative(entry, 'battleOnly', dex, names)) :
		relative(value, 'battleOnly', dex, names))],
	['changesFrom', (value, dex, names) => relative(value, 'changesFrom', dex, names)],
	['sameNumberAs', (value, dex, names) => relative(value, 'sameNumberAs', dex, names)],
	...[...TIER_FIELDS].map(([field, tiers]): [string, Field] => [field, value => fromList(value, tiers, field)]),
	['tags', value => list(value, 'tags', tag => validateName(tag, 'tag'))],
	['maxHP', value => number(value, 'maxHP', 1, 999, true)],
]);

export function validateName(input: unknown, what: string) {
	if (typeof input !== 'string') throw new Chat.ErrorMessage(`A ${what} needs a name.`);
	const name = input.trim();
	if (name.length > 40) throw new Chat.ErrorMessage(`Names can be at most 40 characters.`);
	if (name !== Chat.stripFormatting(name) || /[|,[\]{}@<>&"]/.test(name)) {
		throw new Chat.ErrorMessage(`Names can't contain formatting or any of: | , [ ] { } @ < > & "`);
	}
	if (!/[a-z]/i.test(name)) throw new Chat.ErrorMessage(`Names need at least one letter.`);
	return name;
}

function learnset(input: unknown, dex: ModdedDex, old: AnyObject) {
	if (input === undefined) return old;
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw new Chat.ErrorMessage(`"learnset" must map moves to sources, e.g. {"tackle": ["9L1"]}.`);
	}
	const result = { ...old };
	for (const key in input) {
		const move = dex.moves.get(key);
		if (!move.exists) throw new Chat.ErrorMessage(`"${key}" isn't a move.`);
		const value = (input as AnyObject)[key];
		if (value === null) {
			result[move.id] = null;
			continue;
		}
		result[move.id] = (Array.isArray(value) ? value : [value]).map(source => {
			if (typeof source !== 'string' || !MOVE_SOURCE_REGEX.test(source) || Number(source.charAt(0)) > dex.gen) {
				throw new Chat.ErrorMessage(
					`"${source}" isn't a source for ${move.name}: use a generation up to ${dex.gen}, ` +
					`then one of MTLREDSVC, like "${dex.gen}L1" or "${dex.gen}M".`
				);
			}
			return source;
		});
		if (!result[move.id].length) throw new Chat.ErrorMessage(`${move.name} needs at least one source.`);
	}
	return result;
}

export function validateEntry(
	input: AnyObject, dex: ModdedDex, entries: Map<ID, SpeciesEntry>, built = dex, original?: Original, source?: SpeciesEntry
) {
	const name = validateName(input.name, 'Pokemon');
	const speciesid = toID(name);
	const official: AnyObject | undefined = dex.data.Pokedex[speciesid];
	const officialTiers: AnyObject | undefined = dex.data.FormatsData[speciesid];
	const old = entries.get(speciesid);
	const names = new Map<ID, string>([...entries.values()].map(entry => [entry.speciesid, entry.data.name]));
	names.set(speciesid, name);

	let inheritsfrom = old ? old.inheritsfrom : null;
	if (input.inheritsFrom !== undefined) {
		if (original) throw new Chat.ErrorMessage(`${name} follows its original, so make it static before changing what it inherits from.`);
		if (official) throw new Chat.ErrorMessage(`${official.name} already exists, so it can't inherit from anything.`);
		const base = input.inheritsFrom === null ? null : dex.species.get(input.inheritsFrom);
		if (base && !source && (!base.exists || !dex.data.Pokedex[base.id]?.baseStats)) {
			throw new Chat.ErrorMessage(`"${input.inheritsFrom}" isn't a Pokemon in the dex's world.`);
		}
		inheritsfrom = source ? source.inheritsfrom : base ? base.id : null;
	}

	const data: AnyObject = { ...(old || source)?.data, name: official ? official.name : name };
	if (input.evos) {
		const kept: string[] = (old ? resolveSpecies(dex, old, original) : official)?.evos || [];
		for (const evo of kept) {
			if (!names.has(toID(evo))) names.set(toID(evo), evo);
		}
	}
	for (const field in input) {
		if (['name', 'inheritsFrom', 'learnset'].includes(field)) continue;
		const check = FIELDS.get(field);
		if (!check) {
			throw new Chat.ErrorMessage(`"${field}" isn't something you can set. You can set: ${[...FIELDS.keys()].join(', ')}.`);
		}
		if (input[field] === null && (field === 'prevo' || (!original &&
			(official?.[field] ?? officialTiers?.[field]) !== undefined && !REQUIRED_FIELDS.includes(field)))) {
			data[field] = null;
		} else if (input[field] === null) {
			delete data[field];
		} else {
			data[field] = check(input[field], built, names);
		}
	}
	if (official && (input.baseSpecies !== undefined || input.forme !== undefined)) {
		throw new Chat.ErrorMessage(`${official.name} already exists, so its base species and forme can't change.`);
	}
	if ([data.prevo, ...(Array.isArray(data.evos) ? data.evos : [])].some(other => toID(other) === speciesid)) {
		throw new Chat.ErrorMessage(`${name} can't evolve into itself.`);
	}
	if (data.forme && !data.baseSpecies) throw new Chat.ErrorMessage(`A "forme" needs a "baseSpecies".`);
	if (data.baseSpecies) {
		const prefix = `${data.baseSpecies}-`;
		data.forme ||= name.startsWith(prefix) ? name.slice(prefix.length) : '';
		if (!data.forme) {
			throw new Chat.ErrorMessage(`A forme's name is its base species, a dash, then the forme, like "${prefix}Delta", unless you set "forme".`);
		}
	}
	const base: AnyObject | undefined = original?.species || official || (inheritsfrom ? dex.data.Pokedex[inheritsfrom] : undefined);
	if (original && Array.isArray(data.evos)) {
		const from: string[] = original.species.evos || [];
		const has = (evos: string[], evo: string) => evos.some(other => toID(other) === toID(evo));
		const added = data.evos.filter((evo: string) => !has(from, evo));
		const removed = from.filter(evo => !has(data.evos, evo));
		if (added.length || removed.length) data.evos = { added, removed };
		else delete data.evos;
	}
	for (const field of MERGED_FIELDS) {
		if (!isObject(input[field]) || !isObject(base?.[field])) continue;
		const changed: AnyObject = {};
		for (const key of new Set([...Object.keys(base[field]), ...Object.keys(data[field])])) {
			if (data[field][key] !== base[field][key]) changed[key] = data[field][key] ?? null;
		}
		if (Object.keys(changed).length) data[field] = changed;
		else delete data[field];
	}

	const entry: SpeciesEntry = {
		speciesid, num: old?.num || 0, inheritsfrom, data,
		learnset: learnset(input.learnset, built, (old || source)?.learnset || {}), sprites: (old || source)?.sprites || {},
		origin: old?.origin || null, trackdex: old?.trackdex || null,
	};
	const species = resolveSpecies(dex, entry, original);
	for (const field of REQUIRED_FIELDS) {
		if (species[field] === undefined) {
			throw new Chat.ErrorMessage(`"${field}" is required, unless you set "inheritsFrom" to copy another Pokemon.`);
		}
	}
	return entry;
}

export function copySpecies(dex: ModdedDex, entry: SpeciesEntry, original?: Original): SpeciesEntry {
	const data = original ? resolveSpecies(dex, entry, original) : { ...entry.data };
	for (const field of [...NOT_INHERITED, ...TIER_FIELDS.keys(), ...LEARNSET_FIELDS, 'sameNumberAs', 'gen']) delete data[field];
	return {
		...entry, data, learnset: { ...original?.learnset?.learnset, ...entry.learnset },
		inheritsfrom: original ? null : dex.data.Pokedex[entry.speciesid] ? entry.speciesid : entry.inheritsfrom,
	};
}

export function staticSpecies(dex: ModdedDex, entry: SpeciesEntry, original: Original): SpeciesEntry {
	const data = resolveSpecies(dex, entry, original);
	delete data.num;
	for (const field of [...TIER_FIELDS.keys(), ...LEARNSET_FIELDS, 'sameNumberAs']) {
		const value = entry.data[field] ?? (LEARNSET_FIELDS.includes(field) ? original.learnset?.[field] : original.tiers[field]);
		if (value !== undefined) data[field] = value;
	}
	const moves: AnyObject = { ...original.learnset?.learnset, ...entry.learnset };
	for (const move in dex.data.Pokedex[entry.speciesid] ? dex.data.Learnsets[entry.speciesid]?.learnset : {}) moves[move] ??= null;
	return { ...entry, inheritsfrom: null, data, learnset: moves, trackdex: null };
}

export function resolveSpecies(dex: ModdedDex, entry: SpeciesEntry, original?: Original): AnyObject {
	const data = { ...entry.data };
	for (const field of [...TIER_FIELDS.keys(), ...LEARNSET_FIELDS, 'sameNumberAs']) delete data[field];
	const official = dex.data.Pokedex[entry.speciesid];
	const base: AnyObject = { ...original?.species || official || (entry.inheritsfrom ? dex.data.Pokedex[entry.inheritsfrom] : {}) };
	if (!original && !official) {
		for (const field of NOT_INHERITED) delete base[field];
	}
	for (const field of MERGED_FIELDS) {
		if (!isObject(data[field]) || !isObject(base[field])) continue;
		data[field] = Object.fromEntries(Object.entries({ ...base[field], ...data[field] }).filter(([, value]) => value !== null));
	}
	if (isObject(data.evos)) {
		const { added, removed } = data.evos as { added: string[], removed: string[] };
		const has = (evos: string[], evo: string) => evos.some(other => toID(other) === toID(evo));
		const from: string[] = base.evos || [];
		data.evos = [...from.filter(evo => !has(removed, evo)), ...added.filter(evo => !has(from, evo))];
	}
	if (official) return { ...base, ...data };
	return { ...base, ...data, num: entry.num, gen: dex.gen };
}

export function resolveEntries(dex: ModdedDex, entries: Iterable<SpeciesEntry>, originals = new Map<ID, Original>()) {
	const Pokedex: { [id: string]: SpeciesData } = {};
	const Learnsets: { [id: string]: LearnsetData } = {};
	const FormatsData: { [id: string]: SpeciesFormatsData } = {};
	const all = [...entries];
	for (const entry of all) {
		const id = entry.speciesid;
		const original = originals.get(id);
		Pokedex[id] = resolveSpecies(dex, entry, original) as SpeciesData;
		const base = (original ? original.learnset : dex.data.Learnsets[dex.data.Pokedex[id] ? id : entry.inheritsfrom || ''])?.learnset || {};
		const { sketch, ...moves }: AnyObject = { ...base, ...entry.learnset };
		for (const move of Object.keys(moves)) {
			if (!moves[move]) delete moves[move];
		}
		if (sketch) moves.sketch = sketch;
		if (Object.keys(moves).length || !Pokedex[id].baseSpecies) {
			Learnsets[id] = { ...(original ? original.learnset : dex.data.Pokedex[id] ? dex.data.Learnsets[id] : {}), learnset: moves };
		}
		for (const field of LEARNSET_FIELDS) {
			if (entry.data[field] !== undefined) {
				Learnsets[id] = { ...(Learnsets[id] || dex.data.Learnsets[id]), [field]: entry.data[field] };
			}
		}
		const tiers: AnyObject = original ? { ...original.tiers } :
			dex.data.Pokedex[id] ? { ...dex.data.FormatsData[id] } : { tier: 'OU' };
		for (const field of TIER_FIELDS.keys()) {
			if (entry.data[field]) tiers[field] = entry.data[field];
		}
		if (entry.data.isNonstandard !== undefined) tiers.isNonstandard = entry.data.isNonstandard;
		FormatsData[id] = tiers;
	}
	for (const entry of all) {
		const other = Pokedex[toID(entry.data.sameNumberAs)] || dex.data.Pokedex[toID(entry.data.sameNumberAs)];
		if (other) Pokedex[entry.speciesid].num = other.num;
	}
	const get = (id: ID) => (Pokedex[id] ||= { ...dex.data.Pokedex[id] }) as AnyObject;
	const exists = (name: string) => !!(Pokedex[toID(name)] || dex.data.Pokedex[toID(name)]);
	const chain = (species: AnyObject) => {
		const links = [species];
		while (links.length < 7 && links[0].baseSpecies && links[0].baseSpecies !== links[0].name &&
			exists(links[0].baseSpecies)) {
			links.unshift(get(toID(links[0].baseSpecies)));
		}
		return links;
	};
	const formes = all.filter(entry => entry.data.baseSpecies && !dex.data.Pokedex[entry.speciesid])
		.map(entry => chain(Pokedex[entry.speciesid]))
		.sort((a, b) => a.length - b.length || a[a.length - 1].name.localeCompare(b[b.length - 1].name));
	for (const links of formes) {
		const [root, base, forme] = [links[0], links[links.length - 2], links[links.length - 1]];
		if (!base) continue;
		forme.num = root.num;
		const order: string[] = root.formeOrder || [root.name];
		let at = order.includes(base.name) ? order.indexOf(base.name) + 1 : order.length;
		while (at < order.length && order[at].startsWith(`${base.name}-`)) at++;
		if (!order.includes(forme.name)) root.formeOrder = [...order.slice(0, at), forme.name, ...order.slice(at)];
		if (!base.otherFormes?.includes(forme.name)) base.otherFormes = [...base.otherFormes || [], forme.name];
	}
	return { Pokedex, Learnsets, FormatsData };
}

export function linkEvolutions(
	dex: ModdedDex, Pokedex: AnyObject, species: string[], world: Set<string>, entries: Map<ID, SpeciesEntry>
) {
	const get = (id: string): AnyObject | undefined => Pokedex[id] || dex.data.Pokedex[id];
	const idOf = (name: unknown) => {
		const id = toID(name);
		return get(id) || !dex.species.get(id).exists ? id : dex.species.get(id).id;
	};
	const listed = new Set(species);
	const all = new Set([...Object.keys(dex.data.Pokedex), ...Object.keys(Pokedex)]);
	const inDex = new Set([...all].filter(id => listed.has(id) || !world.has(id)));
	const listing = new Map<string, string[]>();
	for (const id of [...all].sort()) {
		for (const evo of get(id)!.evos || []) {
			const child = idOf(evo);
			if (get(child) || child === id) continue;
			if (!listing.has(child)) listing.set(child, []);
			listing.get(child)!.push(id);
		}
	}
	const parentOf = (id: string): string => {
		const own = entries.get(id as ID)?.data.prevo;
		if (own !== undefined) return idOf(own);
		const data = get(id);
		return data ? idOf(data.prevo) : listing.get(id)?.[0] || '';
	};
	const children = new Map<string, string[]>();
	const prevos = new Map<string, string>();
	for (const id of inDex) {
		const seen = [id];
		let parent = parentOf(id);
		while (parent && !inDex.has(parent) && !seen.includes(parent)) {
			seen.push(parent);
			parent = parentOf(parent);
		}
		if (!parent || seen.includes(parent)) continue;
		prevos.set(id, parent);
		if (!children.has(parent)) children.set(parent, []);
		children.get(parent)!.push(id);
	}
	const baseOf = (id: string) => toID(get(id)!.baseSpecies) || id;
	const evolutions: { [id: string]: { prevo?: string, evos?: string[] } } = {};
	for (const id of listed) {
		const data = get(id);
		if (!data) continue;
		const prevo = prevos.has(id) ? get(prevos.get(id)!)!.name : '';
		const order: string[] = (data.evos || []).map(idOf);
		const rank = (evo: string) => (order.includes(evo) ? order.indexOf(evo) : order.length);
		const kept = order.filter(evo => inDex.has(evo) && prevos.get(evo) !== id &&
			entries.get(evo as ID)?.data.prevo !== null && (!prevos.has(evo) || baseOf(prevos.get(evo)!) === baseOf(id)));
		const evos = [...new Set([...children.get(id) || [], ...kept])].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
			.map(evo => get(evo)!.name);
		const links = {
			...((data.prevo || '') === prevo ? {} : { prevo }), ...((data.evos || []).join() === evos.join() ? {} : { evos }),
		};
		if (Object.keys(links).length) evolutions[id] = links;
	}
	return evolutions;
}
