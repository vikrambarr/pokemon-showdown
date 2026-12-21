import { Battle } from './battle';
import { Dex, toID, type ModdedDex } from './dex';
import { buildFormat } from './dex-custom';
import { countsAs } from './counts-as';
import type { Format, FormatData } from './dex-formats';
import type { Pokemon } from './pokemon';

export interface TooltipMon {
	ident: string;
	species: string;
	fusion?: string;
	level: number;
	gender?: string;
	hp: number;
	maxhp: number;
	status?: string;
	types: string[];
	teraType?: string;
	terastallized?: string;
	ability?: string;
	item?: string;
	boosts: { [stat: string]: number };
	volatiles: string[];
	stats?: { atk: number, def: number, spa: number, spd: number, spe: number };
	speeds?: { min: number, ev0: number, ev84: number, ev252: number, max: number };
	moves: string[];
	timesAttacked?: number;
	activeTurns?: number;
}

export interface TooltipQuery {
	rqid: number;
	gameType: string;
	field: { weather?: string, terrain?: string, pseudoWeather: string[] };
	sides: { conditions: string[], fainted: number, active: (TooltipMon | null)[], mine: boolean }[];
	team: TooltipMon[];
}

interface MoveValues {
	type: string;
	category: string;
	basePower?: { [ident: string]: number };
	accuracy?: number | true;
	priority?: number;
	effectiveness?: { [ident: string]: number };
}

export interface TooltipResult {
	rqid: number;
	moves: { [ident: string]: { [moveid: string]: MoveValues } };
	stats: { [ident: string]: { [stat: string]: number } };
	speed: { [ident: string]: { [range: string]: number } };
}

const STATS = ['atk', 'def', 'spa', 'spd', 'spe'] as const;

function attempt<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

function build(q: TooltipQuery, format: Format, low?: boolean) {
	const battle = new Battle({ format, formatid: format.id, seed: 'gen5,0000000000000000' });
	battle.random = (m?: number, n?: number) => (low ? (n === undefined ? 0 : m!) : (n ?? m ?? 1) - 1);
	battle.randomChance = (numerator: number, denominator: number) => (low ? numerator > 0 : numerator >= denominator);
	const teams = q.sides.map(side => (side.mine ? q.team : side.active.filter(mon => mon) as TooltipMon[]));
	const turnLoop = battle.turnLoop;
	battle.turnLoop = () => {};
	teams.forEach((team, i) => battle.setPlayer(`p${i + 1}` as SideID, {
		team: team.map(mon => ({
			name: mon.ident.slice(mon.ident.indexOf(': ') + 2), species: mon.species, fusion: mon.fusion, level: mon.level,
			gender: mon.gender || '', ability: mon.ability || 'No Ability', item: mon.item || '',
			moves: mon.moves.length ? mon.moves : ['splash'], nature: '', evs: {}, ivs: {}, teraType: mon.teraType,
		})) as PokemonSet[],
	}));
	battle.turnLoop = turnLoop;
	if (battle.requestState === 'teampreview') {
		battle.makeChoices('default', 'default');
	} else {
		battle.turnLoop();
	}
	const mons = new Map<string, [Pokemon, TooltipMon]>();
	battle.sides.forEach((side, i) => side.pokemon.forEach((pokemon, j) => {
		mons.set(teams[i][j].ident, [pokemon, teams[i][j]]);
	}));
	for (const [pokemon, mon] of mons.values()) {
		attempt(() => {
			if (mon.stats) {
				pokemon.baseMaxhp = pokemon.maxhp = mon.maxhp;
				Object.assign(pokemon.storedStats, mon.stats);
				pokemon.speed = mon.stats.spe;
			} else if (low !== undefined) {
				for (const stat of STATS) pokemon.storedStats[stat] = low ? 1 : 999;
				pokemon.speed = pokemon.storedStats.spe;
			}
			pokemon.sethp(pokemon.maxhp === mon.maxhp ? mon.hp : Math.ceil(pokemon.maxhp * mon.hp / mon.maxhp));
			if (mon.terastallized) {
				pokemon.teraType = mon.terastallized;
				battle.actions.terastallize(pokemon);
			}
			if (mon.types.join('/') !== pokemon.getTypes().join('/')) pokemon.setType(mon.types, true);
		});
	}
	attempt(() => {
		const source = battle.sides.find((side, i) => q.sides[i].mine)!.active[0];
		battle.field.clearWeather();
		if (q.field.weather) battle.field.setWeather(q.field.weather, source);
		delete battle.field.weatherState.duration;
		battle.field.clearTerrain();
		if (q.field.terrain) battle.field.setTerrain(q.field.terrain, source);
		delete battle.field.terrainState.duration;
		for (const id of q.field.pseudoWeather) {
			battle.field.addPseudoWeather(id, source);
			delete battle.field.pseudoWeather[toID(id)]?.duration;
		}
	});
	battle.sides.forEach((side, i) => {
		for (const id of q.sides[i].conditions) {
			attempt(() => {
				side.addSideCondition(id, side.active[0]);
				delete side.sideConditions[toID(id)]?.duration;
			});
		}
		side.totalFainted = q.sides[i].fainted;
	});
	for (const [pokemon, mon] of mons.values()) {
		const foe = pokemon.side.foe.active[0];
		if (mon.status) attempt(() => pokemon.setStatus(mon.status!, foe, null, true));
		if (pokemon.isActive) {
			for (const id of mon.volatiles) attempt(() => pokemon.addVolatile(id, foe));
		}
		if (mon.timesAttacked) pokemon.timesAttacked = mon.timesAttacked;
		if (mon.activeTurns !== undefined) pokemon.activeTurns = mon.activeTurns;
	}
	for (const [pokemon, mon] of mons.values()) {
		if (pokemon.status !== toID(mon.status)) attempt(() => pokemon.clearStatus());
		for (const boost in pokemon.boosts) pokemon.boosts[boost as BoostID] = mon.boosts[boost] || 0;
	}
	return { battle, mons };
}

