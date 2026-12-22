import { parse } from 'acorn';
import { FS, Utils } from '../../lib';
import { Dex, type ModdedDex } from '../../sim/dex';
import {
	baseEffect, effectSlots, inheritedEffect, isObject, REPLACED, UNSAFE, type EffectEdit, type EffectTable,
} from '../../sim/dex-custom';
import {
	classify, checkSlot, EVENT_SUFFIXES, eventTargets, find, handlersOf, parseHandler, render, STAT_EVENT, type Handler, type Slot,
} from '../../sim/dex-handlers';
import { validateName, type Origin } from './species';

export interface EffectEntry {
	effecttable: EffectTable;
	effectid: ID;
	num: number;
	inheritsfrom: ID | null;
	data: AnyObject;
	code: { [path: string]: string };
	slots?: EffectEdit['slots'];
	events: { [path: string]: string };
	sprites: { [kind: string]: string };
	origin: Origin | null;
	trackdex: ID | null;
}

export const EFFECT_NAMES: { [table in EffectTable]: string } = {
	Moves: 'move', Abilities: 'ability', Items: 'item', Conditions: 'condition',
};

export const GETTERS = {
	Moves: 'moves', Abilities: 'abilities', Items: 'items', Conditions: 'conditions', TypeChart: 'types',
} as const;

type Check = (value: unknown, field: string, data: AnyObject, old: unknown) => unknown;
type Fields = { [field: string]: Check };

const CONTROL = ['name', 'inheritsFrom', 'slots', 'events', 'spriteFrom'];
const EVENT_STATS: { [stat: string]: string } = { Atk: 'atk', SpA: 'spa', Def: 'def', SpD: 'spd', Spe: 'spe' };
const MAX_NUMBER = 1e6;
const REQUIRED: { [table in EffectTable]: string[] } = {
	Moves: ['accuracy', 'basePower', 'category', 'flags', 'pp', 'priority', 'target', 'type'],
	Abilities: ['flags'],
	Items: [],
	Conditions: [],
};
const BLANK: { [table in EffectTable]: AnyObject } = {
	Moves: {
		accuracy: 100, basePower: 0, category: 'Status', pp: 10, priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 }, target: 'normal', type: 'Normal',
	},
	Abilities: { rating: 0, flags: {} },
	Items: { spritenum: 0 },
	Conditions: {},
};

const BASED: EffectTable[] = ['Abilities', 'Items'];

const used = (table: EffectTable, get: (entry: AnyObject) => unknown) => [...new Set(
	Object.values(Dex.data[table] as AnyObject).flatMap(entry => {
		const value = get(entry);
		return Array.isArray(value) ? value : value === undefined ? [] : [value];
	})
)] as string[];

function fail(field: string, message: string): never {
	throw new Chat.ErrorMessage(`"${field}": ${message}`);
}

const bool: Check = (value, field) => {
	if (typeof value !== 'boolean') fail(field, `must be true or false.`);
	return value;
};
const int = (min = -MAX_NUMBER, max = MAX_NUMBER): Check => (value, field) => {
	if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
		fail(field, `must be a whole number from ${min} to ${max}.`);
	}
	return value;
};
const num = (min = -MAX_NUMBER, max = MAX_NUMBER): Check => (value, field) => {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
		fail(field, `must be a number from ${min} to ${max}.`);
	}
	return value;
};
const oneOf = (...options: unknown[]): Check => (value, field) => {
	if (!options.includes(value)) {
		fail(field, `must be one of: ${options.map(option => JSON.stringify(option)).join(', ')}.`);
	}
	return value;
};
let unlimited = false;

const text = (max: number): Check => (value, field) => {
	if (typeof value !== 'string' || !value.trim() || /\p{Cc}/u.test(value.trim()) || (!unlimited && value.length > max)) {
		fail(field, `must be text on one line, at most ${max} characters.`);
	}
	return value.trim();
};
const slot = (kind: Slot['kind'], extra: Partial<Slot> = {}): Check => (value, field, data) => {
	try {
		return checkSlot({ start: 0, end: 0, kind, value: '', ...extra }, value, data);
	} catch (e: any) {
		fail(field, e.message);
	}
};
const either = (...checks: Check[]): Check => (value, field, data, old) => {
	let error;
	for (const check of checks) {
		try {
			return check(value, field, data, old);
		} catch (e) {
			error = e;
		}
	}
	throw error;
};
const list = (check: Check, max = MAX_NUMBER): Check => (value, field, data) => {
	if (!Array.isArray(value) || !value.length || value.length > max) fail(field, `must be a list of 1 to ${max} entries.`);
	return value.map((entry, i) => check(entry, `${field}.${i}`, data, undefined));
};
const record = (key: Check, check: Check): Check => (value, field, data) => {
	if (!isObject(value)) fail(field, `must be an object.`);
	const result: AnyObject = {};
	for (const name of Object.keys(value)) {
		const id = key(name, `${field} key`, data, undefined) as string;
		result[id] = value[name] === null ? null : check(value[name], `${field}.${id}`, data, undefined);
	}
	return result;
};
const object = (fields: Fields): Check => (value, field, data, old) => {
	if (!isObject(value)) fail(field, `must be an object.`);
	return checkFields(value, isObject(old) ? old : undefined, fields, `${field}.`, data);
};

