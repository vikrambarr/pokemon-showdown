import * as vm from 'vm';
import { Utils } from '../lib/utils';
import { Dex, toID, type ModdedDex } from './dex';
import { UNSAFE } from './dex-custom';

export interface DexCode {
	Moves?: { [id: string]: { [path: string]: string } };
	Abilities?: { [id: string]: { [path: string]: string } };
	Items?: { [id: string]: { [path: string]: string } };
	Conditions?: { [id: string]: { [path: string]: string } };
	Rulesets?: { [id: string]: { [path: string]: string } };
	Scripts?: { [path: string]: string };
}

export const STEP_BUDGET = 200_000;
export const STALL_MS = 5000;
export const Sandbox = { active: false };
let steps = STEP_BUDGET;
let lastBeat = Date.now();
const beat = setInterval(() => {
	lastBeat = Date.now();
}, 250);
if (beat.unref) beat.unref();

export function resetSteps() {
	steps = STEP_BUDGET;
}

export function __dexStep() {
	if (--steps >= 0) return;
	if (Sandbox.active) throw new Error(`This dex's code ran too long.`);
	steps = STEP_BUDGET;
	if (Date.now() - lastBeat >= STALL_MS) throw new Error(`This dex's code ran too long.`);
}

export function compileCode(src: string, filename: string): Function {
	const options = { filename, contextExtensions: [{ __dexStep, toID, Utils, Dex }] };
	try {
		return vm.compileFunction(`'use strict'; return (${src});`, [], options)();
	} catch (e) {
		if (!(e instanceof SyntaxError)) throw e;
		const object = vm.compileFunction(`'use strict'; return ({${src}});`, [], options)();
		return object[Object.keys(object)[0]];
	}
}

function place(owner: AnyObject, path: string, fn: Function) {
	const keys = path.split('.');
	const last = keys.pop()!;
	for (const key of [...keys, last]) {
		if (UNSAFE.includes(key)) throw new Error(`${path} can't be set.`);
	}
	for (const key of keys) owner = owner[key] = { ...owner[key] };
	owner[last] = fn;
}

export function applyCode(dex: ModdedDex, code: DexCode) {
	const data = dex.dataCache as AnyObject;
	for (const table of ['Moves', 'Abilities', 'Items', 'Conditions', 'Rulesets'] as const) {
		if (!code[table]) continue;
		data[table] = { ...data[table] };
		for (const [id, paths] of Object.entries(code[table]!)) {
			if (!data[table][id]) throw new Error(`${table} ${id} has code but no entry.`);
			for (const [path, src] of Object.entries(paths)) {
				place(data[table], `${id}.${path}`, compileCode(src, `dex:${table}/${id}/${path}`));
			}
		}
	}
	if (code.Scripts) {
		for (const [path, src] of Object.entries(code.Scripts)) {
			place(data, `Scripts.${path}`, compileCode(src, `dex:Scripts/${path}`));
		}
	}
}