function moveValues(
	battle: Battle, pokemon: Pokemon, moveid: string, targets: Pokemon[], identOf: (target: Pokemon) => string
) {
	const prepare = (target: Pokemon) => {
		let move = battle.dex.getActiveMove(moveid);
		battle.setActiveMove(move, pokemon, target);
		battle.singleEvent('ModifyType', move, null, pokemon, target, move, move);
		battle.singleEvent('ModifyMove', move, null, pokemon, target, move, move);
		move = battle.runEvent('ModifyType', pokemon, target, move, move);
		return battle.runEvent('ModifyMove', pokemon, target, move, move) as ActiveMove;
	};
	const first = prepare(targets[0]);
	const values: MoveValues = { type: first.type, category: first.category };
	values.priority = attempt(() => {
		const base = battle.dex.moves.get(moveid).priority;
		const priority = battle.singleEvent('ModifyPriority', first, null, pokemon, targets[0], null, base);
		return battle.runEvent('ModifyPriority', pokemon, targets[0], first, priority);
	});
	values.accuracy = attempt(() => {
		const move = prepare(targets[0]);
		if (move.ohko) return undefined;
		let accuracy = battle.runEvent('ModifyAccuracy', targets[0], pokemon, move, move.accuracy);
		if (accuracy !== true) {
			const boosts = (target: Pokemon) => battle.runEvent('ModifyBoost', target, null, null, { ...target.boosts });
			const own = move.ignoreAccuracy ? 0 : boosts(pokemon).accuracy;
			const foe = move.ignoreEvasion ? 0 : boosts(targets[0]).evasion;
			const boost = battle.clampIntRange(own - foe, -6, 6);
			if (boost > 0) accuracy = battle.trunc(accuracy * (3 + boost) / 3);
			if (boost < 0) accuracy = battle.trunc(accuracy * 3 / (3 - boost));
		}
		if (
			move.alwaysHit ||
			(countsAs(battle.dex, 'Moves', move.id, 'toxic') && battle.gen >= 8 && pokemon.hasType('Poison')) ||
			(move.target === 'self' && move.category === 'Status')
		) {
			return true;
		}
		return battle.runEvent('Accuracy', targets[0], pokemon, move, accuracy);
	});
	for (const target of targets) {
		if (first.category !== 'Status') {
			const basePower = attempt(() => {
				const move = prepare(target);
				const power = move.basePowerCallback ? move.basePowerCallback.call(battle, pokemon, target, move) : move.basePower;
				return typeof power === 'number' ? battle.runEvent('BasePower', pokemon, target, move, power, true) : undefined;
			});
			if (typeof basePower === 'number' && basePower > 0) (values.basePower ||= {})[identOf(target)] = basePower;
		}
		if (first.category === 'Status' || first.damage || first.damageCallback || first.ohko) continue;
		const effectiveness = attempt(() => {
			const move = prepare(target);
			return target.runImmunity(move) ? 2 ** target.runEffectiveness(move) : 0;
		});
		if (effectiveness !== undefined) (values.effectiveness ||= {})[identOf(target)] = effectiveness;
	}
	return values;
}

export function tooltipFormat(dex: ModdedDex, gameType: GameType, rules: string[]) {
	const formatData = { name: 'Tooltips', gameType } as FormatData;
	const ruleTable = dex.formats.getRuleTable(buildFormat(dex, formatData));
	const ruleset = rules.filter(rule => Dex.formats.get(rule).exists && !ruleTable.has(toID(rule)));
	return buildFormat(dex, { ...formatData, ruleset });
}

export function tooltipValues(q: TooltipQuery, format: Format): TooltipResult {
	const result: TooltipResult = { rqid: q.rqid, moves: {}, stats: {}, speed: {} };
	const built = attempt(() => build(q, format));
	if (!built) return result;
	const mine = built.battle.sides.find((side, i) => q.sides[i].mine)!;
	for (const [ident, [pokemon, mon]] of built.mons) {
		if (pokemon.side === mine) {
			for (const stat of STATS) {
				const value = attempt(() => pokemon.getStat(stat));
				if (value !== undefined) (result.stats[ident] ||= {})[stat] = value;
			}
		} else if (mon.speeds && pokemon.isActive) {
			const speeds = attempt(() => Object.fromEntries(Object.entries(mon.speeds!).map(([range, speed]) => {
				pokemon.storedStats.spe = speed;
				return [range, pokemon.getStat('spe', true)];
			})));
			if (speeds) result.speed[ident] = speeds;
		}
	}
	for (const [ident, [pokemon, mon]] of built.mons) {
		if (!pokemon.isActive || pokemon.side !== mine) continue;
		for (const moveid of mon.moves) {
			const [values, low] = [false, true].map(roll => attempt(() => {
				const { battle, mons } = build(q, format, roll);
				const self = mons.get(ident)![0];
				const foes = self.foes();
				const identOf = (target: Pokemon) => [...mons].find(([, [each]]) => each === target)![0];
				return moveValues(battle, self, moveid, foes.length ? foes : [self], identOf);
			}));
			if (!values || !low || values.type !== low.type || values.category !== low.category) continue;
			for (const key of ['priority', 'accuracy', 'basePower', 'effectiveness'] as const) {
				if (JSON.stringify(values[key]) !== JSON.stringify(low[key])) delete values[key];
			}
			(result.moves[ident] ||= {})[moveid] = values;
		}
	}
	return result;
}