const type = slot('type');
const category = slot('category');
const stat = slot('stat', { value: 'atk' });
const status = slot('status');
const condition = slot('ref', { tables: ['Conditions', 'Moves', 'Abilities', 'Items'], form: 'id' });
const move = slot('ref', { tables: ['Moves'], form: 'name' });
const species = slot('ref', { tables: ['Pokedex'], form: 'name' });
const boosts = record(slot('stat', { value: 'atk', key: true }), int());
const fraction = list(int(), 2);
const animMove: Check = (value, field) => {
	if (typeof value !== 'string' || !Object.hasOwn(Dex.data.Moves, value)) fail(field, `must be a move ID.`);
	return value;
};
const exact = (fields: Fields, required: string[] = []): Check => (value, field, data) => {
	if (!isObject(value)) fail(field, `must be an object.`);
	for (const key of required) {
		if (value[key] === undefined) fail(`${field}.${key}`, `is required.`);
	}
	return Object.fromEntries(Object.keys(value).map(key => {
		if (!Object.hasOwn(fields, key)) fail(`${field}.${key}`, `is not a valid field.`);
		return [key, fields[key](value[key], `${field}.${key}`, data, undefined)];
	}));
};
export const ANIM_EFFECTS = [
	'wisp', 'purplewisp', 'waterwisp', 'mudwisp', 'blackwisp', 'fireball', 'bluefireball', 'icicle', 'pinkicicle',
	'lightning', 'rocks', 'rock1', 'rock2', 'rock3', 'leaf1', 'leaf2', 'bone', 'caltrop', 'greenmetal1', 'greenmetal2',
	'poisoncaltrop', 'shadowball', 'energyball', 'electroball', 'mistball', 'iceball', 'flareball', 'moon', 'pokeball',
	'fist', 'fist1', 'foot', 'topbite', 'bottombite', 'web', 'leftclaw', 'rightclaw', 'leftslash', 'rightslash',
	'leftchop', 'rightchop', 'angry', 'heart', 'pointer', 'sword', 'impact', 'stare', 'shine', 'feather', 'shell',
	'petal', 'gear', 'alpha', 'omega', 'rainbow', 'zsymbol', 'ultra', 'hitmark',
];
export const ANIM_EASES = [
	'linear', 'swing', 'decel', 'accel', 'ballistic', 'ballistic2', 'ballistic2Back', 'ballistic2Under', 'ballisticUp',
];
export const ANIM_BACKGROUNDS = [
	'bg-space.jpg', 'weather-electricterrain.png', 'weather-hail.png', 'weather-psychicterrain.png',
	'weather-raindance.jpg', 'weather-sunnyday.jpg', 'weather-trickroom.png',
];
const animTime = num(0, 3000);
const animOffset = num(-600, 600);
const animScale = num(0, 6);
const who = oneOf('attacker', 'defender');
const at: Check = (value, field, data) => {
	const result = exact({
		of: who, x: animOffset, left: animOffset, y: animOffset, z: animOffset,
		scale: animScale, xscale: animScale, yscale: animScale, opacity: num(0, 1), time: animTime,
	}, ['of'])(value, field, data, undefined) as AnyObject;
	if (result.x !== undefined && result.left !== undefined) fail(field, `can't have both "x" and "left".`);
	return result;
};
const color: Check = (value, field) => {
	if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) fail(field, `must be a hex color.`);
	return value;
};
const ease = oneOf(...ANIM_EASES);
const after = oneOf('fade', 'explode');
const ANIM_STEPS: { [kind: string]: Check } = {
	move: exact({ move: animMove, on: who }),
	effect: exact({ effect: oneOf(...ANIM_EFFECTS), from: at, to: at, ease, after }, ['from', 'to']),
	copy: exact({ copy: who, from: at, to: at, ease, after }, ['from', 'to']),
	sprite: exact({ sprite: who, to: at, ease, delay: animTime }, ['to']),
	background: exact({
		background: either(color, (value, field, data) => {
			if (!Array.isArray(value) || value.length !== 2) fail(field, `must be a color, two colors or an effect.`);
			return value.map((entry, i) => color(entry, `${field}.${i}`, data, undefined));
		}, exact({ fx: oneOf(...ANIM_BACKGROUNDS) }, ['fx'])),
		duration: animTime, opacity: num(0, 1), delay: animTime,
	}, ['duration']),
	wait: exact({ wait: animTime }),
};
const animSteps: Check = (value, field, data) => {
	if (!Array.isArray(value) || value.length > 32) fail(field, `must be a list of at most 32 steps.`);
	const steps = value.map((step, i) => {
		const kinds = isObject(step) ? Object.keys(ANIM_STEPS).filter(kind => Object.hasOwn(step, kind)) : [];
		if (kinds.length !== 1) fail(`${field}.${i}`, `must be one of: ${Object.keys(ANIM_STEPS).join(', ')}.`);
		return ANIM_STEPS[kinds[0]](step, `${field}.${i}`, data, undefined) as AnyObject;
	});
	let offset = 0;
	const ends = [0];
	const sprites: { [who: string]: number } = {};
	for (const step of steps) {
		if (step.wait !== undefined) offset += step.wait;
		if (step.move) ends.push(offset + 1000);
		if (step.sprite) {
			sprites[step.sprite] = (sprites[step.sprite] || 0) + (step.delay || 0) + (step.to.time ?? 500);
			ends.push(sprites[step.sprite]);
		}
		if (step.background) ends.push((step.delay || 0) + step.duration);
		if (step.from) {
			const extra = step.after === 'explode' ? 200 : step.after === 'fade' ? 100 : 0;
			ends.push(offset + (step.to.time || (step.from.time || 0) + 500) + extra);
		}
	}
	if (Math.max(offset, ...ends) > 3000) fail(field, `must play within 3000 ms.`);
	return steps;
};
const anim: Check = (value, field, data) => {
	if (typeof value === 'string') return animMove(value, field, data, undefined);
	const result = exact({
		steps: animSteps, prepare: either(animMove, animSteps),
	}, ['steps'])(value, field, data, undefined) as AnyObject;
	const steps = [...result.steps, ...Array.isArray(result.prepare) ? result.prepare : []];
	if (!result.steps.length || steps.length > 32) fail(field, `must have 1 to 32 steps.`);
	if (steps.filter(step => step.move).length > 3) fail(field, `can play at most 3 other moves.`);
	if (JSON.stringify(result).length > 4096) fail(field, `must be at most 4096 characters of JSON.`);
	return result;
};
const desc = (short: number) => ({ desc: text(1024), shortDesc: text(short) });
const nonstandard = oneOf(...used('Moves', entry => entry.isNonstandard), 'Custom');
const secondaryFields: Fields = {
	chance: int(), boosts, status, volatileStatus: condition, sideCondition: condition, pseudoWeather: condition,
};
const secondary = object({ ...secondaryFields, self: object(secondaryFields) });
const MOVE_BOOLEANS = [
	'breaksProtect', 'forceSwitch', 'hasSheerForceBoost', 'ignoreAbility', 'ignoreDefensive', 'ignoreEvasion',
	'infiltrates', 'multiaccuracy', 'sleepUsable', 'stealsBoosts', 'thawsTarget', 'tracksTarget', 'willCrit',
];
const OFFICIAL_MOVE_BOOLEANS = [
	'callsMove', 'hasCrashDamage', 'mindBlownRecoil', 'noPPBoosts', 'smartTarget', 'stallingMove', 'struggleRecoil',
];
const OFFICIAL_MOVE_FLAGS = ['charge', 'futuremove'];
const ITEM_BOOLEANS = ['ignoreKlutz', 'isBerry', 'isChoice', 'isPokeball', 'isPrimalOrb'];
const OFFICIAL_ITEM_BOOLEANS = ['isGem'];
export const EDITABLE: { [table in EffectTable]: string[] } = {
	Moves: [
		'accuracy', 'basePower', 'category', 'pp', 'priority', 'type', 'target', 'critRatio', 'flags', 'drain', 'recoil', 'heal',
		'secondary', 'secondaries', 'self', 'boosts', 'selfBoost', 'status', 'volatileStatus', 'sideCondition', 'slotCondition',
		'pseudoWeather', 'weather', 'terrain', 'multihit', 'selfSwitch', 'selfdestruct', 'ignoreImmunity', 'overrideOffensiveStat',
		'overrideDefensiveStat', 'overrideOffensivePokemon', 'overrideDefensivePokemon', 'damage', 'ohko', 'condition',
		...MOVE_BOOLEANS, 'desc', 'shortDesc', 'anim',
	],
	Abilities: ['flags', 'suppressWeather', 'desc', 'shortDesc'],
	Items: [
		'fling', 'naturalGift', 'boosts', 'itemUser', 'forcedForme', 'megaStone', 'zMove', 'zMoveFrom', 'zMoveType',
		'onPlate', 'onMemory', 'onDrive', ...ITEM_BOOLEANS, 'spritenum', 'desc', 'shortDesc',
	],
	Conditions: ['duration', 'counterMax', 'noCopy', 'affectsFainted', 'desc', 'shortDesc'],
};

