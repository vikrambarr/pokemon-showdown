import { countsAs } from '../../../sim/counts-as';
import { toID } from '../../../sim/dex';
import { copyEngine, EFFECT_TABLES } from '../../../sim/dex-custom';
import { Field } from '../../../sim/field';
import { Pokemon } from '../../../sim/pokemon';
import { Scripts as Parent } from '../gen9infinitefusion/scripts';

function removeInnates(pokemon: Pokemon, battle: Battle) {
	for (const innate of pokemon.m.activeInnates || []) {
		if (battle.dex.abilities.get(innate).flags['cantsuppress'] || innate === 'neutralizinggas') continue;
		pokemon.removeVolatile('ability:' + toID(innate));
		battle.add('-endability', pokemon, innate);
	}
	pokemon.m.activeInnates = undefined;
	battle.add('-displayabilities', pokemon, pokemon.ability, [pokemon.baseAbility, ...(pokemon.m.innates || [])].join(','));
}

function removeInnate(pokemon: Pokemon, innate: string, battle: Battle) {
	const index = pokemon.m.activeInnates?.indexOf(innate) ?? -1;
	if (index < 0 || battle.dex.abilities.get(innate).flags['cantsuppress'] || innate === 'neutralizinggas') return;
	pokemon.removeVolatile('ability:' + toID(innate));
	battle.add('-endability', pokemon, innate);
	pokemon.m.activeInnates.splice(index, 1);
	if (!pokemon.m.activeInnates.length) pokemon.m.activeInnates = undefined;
	battle.add('-displayabilities', pokemon, [pokemon.ability, ...(pokemon.m.activeInnates || [])].join(','),
		[pokemon.baseAbility, ...(pokemon.m.innates || [])].join(','));
}

function addActiveInnates(
	pokemon: Pokemon, innates: string[] | undefined, battle: Battle, effect: string, ofPokemon?: string
) {
	for (const innate of innates || []) {
		if (pokemon.m.activeInnates?.includes(innate) || pokemon.ability === toID(innate)) continue;
		if (battle.dex.abilities.get(innate).flags['notrace']) continue;
		pokemon.addVolatile('ability:' + toID(innate));
		pokemon.m.activeInnates = [...(pokemon.m.activeInnates || []), innate];
		if (effect === 'silent') {
			battle.add('-ability', pokemon, innate, '[silent]');
		} else if (ofPokemon) {
			battle.add('-ability', pokemon, innate, `[from] ${effect}`, `[of] ${ofPokemon}`);
		} else {
			battle.add('-ability', pokemon, innate, `[from] ${effect}`);
		}
	}
	battle.add('-displayabilities', pokemon, [pokemon.ability, ...(pokemon.m.activeInnates || [])].join(','),
		[pokemon.baseAbility, ...(pokemon.m.innates || [])].join(','));
}

function swapInnates(source: Pokemon, target: Pokemon, battle: Battle, effect: string) {
	const [sourceInnates, targetInnates] = [source.m.activeInnates, target.m.activeInnates];
	removeInnates(source, battle);
	removeInnates(target, battle);
	addActiveInnates(source, targetInnates, battle, effect);
	addActiveInnates(target, sourceInnates, battle, effect);
}

const InnateAbilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	mummy: {
		inherit: true,
		onDamagingHit(damage, target, source, move) {
			const sourceAbility = source.getAbility();
			if (sourceAbility.flags['cantsuppress'] || sourceAbility.id === 'mummy') {
				return;
			}
			if (this.checkMoveMakesContact(move, source, target, !source.isAlly(target))) {
				if (source.setAbility('mummy', target) && this.ruleTable.has('doubleabilitymod')) removeInnates(source, this);
			}
		},
	},
	neutralizinggas: {
		inherit: true,
		onSwitchIn(pokemon) {
			this.add('-ability', pokemon, 'Neutralizing Gas');
			pokemon.abilityState.ending = false;
			const strongWeathers = ['desolateland', 'primordialsea', 'deltastream'];
			for (const target of this.getAllActive()) {
				if (target.hasItem('Ability Shield')) {
					this.add('-block', target, 'item: Ability Shield');
					continue;
				}
				if (target.volatiles['commanding']) {
					continue;
				}
				if (target.illusion) {
					this.singleEvent('End', this.dex.abilities.get('Illusion'), target.abilityState, target, pokemon, 'neutralizinggas');
				}
				if (target.volatiles['slowstart']) {
					delete target.volatiles['slowstart'];
					this.add('-end', target, 'Slow Start', '[silent]');
				}
				if (strongWeathers.includes(target.getAbility().id)) {
					this.singleEvent('End', this.dex.abilities.get(target.getAbility().id), target.abilityState, target, pokemon, 'neutralizinggas');
				}
				if (this.ruleTable.has('doubleabilitymod')) removeInnates(target, this);
			}
		},
		onEnd(source) {
			if (source.transformed) return;
			for (const pokemon of this.getAllActive()) {
				if (pokemon !== source && pokemon.hasAbility('Neutralizing Gas')) {
					return;
				}
			}
			this.add('-end', source, 'ability: Neutralizing Gas');

			if (source.abilityState.ending) return;
			source.abilityState.ending = true;
			const sortedActive = this.getAllActive();
			this.speedSort(sortedActive);
			for (const pokemon of sortedActive) {
				if (pokemon !== source) {
					if (pokemon.getAbility().flags['cantsuppress']) continue;
					if (pokemon.hasItem('abilityshield')) continue;

					this.singleEvent('Start', pokemon.getAbility(), pokemon.abilityState, pokemon);
					if (pokemon.ability === "gluttony") {
						pokemon.abilityState.gluttony = false;
					}
					if (this.ruleTable.has('doubleabilitymod')) addActiveInnates(pokemon, pokemon.m.innates, this, 'silent');
				}
			}
		},
	},
	powerofalchemy: {
		inherit: true,
		onAllyFaint(ally) {
			const pokemon = this.effectState.target;
			if (!pokemon.hp) return;
			const banned = [pokemon.ability, ...(pokemon.m.activeInnates || [])];
			const possibleAbilities = [ally.ability, ...(ally.m.innates || [])]
				.filter(val => !this.dex.abilities.get(val).flags['noreceiver'] && val !== 'noability' && !banned.includes(val));
			if (!possibleAbilities.length) return;
			const ability = this.dex.abilities.get(possibleAbilities[this.random(possibleAbilities.length)]);
			if (pokemon.ability === 'powerofalchemy') {
				pokemon.setAbility(ability, ally);
			} else {
				removeInnate(pokemon, 'Power of Alchemy', this);
				addActiveInnates(pokemon, [ability.name], this, 'ability: Power of Alchemy', ally.fullname);
			}
		},
	},
	receiver: {
		inherit: true,
		onAllyFaint(ally) {
			const pokemon = this.effectState.target;
			if (!pokemon.hp) return;
			const banned = [pokemon.ability, ...(pokemon.m.activeInnates || [])];
			const possibleAbilities = [ally.ability, ...(ally.m.innates || [])]
				.filter(val => !this.dex.abilities.get(val).flags['noreceiver'] && val !== 'noability' && !banned.includes(val));
			if (!possibleAbilities.length) return;
			const ability = this.dex.abilities.get(possibleAbilities[this.random(possibleAbilities.length)]);
			if (pokemon.ability === 'receiver') {
				pokemon.setAbility(ability, ally);
			} else {
				removeInnate(pokemon, 'Receiver', this);
				addActiveInnates(pokemon, [ability.name], this, 'ability: Receiver', ally.fullname);
			}
		},
	},
	trace: {
		inherit: true,
		onUpdate(pokemon) {
			if (!this.effectState.seek) return;
			const doubleAbility = this.ruleTable.has('doubleabilitymod');
			const possibleTargets = pokemon.adjacentFoes().filter(
				target => (!target.getAbility().flags['notrace'] && target.ability !== 'noability') ||
					(doubleAbility && (target.m.activeInnates || []).some(
						(innate: string) => !this.dex.abilities.get(innate).flags['notrace']
					))
			);
			if (!possibleTargets.length) return;

			const target = this.sample(possibleTargets);
			if (!target.getAbility().flags['notrace'] && target.ability !== 'noability') {
				if (pokemon.ability === 'trace') {
					pokemon.setAbility(target.getAbility(), target);
				} else {
					removeInnate(pokemon, 'Trace', this);
					addActiveInnates(pokemon, [target.getAbility().name], this, 'ability: Trace', target.fullname);
				}
			}
			if (doubleAbility) {
				removeInnate(pokemon, 'Trace', this);
				addActiveInnates(pokemon, target.m.activeInnates, this, 'ability: Trace', target.fullname);
			}
		},
	},
	wanderingspirit: {
		inherit: true,
		onDamagingHit(damage, target, source, move) {
			if (!this.checkMoveMakesContact(move, source, target) || this.skillSwap(source, target) !== undefined) return;
			if (this.ruleTable.has('doubleabilitymod')) swapInnates(source, target, this, 'ability: Wandering Spirit');
		},
	},
};

