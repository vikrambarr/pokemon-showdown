import { RandomTeams } from '../data/random-battles/gen9/teams';
import { Utils } from '../lib';
import { Dex, toID } from './dex';
import { loadLayer } from './dex-custom';
import type { PRNG, PRNGSeed } from './prng';
import { TeamValidator } from './team-validator';
import type { PokemonSet } from './teams';

const LEVELS: { [tier: string]: number } = {
	'AG': 75, 'Uber': 80, '(Uber)': 80, 'OU': 85, '(OU)': 85, 'UUBL': 90, 'UU': 90, 'RUBL': 95, 'RU': 95, 'NFE': 100, 'LC': 100,
};
const NO_EVS = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
const EVS = { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 };
const IVS = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
const pools = new Map<string, PokemonSet[][]>();

export class RandomDexTeams extends RandomTeams {
	sets: string;
	fused = new Map<PokemonSet, Species>();

	constructor(format: Format, prng: PRNG | PRNGSeed | null) {
		super(format, prng);
		this.sets = (format as AnyObject).sets;
	}

	fullSet(set: PokemonSet): PokemonSet {
		const species = this.dex.species.get(set.species);
		return {
			...set,
			name: set.name || species.baseSpecies,
			moves: [...set.moves],
			evs: Object.values(set.evs || {}).some(Boolean) ? { ...NO_EVS, ...set.evs } : { ...EVS },
			ivs: { ...IVS, ...set.ivs },
			level: set.level || LEVELS[species.tier] || 95,
		};
	}

	getPool() {
		const key = JSON.stringify([
			this.sets, this.format.mod, this.format.id, this.format.gameType, this.format.ruleset,
			this.format.banlist, this.format.unbanlist, this.format.restricted, this.format.customRules,
		]);
		let pool = pools.get(key);
		if (!pool) {
			const validator = new TeamValidator(this.format);
			const { maxLevel } = this.dex.formats.getRuleTable(this.format);
			const bySpecies = new Map<ID, PokemonSet[]>();
			for (const input of (loadLayer(this.sets) as AnyObject).sets as PokemonSet[]) {
				const set = this.fullSet(input);
				if (validator.validateSet({ ...Utils.deepClone(set), level: maxLevel }, {})) continue;
				const id = this.dex.species.get(set.species).id;
				if (!bySpecies.has(id)) bySpecies.set(id, []);
				bySpecies.get(id)!.push(set);
			}
			pool = [...bySpecies.values()];
			if (pools.size >= 20) pools.clear();
			pools.set(key, pool);
		}
		return pool;
	}

	speciesOf(set: PokemonSet) {
		let species = this.fused.get(set);
		if (!species) {
			species = this.dex.species.get(set.species);
			const rule = this.dex.formats.get('fusionsmod');
			if (set.fusion && this.dex.formats.getRuleTable(this.format).has('fusionsmod') && rule.onModifySpecies) {
				const target = {
					m: { fusion: set.fusion }, set, baseAbility: toID(set.ability), ability: toID(set.ability),
					getItem: () => this.dex.items.get(set.item),
				};
				species = (rule.onModifySpecies as any).call({ dex: this.dex }, species, target, null, null) || species;
			}
			this.fused.set(set, species!);
		}
		return species!;
	}

	isVanilla(set: PokemonSet) {
		return Dex.species.get(set.species).exists;
	}

	isAllowed(set: PokemonSet, team: PokemonSet[]) {
		const ruleTable = this.dex.formats.getRuleTable(this.format);
		const value = (rule: string) => Number(ruleTable.valueRules.get(rule));
		const limitFactor = Math.round(this.maxTeamSize / 6) || 1;
		const halves = (member: PokemonSet) => [member.species, member.fusion].filter(Boolean)
			.map(name => this.dex.species.get(name).baseSpecies);
		const taken = team.flatMap(halves);
		if (halves(set).some(name => taken.includes(name))) return false;
		if (ruleTable.has('randommegalimit') && this.dex.items.get(set.item).megaStone &&
			team.filter(member => this.dex.items.get(member.item).megaStone).length >= value('randommegalimit')) return false;
		if (ruleTable.has('randomvanillalimit') && this.isVanilla(set) &&
			team.filter(member => this.isVanilla(member)).length >= value('randomvanillalimit')) return false;
		const species = this.speciesOf(set);
		const others = team.map(member => this.speciesOf(member));
		if (ruleTable.has('randomtypelimit') && species.types.some(type => (
			others.filter(other => other.types.includes(type)).length >= value('randomtypelimit') * limitFactor
		))) return false;
		if (ruleTable.has('randomweaknesslimit') && this.dex.types.names().some(typeName => {
			const typeMod = this.dex.getEffectiveness(typeName, species);
			const typeMods = others.map(other => this.dex.getEffectiveness(typeName, other));
			return (typeMod > 0 && typeMods.filter(mod => mod > 0).length >= value('randomweaknesslimit') * limitFactor) ||
				(typeMod > 1 && typeMods.filter(mod => mod > 1).length >= limitFactor);
		})) return false;
		return true;
	}

	override randomTeam() {
		const ruleTable = this.dex.formats.getRuleTable(this.format);
		const value = (rule: string) => Number(ruleTable.valueRules.get(rule)) || 0;
		const required = `${ruleTable.valueRules.get('randomrequiredmoves') || ''}`.split('/').map(move => toID(move) as string)
			.filter(Boolean);
		const pool = this.getPool().map(sets => [...sets]);
		const team: PokemonSet[] = [];
		const hasMove = (set: PokemonSet) => set.moves.some(move => required.includes(toID(move) as string));
		while (team.length < this.maxTeamSize) {
			const vanilla = team.filter(member => this.isVanilla(member)).length;
			const short = [
				Math.max(0, value('randomvanillaminimum') - vanilla),
				Math.max(0, value('randomcustomminimum') - (team.length - vanilla)),
				required.length && !team.some(hasMove) ? 1 : 0,
			];
			const forced = this.maxTeamSize - team.length <= short[0] + short[1] + short[2];
			const fits = (set: PokemonSet) => !forced || (short[0] > 0 && this.isVanilla(set)) ||
				(short[1] > 0 && !this.isVanilla(set)) || (short[2] > 0 && hasMove(set));
			const groups = pool.filter(sets => sets.some(fits));
			if (!groups.length) throw new Error(`Could not build a random team for ${this.format.name}`);
			const sets = this.sample(groups);
			const set = this.sample(sets.filter(fits));
			sets.splice(sets.indexOf(set), 1);
			const allowed = this.isAllowed(set, team);
			if (allowed || !sets.length) pool.splice(pool.indexOf(sets), 1);
			if (!allowed) continue;
			const shiny = !!set.shiny || (ruleTable.has('randomshinychance') && this.randomChance(1, value('randomshinychance')));
			team.push({ ...set, moves: [...set.moves], evs: { ...set.evs }, ivs: { ...set.ivs }, shiny });
		}
		return team as RandomTeamsTypes.RandomSet[];
	}
}

export function generatorOf(format: Format): typeof RandomDexTeams {
	const mod = (format as AnyObject).generator;
	return mod ? require(`${__dirname}/../data/mods/${mod}/random-teams`).default : RandomDexTeams;
}

export default RandomDexTeams;