const FIELDS: { [table in EffectTable]: Fields } = {
	Moves: {
		accuracy: either(oneOf(true), int()), basePower: int(), category, pp: int(), priority: int(),
		type, target: oneOf(...used('Moves', entry => entry.target)), critRatio: int(),
		flags: record(oneOf(...used('Moves', entry => Object.keys(entry.flags))), oneOf(1)),
		drain: fraction, recoil: fraction, heal: fraction, secondary, secondaries: list(secondary), self: secondary,
		boosts, selfBoost: object({ boosts }), status, volatileStatus: condition, sideCondition: condition,
		slotCondition: condition, pseudoWeather: condition, weather: condition, terrain: condition,
		multihit: either(int(2, 10), list(int(1, 10), 2)), selfSwitch: either(bool, oneOf('copyvolatile', 'shedtail')),
		selfdestruct: oneOf('always', 'ifHit'), ignoreImmunity: either(bool, record(type, bool)),
		overrideOffensiveStat: stat, overrideDefensiveStat: stat,
		overrideOffensivePokemon: oneOf('target', 'source'), overrideDefensivePokemon: oneOf('target', 'source'),
		damage: either(int(), oneOf('level')), ohko: either(bool, type),
		zMove: object({
			basePower: int(), effect: oneOf(...used('Moves', entry => entry.zMove?.effect)), boost: boosts,
		}),
		maxMove: object({ basePower: int() }),
		contestType: oneOf(...used('Moves', entry => entry.contestType)), isNonstandard: nonstandard, gen: int(),
		...Object.fromEntries([...MOVE_BOOLEANS, ...OFFICIAL_MOVE_BOOLEANS].map(field => [field, bool])), ...desc(55),
		anim,
	},
	Abilities: {
		rating: num(), suppressWeather: bool, isNonstandard: nonstandard, gen: int(), ...desc(90),
		flags: record(oneOf(...used('Abilities', entry => Object.keys(entry.flags || {}))), oneOf(1)),
	},
	Items: {
		spritenum: int(),
		fling: object({ basePower: int(), status, volatileStatus: condition }),
		naturalGift: object({ basePower: int(), type }), itemUser: list(species), forcedForme: species,
		megaStone: record(species, species), boosts, zMove: either(oneOf(true), move), zMoveFrom: move, zMoveType: type,
		onPlate: type, onMemory: type, onDrive: type, isNonstandard: nonstandard, gen: int(),
		...Object.fromEntries([...ITEM_BOOLEANS, ...OFFICIAL_ITEM_BOOLEANS].map(field => [field, bool])), ...desc(90),
	},
	Conditions: {
		duration: int(), counterMax: int(), noCopy: bool, affectsFainted: bool, ...desc(90),
	},
};