const InnateMoves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	gastroacid: {
		inherit: true,
		condition: {
			inherit: true,
			onStart(pokemon) {
				if (pokemon.hasItem('Ability Shield')) return false;
				this.add('-endability', pokemon);
				this.singleEvent('End', pokemon.getAbility(), pokemon.abilityState, pokemon, pokemon, 'gastroacid');
				if (this.ruleTable.has('doubleabilitymod')) removeInnates(pokemon, this);
			},
		},
	},
	worryseed: {
		inherit: true,
		onHit(target, source) {
			const oldAbility = target.setAbility('insomnia');
			if (!oldAbility) return oldAbility as false | null;
			if (target.status === 'slp') target.cureStatus();
			if (this.ruleTable.has('doubleabilitymod')) removeInnates(target, this);
		},
	},
	simplebeam: {
		inherit: true,
		onHit(target, source) {
			const oldAbility = target.setAbility('simple');
			if (!oldAbility) return oldAbility as false | null;
			if (this.ruleTable.has('doubleabilitymod')) removeInnates(target, this);
		},
	},
	entrainment: {
		inherit: true,
		onHit(target, source) {
			const oldAbility = target.setAbility(source.ability, source);
			if (!oldAbility) return oldAbility as false | null;
			if (!target.isAlly(source)) target.volatileStaleness = 'external';
			if (this.ruleTable.has('doubleabilitymod')) {
				removeInnates(target, this);
				addActiveInnates(target, source.m.activeInnates, this, 'move: Entrainment');
			}
		},
	},
	roleplay: {
		inherit: true,
		onHit(target, source) {
			const oldAbility = source.setAbility(target.ability, target);
			if (!oldAbility) return oldAbility as false | null;
			if (this.ruleTable.has('doubleabilitymod')) {
				removeInnates(source, this);
				addActiveInnates(source, target.m.activeInnates, this, 'move: Role Play');
			}
		},
	},
	skillswap: {
		inherit: true,
		onHit(target, source, move) {
			const result = this.skillSwap(source, target);
			if (result !== undefined || !this.ruleTable.has('doubleabilitymod')) return result;
			swapInnates(source, target, this, 'move: Skill Swap');
		},
	},
};

export const Scripts: ModdedBattleScriptsData = {
	inherit: 'gen7',
	gen: 7,
	engineRules: ['Fusions Mod'],
	fusionMoves: Parent.fusionMoves,
	mysteryGiftMoves: Parent.mysteryGiftMoves,
	init() {
		Parent.init!.call(this);
		copyEngine(this, 'gen9infinitefusion', EFFECT_TABLES);
		const innates: { [table: string]: AnyObject } = { Abilities: InnateAbilities, Moves: InnateMoves };
		for (const table in innates) {
			const data: AnyObject = this.data[table as 'Moves'];
			for (const id in innates[table]) {
				const { inherit, ...entry } = innates[table][id];
				data[id] = inherit ? { ...data[id], ...entry } : entry;
			}
		}
	},
	field: {
		suppressingWeather() {
			if (Field.prototype.suppressingWeather.call(this)) return true;
			return this.battle.getAllActive().some(pokemon => !pokemon.fainted && !pokemon.ignoringAbility() &&
				pokemon.m.innates?.some((k: string) => this.battle.dex.abilities.get(k).suppressWeather));
		},
	},
	pokemon: {
		hasAbility(ability) {
			if (this.ignoringAbility()) return false;
			if (Array.isArray(ability)) return ability.some(abil => this.hasAbility(abil));
			ability = this.battle.toID(ability);
			return countsAs(this.battle.dex, 'Abilities', this.ability, ability) || !!this.volatiles['ability:' + ability];
		},
		transformInto(pokemon, effect) {
			if (!Pokemon.prototype.transformInto.call(this, pokemon, effect || undefined)) return false;
			if (this.battle.gen > 2) {
				for (const innate of this.m.innates || []) {
					this.removeVolatile('ability:' + innate);
				}
				for (const innate of pokemon.m.innates || []) {
					this.addVolatile('ability:' + innate, this);
				}
			}
			return true;
		},
	},
};
