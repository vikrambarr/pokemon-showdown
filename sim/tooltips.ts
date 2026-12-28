import type { Battle } from './battle';
import type { ChoiceRequest } from './side';
import { toID } from './dex';
import { State } from './state';

const STATS = { atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
const HIDDEN_SPREAD = {
	evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
	ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
	nature: 'Serious',
};

function copyBattle(state: string, log: string[], pokemon: Pokemon) {
	const battle = State.deserializeBattle(state);
	battle.attrLastMove = () => {};
	battle.resetRNG();
	const isRevealed = (foe: Pokemon, kind: string, { name }: Ability | Item) => log.some(line => {
		const parts = line.split(/\|| \/ /);
		return parts.some(part => part.endsWith(`: ${foe.name}`)) &&
			[name, `${kind}: ${name}`, `[from] ${kind}: ${name}`].some(part => parts.includes(part));
	});
	const user = battle.getPokemon(pokemon.fullname)!;
	user.storedStats = { ...user.baseStoredStats };
	const foes = user.foes();
	for (const foe of foes) {
		if (foe.illusion) foe.setSpecies(foe.illusion.species);
		if (!isRevealed(foe, 'ability', foe.getAbility())) foe.ability = '' as ID;
		if (!isRevealed(foe, 'item', foe.getItem())) foe.item = '' as ID;
		foe.storedStats = battle.spreadModify(foe.species.baseStats, { ...foe.set, ...HIDDEN_SPREAD });
		foe.hp = Math.ceil(100 * foe.hp / foe.maxhp) * foe.maxhp / 100;
	}
	return { battle, user, foes };
}

function trackEffects(battle: Battle) {
	const text: { [event: string]: string } = {};
	const track = (callback: any, { name, effectType }: Effect) => (...params: any[]) => {
		const { id, modifier } = battle.event;
		const [value] = params;
		const result = callback.apply(battle, params);
		const factor = Number(((result ?? value) * battle.event.modifier / (value * modifier)).toFixed(2));
		if (effectType === 'Status') name = name.toUpperCase();
		if (result === true && value !== true) text[id] = ` (${name})`;
		else if (factor && factor !== 1) text[id] = `${text[id] || ''} (${factor}\u00D7 from ${name})`;
		return result;
	};
	const { findEventHandlers } = battle;
	battle.findEventHandlers = (...args) => findEventHandlers.apply(battle, args).map(handler => (
		typeof handler.callback === 'function' ? { ...handler, callback: track(handler.callback, handler.effect) } : handler
	));
	return { text, track };
}

function getStats(state: string, log: string[], pokemon: Pokemon) {
	const { battle, user, foes } = copyBattle(state, log, pokemon);
	const stats: { [stat: string]: number } = {};
	const move = battle.dex.getActiveMove('');
	let stat: StatIDExceptHP;
	for (stat in STATS) {
		stats[stat] = battle.runEvent(`Modify${STATS[stat]}`, user, foes[0] || user, move, user.getStat(stat, false, true));
	}
	return stats;
}

function getMove(state: string, log: string[], pokemon: Pokemon, id: ID) {
	const basePower: { [slot: string]: [number, string] } = {};
	let data;
	for (const slot of pokemon.foes().keys()) {
		const { battle, user, foes } = copyBattle(state, log, pokemon);
		const foe = foes[slot];
		const results: { [event: string]: any } = {};
		const { text, track } = trackEffects(battle);
		const { runEvent } = battle;
		let isSure = true;
		battle.queue.willMove = () => {
			isSure = false;
			return null;
		};
		battle.random = battle.randomChance = () => {
			if (battle.event?.id) isSure = false;
			return 1 as any;
		};
		battle.sample = items => {
			isSure = false;
			return items[0];
		};
		battle.runEvent = (...args) => {
			const result = runEvent.apply(battle, args);
			if (isSure) results[args[0]] = result;
			return result;
		};

		let move = battle.dex.getActiveMove(id);
		move.hit = 1;
		battle.setActiveMove(move, user, foe);
		move.beforeMoveCallback?.call(battle, user, foe, move);
		battle.singleEvent('ModifyType', move, null, user, foe, move, move);
		battle.singleEvent('ModifyMove', move, null, user, foe, move, move);
		move = battle.runEvent('ModifyType', user, foe, move, move);
		move = battle.runEvent('ModifyMove', user, foe, move, move);
		if (!move || !isSure) return;
		if (move.onBasePower) move.onBasePower = track(move.onBasePower, move);
		battle.singleEvent('TryMove', move, null, user, foe, move);
		battle.singleEvent('PrepareHit', move, null, foe, user, move);
		foe.boosts.evasion = 0;
		user.deductPP(id);
		battle.singleEvent('SourceTryPrimaryHit', user.getItem(), user.itemState, foe, user, move);
		battle.actions.hitStepAccuracy([foe], user, move);
		if (move.category !== 'Status') battle.actions.getDamage(user, foe, move, true);
		if (results.BasePower) basePower[foe.getSlot()] = [results.BasePower, text.BasePower];
		data = {
			type: move.type, category: move.category,
			accuracy: [results.Accuracy, text.Accuracy || text.ModifyAccuracy], basePower,
		};
	}
	return data;
}

export function addTooltips(battle: Battle, requests: ChoiceRequest[]) {
	try {
		const state = JSON.stringify({ ...battle.toJSON(), log: [] });
		for (const pokemon of battle.getAllActive()) {
			const entry: AnyObject = requests[pokemon.side.n].side!.pokemon[pokemon.position];
			if (!pokemon.volatiles['powertrick']) entry.modifiedStats = getStats(state, battle.log, pokemon);
			entry.moveData = {};
			for (const { move, id } of pokemon.getMoves()) entry.moveData[toID(move)] = getMove(state, battle.log, pokemon, id);
		}
	} catch {}
}