function same(old: unknown, value: unknown, field: string, data: AnyObject) {
	if (typeof old === 'boolean') return bool(value, field, data, old);
	if (typeof old === 'number') return num()(value, field, data, old);
	const kind = typeof old === 'string' ? classify(old, field.split('.').pop()!, Dex.data) : null;
	if (!kind) fail(field, `is not a valid field.`);
	return slot(kind.kind!, { ...kind, value: old as string })(value, field, data, old);
}

function checkFields(
	input: AnyObject, base: AnyObject | undefined, fields: Fields | null, path: string, data: AnyObject
) {
	const result: AnyObject = {};
	for (const key of Object.keys(input)) {
		const field = path + key;
		const value = input[key];
		const old = base?.[key];
		if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(key) || UNSAFE.includes(key)) fail(field, `is not a valid field.`);
		if (typeof old === 'function') fail(field, `is code, and so can't be set directly.`);
		if (value === null) {
			result[key] = null;
		} else if (fields?.[key]) {
			result[key] = fields[key](value, field, data, old);
		} else if (isObject(old) && isObject(value)) {
			result[key] = checkFields(value, old, null, `${field}.`, data);
		} else if (old !== undefined && !isObject(old) && !Array.isArray(old)) {
			result[key] = same(old, value, field, data);
		} else {
			fail(field, `is not a valid field.`);
		}
	}
	return result;
}

export function composeEffect(original: EffectEntry, own: EffectEntry): EffectEntry {
	return {
		...own, inheritsfrom: original.inheritsfrom, data: combine(original.data, own.data), slots: original.slots,
		events: { ...original.events, ...own.events }, sprites: { ...original.sprites, ...own.sprites },
	};
}

function combine(old: AnyObject, input: AnyObject) {
	const result = { ...old };
	for (const key of Object.keys(input)) {
		result[key] = isObject(old[key]) && isObject(input[key]) && !REPLACED.includes(key) ?
			combine(old[key], input[key]) : input[key];
	}
	return result;
}

export function lookupTables(dex: ModdedDex, Pokedex: AnyObject, effects: { [table: string]: Map<ID, AnyObject> }) {
	const data: AnyObject = { ...dex.data, Pokedex: { ...dex.data.Pokedex, ...Pokedex } };
	for (const table in effects) {
		data[table] = { ...dex.data[table as EffectTable] };
		for (const [id, entry] of effects[table]) data[table][id] = { ...dex.data[table as EffectTable][id], ...entry.data };
	}
	return data;
}

function getPath(effect: AnyObject | undefined, path: string) {
	for (const key of path.split('.')) effect = effect?.[key];
	return effect as unknown;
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

function textOf(handler: Handler, edits: { [index: string]: [string | number, string | number] }) {
	let src = handler.src;
	for (const index of Object.keys(edits).map(Number).sort((a, b) => b - a)) {
		const found = handler.slots[index];
		src = src.slice(0, found.start) + render(found, edits[index][1]) + src.slice(found.end);
	}
	return indented(src);
}

const indented = (src: string) => src.replace(/^(?: {2})+/gm, spaces => '\t'.repeat(spaces.length / 2));

function textEdits(fn: unknown, src: string, data: AnyObject) {
	const original = typeof fn === 'function' ? parseHandler(fn, data) : null;
	if (typeof fn === 'function' && !original && indented(fn.toString()) === src) return {};
	const edited = find(src, data);
	if (!original || edited?.slots.length !== original.slots.length) return `can't be read.`;
	const edits: { [index: string]: [string | number, string | number] } = {};
	for (const [index, found] of original.slots.entries()) {
		const to = edited.slots[index].value;
		if (to === found.value) continue;
		try {
			checkSlot(found, to, data);
		} catch (e: any) {
			return e.message as string;
		}
		edits[index] = [found.value, to];
	}
	return tree(textOf(original, edits)) === tree(src) ? edits : `changes more than its values.`;
}

function sameValue(a: unknown, b: unknown) {
	return typeof a === 'string' && typeof b === 'string' ? toID(a) === toID(b) : a === b;
}

function editOf(
	entry: EffectEntry, slots: EffectEdit['slots'] = {}, events: EffectEdit['events'] = {}
): EffectEdit {
	return {
		...(entry.inheritsfrom ? { inherit: entry.inheritsfrom } : {}), data: entry.data, slots,
		...(Object.keys(events).length ? { events } : {}),
	};
}

const lastKey = (path: string) => path.slice(path.lastIndexOf('.') + 1);
const held = (table: EffectTable, path: string) => table !== 'Moves' || path.startsWith('condition.');

const HANDLER_NAME = /^(?!function\b)[\w$]+(?=\s*\()/;
const ownerOf = (path: string) => path.slice(0, path.lastIndexOf('.') + 1);

function setPath(object: AnyObject, path: string, value: unknown) {
	const keys = path.split('.');
	const last = keys.pop()!;
	for (const key of keys) object = object[key] ||= {};
	object[last] = value;
}

function deletePath(object: AnyObject, path: string) {
	const [key, ...rest] = path.split('.');
	if (!isObject(object[key]) || !rest.length) {
		delete object[key];
		return;
	}
	deletePath(object[key], rest.join('.'));
	if (!Object.keys(object[key]).length) delete object[key];
}

export function writeEvents(dex: ModdedDex, entry: EffectEntry, original?: EffectEntry) {
	const { base } = baseEffect(dex, entry.effecttable, entry.effectid, editOf(original || entry));
	const data = Utils.deepClone(entry.data);
	const code = { ...entry.code };
	const fields: AnyObject = {};
	const moves = Object.entries(entry.events).filter(([path]) => typeof getPath(base, path) === 'function');
	for (const [path] of moves) {
		for (const suffix of ['', ...EVENT_SUFFIXES]) {
			if (getPath(base, path + suffix) !== undefined) fields[path + suffix] = null;
			deletePath(data, path + suffix);
		}
		delete code[path];
	}
	for (const [path, event] of moves) {
		const target = ownerOf(path) + event;
		const text = entry.code[path] || indented(`${getPath(base, path) as AnyObject}`);
		code[target] = text.replace(HANDLER_NAME, event);
		delete fields[target];
		for (const suffix of EVENT_SUFFIXES) {
			const value = getPath(entry.data, path + suffix) ?? getPath(base, path + suffix);
			if (value !== getPath(base, target + suffix)) fields[target + suffix] = value ?? null;
			else delete fields[target + suffix];
		}
	}
	for (const path in fields) setPath(data, path, fields[path]);
	return { data, code };
}

export function readEvents(dex: ModdedDex, entry: EffectEntry, data: AnyObject, original?: EffectEntry) {
	const { base } = baseEffect(dex, entry.effecttable, entry.effectid, editOf(original || entry));
	if (!base) return;
	const handlers = handlersOf(base);
	const written = { data: Utils.deepClone(entry.data), code: { ...entry.code } };
	const textFor = (path: string, fn: Function) => {
		const [name] = HANDLER_NAME.exec(fn.toString()) || [];
		return name ? written.code[path].replace(HANDLER_NAME, name) : written.code[path];
	};
	const moves: [string, string, string][] = [];
	for (const target in written.code) {
		const current = getPath(base, target);
		if (typeof current === 'function' && typeof textEdits(current, textFor(target, current), data) !== 'string') continue;
		const found = handlers.find(([path, fn]) => (
			ownerOf(path) === ownerOf(target) && !moves.some(([other]) => other === path) &&
			(getPath(written.data, path) === null || Object.hasOwn(written.code, path)) &&
			eventTargets(lastKey(path), fn, held(entry.effecttable, path)).includes(lastKey(target)) &&
			typeof textEdits(fn, textFor(target, fn), data) !== 'string'
		));
		if (found) moves.push([found[0], target, textFor(target, found[1])]);
	}
	for (const [path, target] of moves) {
		delete entry.code[target];
		for (const each of [path, target]) {
			for (const suffix of ['', ...EVENT_SUFFIXES]) deletePath(entry.data, each + suffix);
		}
	}
	for (const [path, target, text] of moves) {
		entry.events[path] = lastKey(target);
		entry.code[path] = text;
		for (const suffix of EVENT_SUFFIXES) {
			const own = getPath(written.data, target + suffix);
			const value = own === undefined ? getPath(base, target + suffix) : own;
			if (value !== getPath(base, path + suffix)) setPath(entry.data, path + suffix, value ?? null);
		}
	}
}

export function resolveEdits(dex: ModdedDex, entry: EffectEntry, data: AnyObject, stale: string[]) {
	const { base } = baseEffect(dex, entry.effecttable, entry.effectid, editOf(entry));
	const slots: NonNullable<EffectEdit['slots']> = {};
	for (const path in entry.slots) {
		if (Object.hasOwn(entry.code, path)) continue;
		const fn = getPath(base, path);
		const handler = typeof fn === 'function' ? parseHandler(fn, data) : null;
		for (const index in entry.slots[path]) {
			const [from, to] = entry.slots[path][index];
			try {
				if (handler?.slots[Number(index)]?.value !== from) throw new Error(`the code changed`);
				checkSlot(handler.slots[Number(index)], to, data);
				(slots[path] ||= {})[index] = [from, to];
			} catch (e: any) {
				stale.push(`${entry.data.name}: ${path} ${JSON.stringify(from)} to ${JSON.stringify(to)} (${e.message})`);
			}
		}
	}
	for (const path in entry.code) {
		const edits = textEdits(getPath(base, path), entry.code[path], data);
		if (typeof edits === 'string') {
			stale.push(`${entry.data.name}: ${path} ${edits}`);
		} else if (Object.keys(edits).length) {
			slots[path] = edits;
		}
	}
	const events: NonNullable<EffectEdit['events']> = {};
	for (const path in entry.events || {}) {
		const fn = getPath(base, path);
		const targets = typeof fn === 'function' ? eventTargets(lastKey(path), fn, held(entry.effecttable, path)) : [];
		if (targets.includes(entry.events[path])) {
			events[path] = entry.events[path];
		} else {
			stale.push(`${entry.data.name}: ${path} as ${entry.events[path]} (the code changed)`);
		}
	}
	return editOf(entry, slots, events);
}

export function staticEffect(dex: ModdedDex, entry: EffectEntry, data: AnyObject): EffectEntry {
	const { slots, ...own } = entry;
	const { base } = baseEffect(dex, entry.effecttable, entry.effectid, editOf(entry));
	const edits = resolveEdits(dex, entry, data, []).slots!;
	const code = { ...own.code };
	for (const path in slots) {
		const fn = getPath(base, path);
		const handler = typeof fn === 'function' ? parseHandler(fn, data) : null;
		if (handler && edits[path] && !Object.hasOwn(code, path)) code[path] = textOf(handler, edits[path]);
	}
	for (const path in own.events) {
		const fn = getPath(base, path);
		if (typeof fn === 'function' && !Object.hasOwn(code, path)) code[path] = indented(fn.toString());
	}
	return { ...own, code };
}

export function validateEffect(
	input: AnyObject, table: EffectTable, dex: ModdedDex, entries: Map<ID, EffectEntry>, data: AnyObject,
	official = false, original?: EffectEntry, source?: EffectEntry
) {
	unlimited = official;
	try {
		return checkEffect(input, table, dex, entries, data, original, source);
	} finally {
		unlimited = false;
	}
}

function checkEffect(
	input: AnyObject, table: EffectTable, dex: ModdedDex, entries: Map<ID, EffectEntry>, data: AnyObject,
	original?: EffectEntry, source?: EffectEntry
) {
	const what = EFFECT_NAMES[table];
	const name = validateName(input.name, what);
	const effectid = toID(name);
	if (UNSAFE.includes(effectid)) throw new Chat.ErrorMessage(`"${name}" can't be used as a name.`);
	const official = dex.data[table][effectid];
	const old = entries.get(effectid);

	let inheritsfrom = original ? original.inheritsfrom : old ? old.inheritsfrom : null;
	if (input.inheritsFrom !== undefined) {
		if (original) throw new Chat.ErrorMessage(`${name} follows its original, and so can't change what it inherits from.`);
		if (official) throw new Chat.ErrorMessage(`${name} already exists, so it can't inherit from anything.`);
		const baseid = input.inheritsFrom === null ? null : toID(input.inheritsFrom);
		if (baseid !== null && !source && !dex.data[table][baseid]) {
			throw new Chat.ErrorMessage(`The ${what} "${input.inheritsFrom}" does not exist in ${dex.currentMod}.`);
		}
		inheritsfrom = source && !dex.data[table][source.effectid] ? source.inheritsfrom : baseid;
	}
	const base = official || inheritedEffect(dex, table, inheritsfrom).base;
	const fields: AnyObject = {};
	for (const key in input) {
		if (!CONTROL.includes(key)) fields[key] = input[key];
	}
	for (const field of REQUIRED[table]) {
		if (fields[field] === null) throw new Chat.ErrorMessage(`"${field}" can't be removed.`);
	}
	const locked = unlimited ? undefined : Object.keys(fields).find(field => !EDITABLE[table].includes(field));
	if (locked) throw new Chat.ErrorMessage(`"${locked}" can only be changed in official dexes.`);
	const keep = original ? !!old : old?.inheritsfrom === inheritsfrom;
	const from = keep ? old : source;
	if (!unlimited && !base && !original && !from && BASED.includes(table)) {
		throw new Chat.ErrorMessage(`${name} must inherit from another ${what}.`);
	}
	const start = from ? from.data : !base && !original ? BLANK[table] : {};
	const flags = !unlimited && table === 'Moves' && isObject(fields.flags) ? fields.flags : {};
	const current = combine(base || {}, start).flags || {};
	const flag = OFFICIAL_MOVE_FLAGS.find(id => id in flags && !flags[id] !== !current[id]);
	if (flag) throw new Chat.ErrorMessage(`"flags.${flag}" can only be changed in official dexes.`);
	const entry: EffectEntry = {
		effecttable: table, effectid, num: old?.num || 0, inheritsfrom: original ? null : inheritsfrom,
		data: { ...combine(start, checkFields(fields, base, FIELDS[table], '', data)), name: official ? official.name : name },
		code: { ...from?.code }, events: { ...from?.events },
		sprites: (old || source)?.sprites || {}, origin: old?.origin || null, trackdex: old?.trackdex || null,
	};
	if (input.spriteFrom !== undefined) {
		const item = table === 'Items' ? dex.items.get(`${input.spriteFrom}`) : null;
		if (!item?.exists || !dex.data.Items[item.id]) {
			throw new Chat.ErrorMessage(`"spriteFrom" must be an item in ${dex.currentMod}.`);
		}
		entry.data.spritenum = item.spritenum;
		entry.sprites = { ...entry.sprites };
		delete entry.sprites.item;
	}
	if (input.events !== undefined) {
		if (!isObject(input.events)) {
			throw new Chat.ErrorMessage(`"events" must map handlers to stats.`);
		}
		for (const path in input.events) {
			const fn = getPath(base, path);
			const key = lastKey(path);
			const targets = typeof fn === 'function' ? eventTargets(key, fn, held(table, path)) : [];
			if (!targets.length) throw new Chat.ErrorMessage(`"${path}" is not a handler that can work on another stat.`);
			const value = input.events[path];
			const suffix = Object.keys(EVENT_STATS).find(other => EVENT_STATS[other] === toID(value));
			const target = suffix ? key.replace(STAT_EVENT, `on$1Modify${suffix}`) : value;
			if (value === null || target === key) {
				delete entry.events[path];
			} else if (targets.includes(target)) {
				entry.events[path] = target;
			} else {
				throw new Chat.ErrorMessage(`"${value}" is not a valid event for "${path}". Valid events: ${targets.join(', ')}.`);
			}
		}
	}

	const shown = original ? composeEffect(original, entry) : entry;
	const catalogue = effectSlots(dex, table, effectid, editOf(shown), entry.data.name, data);
	for (const { path, handler } of catalogue) {
		if (handler && from?.slots?.[path] && !Object.hasOwn(entry.code, path)) entry.code[path] = textOf(handler, from.slots[path]);
	}
	for (const { path, fn, handler } of catalogue) {
		const followed = shown.slots?.[path] || {};
		if (entry.events[path]) {
			entry.code[path] ||= handler ? textOf(handler, followed) : indented(fn.toString());
		} else if (input.events?.[path] !== undefined && Object.hasOwn(entry.code, path) &&
			JSON.stringify(textEdits(fn, entry.code[path], data)) === JSON.stringify(followed)) {
			delete entry.code[path];
		}
	}
	const inheritedid = inheritedEffect(dex, table, inheritsfrom).baseid;
	const own = (found: Slot) => found.kind === 'ref' && [effectid, inheritedid].includes(toID(found.value));
	const setSlot = (path: string, index: number, value: unknown) => {
		const found = catalogue.find(other => other.path === path);
		const target = found?.handler?.slots[index];
		if (!target) throw new Chat.ErrorMessage(`"${path}:${index}" is not a value you can change.`);
		const pinned = Object.hasOwn(entry.code, path) ? textEdits(found!.fn, entry.code[path], data) : null;
		const followed = shown.slots?.[path] || {};
		const edits = { ...(typeof pinned === 'object' && pinned || followed) };
		if (value === null || sameValue(value, found!.values[index])) {
			delete edits[index];
		} else {
			if (own(target)) {
				throw new Chat.ErrorMessage(`"${path}:${index}" names ${entry.data.name} itself, so it can't be changed.`);
			}
			try {
				edits[index] = [target.value, checkSlot(target, value, data)];
			} catch (e: any) {
				throw new Chat.ErrorMessage(`"${path}:${index}": ${e.message}`);
			}
		}
		if (!entry.events[path] && JSON.stringify(edits) === JSON.stringify(followed)) {
			delete entry.code[path];
		} else {
			entry.code[path] = textOf(found!.handler!, edits);
		}
	};
	if (input.slots !== undefined) {
		if (!isObject(input.slots)) throw new Chat.ErrorMessage(`"slots" must map "handler:number" to a value.`);
		for (const key in input.slots) {
			const split = key.lastIndexOf(':');
			setSlot(key.slice(0, split), Number(key.slice(split + 1)), input.slots[key]);
		}
	}
	return entry;
}

const lineOf = (src: string, start: number, end: number) => {
	const from = src.lastIndexOf('\n', start - 1) + 1;
	const to = src.indexOf('\n', end);
	const line = src.slice(from, to < 0 ? undefined : to);
	const indent = line.length - line.trimStart().length;
	return { line: line.trim(), column: start - from - indent };
};

let engine: [string, string][] | null = null;
export function engineChecks(id: string) {
	engine ||= [...FS('dist/sim').readdirSync().map(file => `sim/${file}`), 'data/rulesets.js']
		.filter(file => file.endsWith('.js') && !['sim/dex-custom.js', 'sim/dex-handlers.js'].includes(file))
		.map(file => [file, FS(`dist/${file}`).readSync()]);
	const pattern = new RegExp(`["']${id}["']`, 'g');
	return engine.map(([file, src]) => ({ file, count: src.match(pattern)?.length || 0 })).filter(entry => entry.count);
}

export function describeEffect(
	dex: ModdedDex, table: EffectTable, effectid: ID, entry: EffectEntry | undefined, data: AnyObject
) {
	const edit: EffectEdit = entry ? resolveEdits(dex, entry, data, []) : { data: {} };
	const name = entry?.data.name || dex.data[table][effectid]?.name;
	const { official, baseid, base } = baseEffect(dex, table, effectid, edit);
	const handlers = effectSlots(dex, table, effectid, edit, name, data).map(({ path, fn, handler, values }) => ({
		path,
		event: edit.events?.[path] || lastKey(path),
		events: eventTargets(lastKey(path), fn, held(table, path)),
		editable: !!handler,
		code: handler?.src,
		slots: handler?.slots.map((found, index) => ({
			index, kind: found.kind, tables: found.tables, condition: found.condition, key: found.key, value: values[index], original: found.value, start: found.start,
			edited: !!edit.slots?.[path]?.[index], length: found.end - found.start, ...lineOf(handler.src, found.start, found.end),
		})) || [],
	}));
	return {
		table, id: effectid, name, official, base: base ? baseid : null, handlers,
	};
}

export function describeText(dex: ModdedDex, table: EffectTable, edit: EffectEdit, id: ID) {
	const { baseid, base } = baseEffect(dex, table, id, edit);
	if (!base || table === 'Conditions') return {};
	const descs = Object.getPrototypeOf(dex.text).get.call(dex.text, dex[GETTERS[table]].get(baseid)) as AnyObject;
	return { desc: edit.data.desc ?? edit.data.shortDesc ?? descs.desc, shortDesc: edit.data.shortDesc ?? descs.shortDesc };
}
