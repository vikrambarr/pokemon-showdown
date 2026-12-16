import type { SecondaryEffect } from '../../../sim/dex-moves';

declare module '../../../sim/dex-conditions' {
	interface EventMethods {
		readonly onModifySpecies?: (
			this: Battle, species: Species, target?: Pokemon, source?: Pokemon, effect?: Effect
		) => Species | void;
		readonly onEntry?: (this: Battle, pokemon: Pokemon) => void;
		readonly onSeed?: (this: Battle, pokemon: Pokemon) => void;
		readonly onSuppressAbility?: (this: Battle, suppressed: boolean, pokemon: Pokemon) => boolean | void;
		readonly onRevive?: (this: Battle, pokemon: Pokemon) => void;
		readonly onMimicry?: (this: Battle, type: string, pokemon: Pokemon) => string;
		readonly onFieldChange?: (
			this: Battle, change: string, source: Pokemon, target: Pokemon, move: ActiveMove
		) => string | void;
		readonly onChargeMovePriority?: number;
		readonly onAfterMovePriority?: number;
		readonly onEmergencyExitPriority?: number;
	}
	interface Condition {
		mimicry?: string;
		terrain?: string;
		seed?: string;
		seedBoosts?: SparseBoostsTable;
		returnMessage?: string;
		overlay?: {
			damageMods?: { [multiplier: string]: string[] },
			moveMessages?: { [message: string]: string[] },
			typeMods?: { [type: string]: string[] },
		};
		introMessage?: string;
		endMessage?: string;
		fixedMessage?: string;
		weatherBlocksBoosts?: boolean;
		naturePower?: string;
		secretPower?: SecondaryEffect;
		damageMods?: { [multiplier: string]: string[] };
		moveMessages?: { [message: string]: string[] };
		accuracyMods?: { [accuracy: string]: string[] };
		typeMods?: { [type: string]: string[] };
		typeAddOns?: { [type: string]: string[] };
		typeBoosts?: { [multiplier: string]: string[] };
		typeMessages?: { [message: string]: string[] };
		typeConditions?: { [condition: string]: string[] };
		typeExceptions?: { [type: string]: string[] };
		flagBoosts?: { [multiplier: string]: string[] };
		flagMessages?: { [message: string]: string[] };
		statusShields?: string[];
		fieldChange?: { [field: string]: string[] };
		changeMessage?: { [message: string]: string[] };
		changeCounter?: { [field: string]: number };
		counterIncreases?: { [increase: string]: string[] };
		counterMessages?: { [message: string]: string[] };
		keepBackup?: string[];
		gulpMissile?: string;
	}
}

declare module '../../../sim/dex-moves' {
	interface ActiveMove {
		fieldMessages?: string[];
		rolledType?: string;
	}
}

const CIRCUIT_ROLLS = [0.8, 1.5, 0.5, 1.2, 2];
const STRIKER_ROLLS = [0.5, 0.5, 1, 1, 1, 1, 1, 1, 1.5, 1.5, 1.5, 1.5, 2, 2, 3];
const STRIKER_MOVES = [
	'strength', 'woodhammer', 'dualchop', 'heatcrash', 'skydrop', 'bulldoze', 'pound', 'iciclecrash', 'bodyslam', 'stomp',
	'slam', 'gigaimpact', 'smackdown', 'irontail', 'meteormash', 'dragonrush', 'crabhammer', 'bounce', 'heavyslam',
	'magnitude', 'earthquake', 'stompingtantrum', 'brutalswing', 'highhorsepower', 'icehammer', 'dragonhammer',
	'blazekick', 'continentalcrush', 'doubleironbash', 'behemothbash', 'gravapple', 'headlongrush', 'glaiverush',
	'gigatonhammer', 'mightycleave', 'hardpress', 'temperflare', 'supercellslam', 'ivycudgel',
];
const CRYSTAL_ROLLS = ['Fire', 'Water', 'Grass', 'Psychic'];
const OMNI_STATS = ['atk', 'def', 'spa', 'spd', 'spe'];

const PROTECTS = ['protect', 'kingsshield', 'spikyshield', 'banefulbunker', 'obstruct', 'silktrap', 'burningbulwark'];

const CHESS_MOVES = [
	'strength', 'ancientpower', 'psychic', 'continentalcrush', 'secretpower', 'shatteredpsyche', 'barrage',
];

const FLOWER_GARDEN: import('../../../sim/dex-conditions').ModdedConditionData = {
	onEntry(pokemon) {
		const stage = Number(this.effect.id.slice(-1));
		if (stage === 5 ||
			!pokemon.hasAbility(['flowergift', 'flowerveil', 'drought', 'drizzle', 'orichalcumpulse', 'grassysurge'])) {
			return;
		}
		this.add('-ability', pokemon, pokemon.getAbility());
		this.add('-message', `${pokemon.name} grew the garden!`);
		this.field.addPseudoWeather(`flowergarden${Math.min(5, stage + (pokemon.hasAbility('ripen') ? 2 : 1))}`, pokemon);
	},
	onFieldChange(change, source) {
		const stage = Number(this.effect.id.slice(-1));
		if (source.hasAbility('ripen') && stage <= 3 && change === `flowergarden${stage + 1}`) {
			return `flowergarden${stage + 2}`;
		}
		return change;
	},
	onDamagingHit(damage, target) {
		const stage = Number(this.effect.id.slice(-1));
		if (stage === 5 || !target.hasAbility('seedsower')) return;
		this.add('-message', `${target.name} grew the garden!`);
		this.field.addPseudoWeather(`flowergarden${Math.min(5, stage + (target.hasAbility('ripen') ? 2 : 1))}`, target);
	},
	onTerrainChange() {
		if (Number(this.effect.id.slice(-1)) < 5 && this.field.isTerrain('grassyterrain') &&
			this.event.effect?.id === 'seedsower') {
			this.field.clearTerrain();
		}
	},
	onEffectiveness(typeMod, target, type, move) {
		const stage = Number(this.effect.id.slice(-1));
		if (stage >= 2 && type === 'Grass' && this.dex.countsAs('Moves', move.id, 'cut')) return 1;
		if (stage >= 4 && type === 'Grass' && typeMod > 0) return 0;
	},
	onModifyDamage(damage, source, target, move) {
		if (Number(this.effect.id.slice(-1)) >= 3 && !move.ignoreAbility && target.alliesAndSelf()
			.some(ally => ally.hasAbility('flowerveil') && (ally === target || target.hasType('Grass')))) {
			return this.chainModify(0.75);
		}
	},
	onModifyAtk(atk, source, target, move) {
		const stage = Number(this.effect.id.slice(-1));
		if (!['sunnyday', 'desolateland'].includes(source.effectiveWeather()) && source.alliesAndSelf()
			.some(ally => ally.hasAbility('flowergift') && ally.baseSpecies.baseSpecies === 'Cherrim')) {
			this.chainModify(1.5);
		}
		if (source.hasAbility('swarm') && move.type === 'Bug') {
			this.chainModify([1.5, 1.5, 1.8, 1.8, 2][stage - 1] / (source.hp > source.maxhp / 3 ? 1 : 1.5));
		}
		if (source.hasAbility('overgrow') && move.type === 'Grass' && (stage >= 3 ||
			(stage === 2 && source.hp <= Math.floor(source.maxhp * 0.67)))) {
			this.chainModify([1.5, 1.5, 1.5, 1.8, 2][stage - 1] / (source.hp > source.maxhp / 3 ? 1 : 1.5));
		}
	},
	onModifySpA(spa, source, target, move) {
		const stage = Number(this.effect.id.slice(-1));
		if (source.hasAbility('swarm') && move.type === 'Bug') {
			this.chainModify([1.5, 1.5, 1.8, 1.8, 2][stage - 1] / (source.hp > source.maxhp / 3 ? 1 : 1.5));
		}
		if (source.hasAbility('overgrow') && move.type === 'Grass' && (stage >= 3 ||
			(stage === 2 && source.hp <= Math.floor(source.maxhp * 0.67)))) {
			this.chainModify([1.5, 1.5, 1.5, 1.8, 2][stage - 1] / (source.hp > source.maxhp / 3 ? 1 : 1.5));
		}
	},
	onModifySpD(spd, pokemon) {
		if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather()) && pokemon.alliesAndSelf()
			.some(ally => ally.hasAbility('flowergift') && ally.baseSpecies.baseSpecies === 'Cherrim')) {
			return this.chainModify(1.5);
		}
	},
	onModifySpe(spe, pokemon) {
		if (Number(this.effect.id.slice(-1)) >= 4 && pokemon.hasAbility('chlorophyll') &&
			!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) {
			return this.chainModify(2);
		}
	},
	onSetStatus(status, target, source, effect) {
		if (Number(this.effect.id.slice(-1)) < 2 || !target.hasAbility('leafguard') || this.activeMove?.ignoreAbility ||
			['sunnyday', 'desolateland'].includes(target.effectiveWeather())) {
			return;
		}
		if ((effect as Move)?.status) this.add('-immune', target, '[from] ability: Leaf Guard');
		return false;
	},
	onTryAddVolatile(status, target) {
		if (Number(this.effect.id.slice(-1)) >= 2 && status.id === 'yawn' && target.hasAbility('leafguard') &&
			!this.activeMove?.ignoreAbility) {
			this.add('-immune', target, '[from] ability: Leaf Guard');
			return null;
		}
	},
	onChangeBoost(boost, target, source, effect) {
		if (effect?.id !== 'cottondown' || Number(this.effect.id.slice(-1)) < 2) return;
		let stat: BoostID;
		for (stat in boost) boost[stat]! *= 2;
	},
	onModifyMove(move) {
		if (Number(this.effect.id.slice(-1)) === 5 && move.target !== 'self' &&
			(move.flags['powder'] || this.dex.countsAs('Moves', move.id, ['petaldance', 'petalblizzard']))) {
			move.target = 'allAdjacentFoes';
		}
		const stage = Number(this.effect.id.slice(-1));
		if (this.dex.countsAs('Moves', move.id, 'growth')) move.boosts = stage >= 3 ? { atk: 3, spa: 3 } : { atk: 2, spa: 2 };
		if (this.dex.countsAs('Moves', move.id, 'sweetscent') && stage >= 3) {
			move.boosts = { evasion: -2, def: 2 - stage, spd: 2 - stage };
		}
		if (this.dex.countsAs('Moves', move.id, 'rototiller')) {
			move.onHitField = function (target, source) {
				let success = false;
				for (const pokemon of this.getAllActive()) {
					if (pokemon === source || (pokemon.hasType('Grass') && pokemon.isGrounded())) {
						success = !!this.boost({ atk: 2, spa: 2 }, pokemon, source) || success;
					}
				}
				return success;
			};
		}
		if (this.dex.countsAs('Moves', move.id, 'flowershield') && stage >= 2) {
			move.onHitField = function (target, source) {
				let success = false;
				for (const pokemon of this.getAllActive()) {
					if (pokemon === source || pokemon.hasType('Grass')) {
						success = !!this.boost(stage >= 3 ? { def: 2, spd: 2 } : { def: 1, spd: 1 }, pokemon, source, move) || success;
					}
				}
				return success;
			};
		}
		if (this.dex.countsAs('Moves', move.id, 'floralhealing') && stage >= 3) {
			move.onHit = function (target) {
				if (!this.heal(target.baseMaxhp)) {
					this.add('-fail', target, 'heal');
					return this.NOT_FAIL;
				}
			};
		}
	},
	onDamage(damage, target, source, effect) {
		const stage = Number(this.effect.id.slice(-1));
		const trap = target.volatiles['partiallytrapped'];
		if (stage >= 3 && effect?.id === 'partiallytrapped' &&
			this.dex.countsAs('Moves', trap.sourceEffect.id, 'infestation')) {
			return target.baseMaxhp / [6, 4, 3, 2][stage - (trap.boundDivisor === 8 ? 3 : 2)];
		}
	},
	onTryHealPriority: 1,
	onTryHeal(damage, target, source, effect) {
		const stage = Number(this.effect.id.slice(-1));
		if (effect?.id === 'ingrain' && stage >= 2) return damage * (stage >= 4 ? 4 : 2);
	},
	onResidualOrder: 28,
	onResidualSubOrder: 1,
	onResidual(pokemon) {
		if (Number(this.effect.id.slice(-1)) >= 2 && pokemon.hasAbility('harvest') && pokemon.hp && !pokemon.item &&
			this.dex.items.get(pokemon.lastItem).isBerry) {
			pokemon.setItem(pokemon.lastItem);
			pokemon.lastItem = '';
			this.add('-item', pokemon, pokemon.getItem(), '[from] ability: Harvest');
		}
	},
};

const CONCERT_POWERS: { [id: string]: number } = {
	return: 102, frustration: 102, eruption: 150, waterspout: 150, dragonenergy: 150, wringout: 120, crushgrip: 120,
	hardpress: 100, gyroball: 150, magnitude: 150, naturalgift: 100, trumpcard: 200, flail: 200, reversal: 200,
	electroball: 150, lowkick: 120, grassknot: 120, heavyslam: 120, heatcrash: 120, fling: 130, spitup: 300,
};
const CONCERT_VENUE: import('../../../sim/dex-conditions').ModdedConditionData = {
	onFieldStart() {
		if (Number(this.effect.id.slice(-1)) < 3) return;
		for (const pokemon of this.getAllActive()) {
			if (pokemon.status !== 'slp') continue;
			pokemon.cureStatus();
			this.damage(pokemon.baseMaxhp / 4, pokemon);
			this.add('-message', "The Concert's noise could wake up even the dead!");
		}
	},
	onEntry(pokemon) {
		const stage = Number(this.effect.id.slice(-1));
		if (stage >= 3 && pokemon.status === 'slp') {
			pokemon.cureStatus();
			this.damage(pokemon.baseMaxhp / 4, pokemon);
			this.add('-message', "The Concert's noise could wake up even the dead!");
		}
		if (pokemon.hasAbility(['soundproof', 'punkrock', 'heavymetal', 'solidrock', 'rockhead'])) {
			this.add('-message', `${pokemon.name} is accustomed to the music!`);
			this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
		}
		if ((pokemon.hasAbility(['runaway', 'emergencyexit']) && stage >= 2) || (pokemon.hasAbility('rattled') && stage >= 3)) {
			this.add('-message', `${pokemon.name} wants to get away from the noise!`);
			this.boost({ spe: pokemon.hasAbility('rattled') ? 2 : 1 }, pokemon, pokemon, pokemon.getAbility());
		}
		if (pokemon.hasAbility(['plus', 'galvanize', 'heavymetal', 'solidrock', 'punkrock']) && stage < 4) {
			this.add('-ability', pokemon, pokemon.getAbility());
			this.add('-message', `${pokemon.name} is getting the crowd hyped!`);
			this.field.addPseudoWeather(`concertvenue${stage + 1}`, pokemon);
		}
		if (pokemon.hasAbility(['minus', 'klutz']) && stage > 1) {
			this.add('-ability', pokemon, pokemon.getAbility());
			this.add('-message', "The crowd is booing!");
			this.field.addPseudoWeather(`concertvenue${stage - 1}`, pokemon);
		}
	},
	onSetStatus(status, target, source, effect) {
		if (status.id !== 'slp' || Number(this.effect.id.slice(-1)) < 3) return;
		if ((effect as Move)?.status) this.add('-fail', target);
		return false;
	},
	onTryAddVolatile(status, target) {
		if (status.id === 'yawn' && Number(this.effect.id.slice(-1)) >= 3) return null;
	},
	onBasePowerPriority: 30,
	onBasePower(basePower, source, target, move) {
		const stage = Number(this.effect.id.slice(-1));
		const fixed = stage === 4 ? CONCERT_POWERS[Object.keys(CONCERT_POWERS)
			.find(id => this.dex.countsAs('Moves', move.id, id))!] :
			stage === 1 && this.dex.countsAs('Moves', move.id, 'magnitude') ? 10 : undefined;
		const modified = this.modify(fixed || basePower, this.event.modifier);
		if (source.hasAbility('technician') && modified > 60 && modified <= 80) this.chainModify(1.5);
		return fixed;
	},
	onModifyDamage(damage, source, target, move) {
		if (Number(this.effect.id.slice(-1)) === 4 && source.m.hype) return this.chainModify(1 + 0.2 * source.m.hype);
	},
	onModifyMove(move, pokemon) {
		pokemon.m.hype = pokemon.m.hypeMove === move.id && pokemon.moveLastTurnResult ?
			Math.min(5, (pokemon.m.hype || 0) + 1) : 0;
		pokemon.m.hypeMove = move.id;
		if (this.dex.countsAs('Moves', move.id, 'howl')) move.boosts = { atk: 2 };
		if (this.dex.countsAs('Moves', move.id, 'workup')) move.boosts = { atk: 2, spa: 2 };
		if (this.dex.countsAs('Moves', move.id, 'acidarmor')) move.boosts = { def: 3 };
		if (this.dex.countsAs('Moves', move.id, 'growl')) move.boosts = { atk: -2 };
		if (this.dex.countsAs('Moves', move.id, 'screech')) move.boosts = { def: -3 };
		if (this.dex.countsAs('Moves', move.id, 'metalsound')) move.boosts = { spd: -3 };
		if (this.dex.countsAs('Moves', move.id, 'roar')) move.self = { boosts: { atk: 2 } };
		if (this.dex.countsAs('Moves', move.id, 'partingshot')) {
			move.onHit = function (target, source) {
				if (!this.boost({ atk: -2, spa: -2 }, target, source) && !target.hasAbility('mirrorarmor')) {
					delete move.selfSwitch;
				}
			};
		}
		if (this.dex.countsAs('Moves', move.id, 'clangoroussoul')) {
			move.boosts = { atk: 2, def: 2, spa: 2, spd: 2, spe: 2 };
			move.onTry = function (source) {
				if (source.hp <= Math.floor(source.maxhp / 2) || source.maxhp === 1) return false;
			};
			move.onHit = function (source) {
				this.directDamage(Math.floor(source.maxhp / 2));
			};
		}
	},
	onAfterMoveSecondary(target, source, move) {
		const stage = Number(this.effect.id.slice(-1));
		if (stage === 4 || !target.getMoveHitData(move).crit) return;
		this.add('-message', "The critical hit is getting the crowd hyped!");
		this.field.addPseudoWeather(`concertvenue${stage + 1}`, source);
	},
	onAfterMove(source, target, move) {
		if (this.dex.countsAs('Moves', move.id, 'roar') && this.lastSuccessfulMoveThisTurn !== move.id &&
			!this.canSwitch(target.side)) {
			this.boost({ atk: 2 }, source, source, move);
		}
		const stage = Number(this.effect.id.slice(-1));
		if (this.dex.countsAs('Moves', move.id, 'encore') && target?.volatiles['encore'] &&
			this.lastSuccessfulMoveThisTurn === move.id) {
			target.volatiles['encore'].duration = 6;
		}
		if (stage > 1 && this.field.pseudoWeather[this.effect.id] && this.log[this.lastMoveLine]?.includes('[miss]')) {
			this.add('-message', "The crowd is booing!");
			this.field.addPseudoWeather(`concertvenue${stage - 1}`, source);
		}
	},
	onModifyCritRatio(critRatio, source) {
		if (source.volatiles['dragoncheer']) return critRatio + 1;
	},
};

export const Conditions: import('../../../sim/dex-conditions').ModdedConditionDataTable = {
	ptr: {
		name: 'ptr',
		effectType: 'Status',
		onStart(target, source, sourceEffect) {
			if (target.hasType('Rock') || target.hasAbility(['fairyaura', 'darkaura', 'aurabreak', 'roughskin'])) {
				this.add('-immune', target);
				return false;
			}
			if (sourceEffect?.effectType === 'Ability') {
				this.add('-status', target, 'ptr', '[from] ability: ' + sourceEffect.name, `[of] ${source}`);
			} else {
				this.add('-status', target, 'ptr');
			}
		},
		onDisableMove(pokemon) {
			if (pokemon.alliesAndSelf().some(ally => ally.hasAbility('fairyaura'))) return;
			for (const moveSlot of pokemon.moveSlots) {
				if (this.dex.moves.get(moveSlot.id).flags['heal']) {
					pokemon.disableMove(moveSlot.id);
				}
			}
		},
		onBeforeMovePriority: 6,
		onBeforeMove(pokemon, target, move) {
			if (pokemon.alliesAndSelf().some(ally => ally.hasAbility('fairyaura'))) return;
			if (move.flags['heal'] && !move.isZ && !move.isMax) {
				this.add('cant', pokemon, 'move: Heal Block', move);
				return false;
			}
		},
		onTryHeal(damage, target, source, effect) {
			if (target.alliesAndSelf().some(ally => ally.hasAbility('fairyaura'))) return;
			if (target.species.id === 'suicune' && target.hasItem('suicunecrest')) return;
			if (effect && (effect.id === 'zpower' || (effect as Move).isZ)) return damage;
			return false;
		},
		onResidualOrder: 10,
		onResidual(pokemon) {
			if (pokemon.hasAbility('magicguard') || (pokemon.species.id === 'suicune' && pokemon.hasItem('suicunecrest'))) return;
			const damage = pokemon.alliesAndSelf().some(ally => ally.hasAbility('fairyaura')) ?
				Math.floor(pokemon.baseMaxhp / 8) : this.damage(pokemon.baseMaxhp / 8);
			for (const holder of this.getAllActive()) {
				if (holder === pokemon || !holder.hasAbility('darkaura')) continue;
				if (this.getAllActive().some(active => active.hasAbility('aurabreak'))) {
					this.damage(holder.baseMaxhp / 8, holder, pokemon);
				} else if (damage) {
					this.heal(damage, holder, pokemon, 'drain');
				}
			}
		},
	},
	electricterrainoverlay: {
		name: "Electric Terrain Overlay",
		onModifySpA(spa, source) {
			if (source.hasAbility(['plus', 'minus']) && !source.allies().some(ally => ally.hasAbility(['plus', 'minus']))) {
				return this.chainModify(1.5);
			}
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('steadfast')) return this.chainModify(1.5);
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'magnetrise') && this.lastSuccessfulMoveThisTurn === move.id &&
				source.volatiles['magnetrise']) {
				source.volatiles['magnetrise'].duration = 8;
			}
		},
	},
	grassyterrainoverlay: {
		name: "Grassy Terrain Overlay",
		onSetStatus(status, target, source, effect) {
			if (!target.hasAbility('leafguard') || this.activeMove?.ignoreAbility ||
				['sunnyday', 'desolateland'].includes(target.effectiveWeather())) {
				return;
			}
			if ((effect as Move)?.status) this.add('-immune', target, '[from] ability: Leaf Guard');
			return false;
		},
		onTryAddVolatile(status, target) {
			if (status.id === 'yawn' && target.hasAbility('leafguard') && !this.activeMove?.ignoreAbility) {
				this.add('-immune', target, '[from] ability: Leaf Guard');
				return null;
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'razorwind')) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onTryHealPriority: 2,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'ingrain') return damage * 2;
		},
	},
	mistyterrainoverlay: {
		name: "Misty Terrain Overlay",
		onSwitchInPriority: -2,
		onSwitchIn(pokemon) {
			if (pokemon.hasAbility('watercompaction') && !this.field.pseudoWeather['mistyterrainfield']) {
				this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onModifyDamage(damage, source, target, move) {
			if (move.type === 'Poison' && !move.ignoreAbility &&
				target.alliesAndSelf().some(ally => ally.hasAbility('pastelveil'))) {
				return this.chainModify(0.5);
			}
		},
	},
	rainbowoverlay: {
		name: "Rainbow Overlay",
		onFieldEnd() {
			this.add('-message', "The rainbow disappeared.");
		},
		onBasePower(basePower, source, target, move) {
			if (move.type !== 'Normal' || move.category !== 'Special') return;
			this.add('-message', "The rainbow energized the attack!");
			return this.chainModify(1.3);
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['solarbeam', 'solarblade'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onModifyMovePriority: -3,
		onModifyMove(move, pokemon) {
			if (move.type === 'Normal' && move.category === 'Special') {
				move.rolledType = this.sample(this.dex.types.names().filter(type => !['Normal', 'Stellar'].includes(type)));
			}
			const flinches = this.dex.moves.get(move.id).secondaries?.some(secondary => secondary.volatileStatus === 'flinch');
			const grace = pokemon.hasAbility('serenegrace');
			if (grace && flinches) return;
			for (const secondary of move.secondaries || []) {
				if (secondary.volatileStatus === 'flinch' && !flinches && (grace || pokemon.hasAbility('stench'))) continue;
				if (secondary.chance) secondary.chance *= 2;
			}
			if (move.self?.chance) move.self.chance *= 2;
		},
	},
	psychicterrainoverlay: {
		name: "Psychic Terrain Overlay",
		onSwitchInPriority: -2,
		onSwitchIn(pokemon) {
			if (pokemon.hasAbility(['anticipation', 'forewarn']) && !this.field.pseudoWeather['psychicterrainfield']) {
				this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('purepower')) return this.chainModify(0.5);
		},
		onModifySpA(spa, source) {
			if (source.hasAbility('purepower')) return this.chainModify(2);
		},
	},
	deltastream: {
		inherit: true,
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-weather', 'DeltaStream', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-weather', 'DeltaStream');
			}
		},
	},
	chessboard: {
		name: "Chess Board",
		seed: 'syntheticseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Psychic',
		introMessage: "Opening variation set.",
		naturePower: 'ancientpower',
		secretPower: { chance: 30, boosts: { def: -1 } },
		damageMods: {
			1.5: [
				'feint', 'feintattack', 'fakeout', 'suckerpunch', 'firstimpression', 'shadowsneak', 'smartstrike', 'kowtowcleave',
				'thunderclap', 'upperhand', ...CHESS_MOVES.filter(id => id !== 'barrage'),
			],
			2: ['barrage'],
		},
		moveMessages: {
			"En passant!": [
				'feint', 'feintattack', 'fakeout', 'suckerpunch', 'firstimpression', 'shadowsneak', 'smartstrike', 'kowtowcleave',
				'thunderclap', 'upperhand',
			],
			"The chess piece slammed forward!": CHESS_MOVES,
		},
		typeMods: { Rock: CHESS_MOVES },
		statusShields: ['kingsshield', 'obstruct'],
		onSwitchIn(pokemon) {
			const piece = ({
				pawn: "became a Pawn and stormed up the board!",
				king: "became a King and exposed itself!",
				knight: "became a Knight and readied its position!",
				bishop: "became a Bishop and took the diagonal!",
				rook: "became a Rook and took the open file!",
				queen: "became a Queen and was placed on the center of the board!",
			} as { [piece: string]: string })[pokemon.m.piece];
			if (piece) this.add('-message', `${pokemon.name} ${piece}`);
			if (pokemon.m.piece === 'bishop') this.boost({ atk: 1, spa: 1 }, pokemon, pokemon);
			if (['rook', 'queen'].includes(pokemon.m.piece)) this.boost({ def: 1, spd: 1 }, pokemon, pokemon);
			if (pokemon.hasAbility('stall')) this.add('-message', `${pokemon.name} is playing defensively!`);
			if (pokemon.hasAbility(['stall', 'stancechange'])) this.boost({ def: 1 }, pokemon, pokemon);
		},
		onPseudoWeatherChange(target, source, status) {
			if (status.id === 'trickroom') this.field.pseudoWeather.trickroom.duration = 8;
			if (status.id !== 'chessboard') return;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility('stall')) this.add('-message', `${pokemon.name} is playing defensively!`);
				if (pokemon.hasAbility(['stall', 'stancechange'])) this.boost({ def: 1 }, pokemon, pokemon);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, CHESS_MOVES)) {
				if (target.hasAbility(['adaptability', 'anticipation', 'synchronize', 'telepathy'])) this.chainModify(0.5);
				if (target.hasAbility(['oblivious', 'klutz', 'unaware', 'simple', 'defeatist']) || target.volatiles['confusion']) {
					this.chainModify(2);
				}
			}
			const messages = [];
			if (this.dex.countsAs('Moves', move.id, 'poltergeist')) messages.push("The Chess piece came to life!");
			if (source.m.piece === 'queen' || source.hasAbility('queenlymajesty')) {
				messages.push("The Queen is dominating the board!");
				this.chainModify(1.5);
			}
			if (source.m.piece === 'knight' && target.m.piece === 'queen') {
				messages.push("An unblockable attack on the Queen!");
				this.chainModify(3);
			}
			for (const message of messages.filter(text => !move.fieldMessages?.includes(text))) {
				(move.fieldMessages ||= []).push(message);
				this.add('-message', message);
			}
		},
		onModifyCritRatio(critRatio, source, target) {
			if (target.hasAbility(['reckless', 'gorillatactics'])) critRatio++;
			if (target.lastMove &&
				this.dex.countsAs('Moves', target.lastMove.id, ['stompingtantrum', 'thrash', 'outrage', 'ragingfury'])) {
				critRatio++;
			}
			if (source.hasAbility('merciless')) {
				critRatio += [0.8, 0.6, 0.4].filter(fraction => target.hp < target.maxhp * fraction).length;
			}
			return critRatio;
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility(['gorillatactics', 'reckless'])) this.chainModify(1.2);
			if (source.illusion) this.chainModify(1.2);
			if (source.hasAbility('competitive')) {
				this.chainModify(source.hp < source.maxhp * 0.2 ? 2 : 1 + (1 - source.hp / source.maxhp) / 0.8);
			}
		},
		onModifySpA(atk, source) {
			if (source.hasAbility(['gorillatactics', 'reckless'])) this.chainModify(1.2);
			if (source.illusion) this.chainModify(1.2);
			if (source.hasAbility('competitive')) {
				this.chainModify(source.hp < source.maxhp * 0.2 ? 2 : 1 + (1 - source.hp / source.maxhp) / 0.8);
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'kingsshield' && boost.atk) boost.spa = boost.atk;
			if (effect?.id === 'competitive') delete boost.spa;
		},
		onModifySpecies(species, target, source, effect) {
			if (effect?.id === 'stancechange') target!.m.stance = species.forme === 'Blade' ? 1 : -1;
		},
		onModifyPriority(priority, source) {
			if (source.m.piece === 'king') return priority + 1;
		},
		onHitProtect(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'kowtowcleave')) {
				target.getMoveHitData(move).bypassProtect = true;
				return false;
			}
		},
		onTryMovePriority: 1,
		onTryMove(source, target, move) {
			if (source.m.piece === 'king' && this.field.isTerrain('psychicterrain')) move.priority = 0;
			if (source.hasAbility('klutz') && this.dex.countsAs('Moves', move.id, CHESS_MOVES)) {
				this.add('-message', "It was too much of a klutz to move the chess piece.");
				this.attrLastMove('[still]');
				return null;
			}
			if (this.dex.countsAs('Moves', move.id, 'kowtowcleave') && move.priority > 0.1) move.ignoreAbility = true;
		},
		onPrepareHit(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'kowtowcleave')) move.ignoreAbility = false;
		},
		onTryHit(target, source, move) {
			if (move.ohko && target.m.piece === 'pawn') {
				this.add('-immune', target);
				return null;
			}
			if (this.dex.countsAs('Moves', move.id, 'kowtowcleave') &&
				target.hasAbility(['dazzling', 'queenlymajesty', 'armortail'])) {
				target.getMoveHitData(move).bypassProtect = true;
			}
		},
		onDamagePriority: -29,
		onDamage(damage, target, source, effect) {
			if (effect?.effectType === 'Move' && target.m.piece === 'pawn' && !target.m.pawnSturdy &&
				target.hp === target.maxhp && damage >= target.hp) {
				target.m.pawnSturdy = true;
				this.add('-message', `${target.name} hung on the edge of the board!`);
				return target.hp - 1;
			}
		},
		onModifyMove(move, pokemon) {
			if (pokemon.m.stance) {
				this.boost({ atk: pokemon.m.stance, def: -pokemon.m.stance }, pokemon, pokemon);
				delete pokemon.m.stance;
			}
			if (this.dex.countsAs('Moves', move.id, 'calmmind')) move.boosts = { spa: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'nastyplot')) move.boosts = { spa: 3 };
			if (this.dex.countsAs('Moves', move.id, 'noretreat')) {
				move.boosts = { def: -1, spd: -1, atk: 2, spa: 2, spe: 2 };
				move.volatileStatus = undefined;
				move.onTry = undefined;
			}
			if (this.dex.countsAs('Moves', move.id, 'falsesurrender')) move.volatileStatus = 'taunt' as ID;
			if (this.dex.countsAs('Moves', move.id, 'poltergeist')) {
				move.onTry = undefined;
				move.onTryHit = undefined;
			}
		},
		onAfterMove(source, target, move) {
			if (!this.dex.countsAs('Moves', move.id, 'allyswitch') || this.lastSuccessfulMoveThisTurn !== move.id) return;
			if (this.effectState[source.side.id]) return;
			this.effectState[source.side.id] = true;
			this.add('-message', (source.side.n === 0) === (source.position === 0) ? "O-O-O!" : "O-O!");
			this.boost({ def: 1, spd: 1 }, source, source);
			const ally = source.side.active.find(pokemon => pokemon !== source && !pokemon.fainted);
			if (ally) {
				this.boost({ atk: 1, spa: 1 }, ally, source);
				this.add('-message', `${source.name} castled with ${ally.name}!`);
			}
		},
		onSpreadHit(relayVar, source, target, move) {
			if (source.m.piece === 'knight' && move.target === 'allAdjacentFoes') return false;
		},
		onModifyDamage(damage, source, target, move) {
			if (source.m.piece === 'knight' && move.target === 'allAdjacentFoes' && move.spreadHit) {
				if (!move.fieldMessages?.includes('fork')) {
					(move.fieldMessages ||= []).push('fork');
					this.add('-message', "The knight forked the opponents!");
				}
				return this.chainModify(1.25);
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('magiccoat');
		},
	},
	mountain: {
		name: "Mountain",
		seed: 'telluricseed',
		seedBoosts: { atk: 2, accuracy: -1 },
		mimicry: 'Rock',
		introMessage: "High up!",
		naturePower: 'rockslide',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			1.5: [
				'vitalthrow', 'circlethrow', 'stormthrow', 'ominouswind', 'icywind', 'silverwind', 'twister', 'razorwind',
				'fairywind', 'thunder', 'eruption', 'avalanche', 'hypervoice', 'mountaingale', 'gust',
			],
		},
		accuracyMods: { 0: ['thunder'] },
		moveMessages: {
			"{1} was thrown partway down the mountain!": ['vitalthrow', 'circlethrow', 'stormthrow'],
			"The mountain winds strengthened the attack!": [
				'ominouswind', 'icywind', 'silverwind', 'twister', 'razorwind', 'fairywind', 'mountaingale', 'gust',
			],
			"The mountain strengthened the attack!": ['thunder', 'eruption', 'avalanche'],
			"Yodelayheehoo~": ['hypervoice'],
		},
		typeBoosts: { 1.5: ['Rock', 'Flying'] },
		typeMessages: {
			"The mountain strengthened the attack!": ['Rock'],
			"The open air strengthened the attack!": ['Flying'],
		},
		fieldChange: {
			snowymountain: ['blizzard', 'glaciate', 'subzeroslammer', 'mountaingale'],
			skyfield: ['fly', 'bounce'],
			volcanictop: ['lavaplume', 'magmadrift', 'eruption', 'infernooverdrive'],
		},
		changeMessage: {
			"The mountain was covered in snow!": ['blizzard', 'glaciate', 'subzeroslammer', 'mountaingale'],
			"The battle was taken to the skies!": ['fly', 'bounce'],
			"The mountain erupted!": ['lavaplume', 'magmadrift', 'eruption', 'infernooverdrive'],
		},
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'aerilate') this.chainModify(1.25);
			if (this.field.isWeather('deltastream') &&
				(move.flags['wind'] || (move.type === 'Flying' && move.category === 'Special'))) {
				if (move.flags['wind'] && !move.fieldMessages?.includes('wind')) {
					(move.fieldMessages ||= []).push('wind');
					this.add('-message', "The windy weather strengthened the attack!");
				}
				this.chainModify(1.5);
			}
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
			if (source.hasAbility('rockypayload') && move.type === 'Rock') this.chainModify(4, 3);
		},
		onModifySpA(atk, source, target, move) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
			if (source.hasAbility('rockypayload') && move.type === 'Rock') this.chainModify(4, 3);
		},
		onModifyPriority(priority, source, target, move) {
			if (move.type === 'Flying' && source.hasAbility('galewings') && source.hp < source.maxhp &&
				this.field.isWeather('deltastream')) {
				return priority + 1;
			}
		},
		onWeatherChange() {
			if (this.field.weather === 'sunnyday' && this.field.weatherState.duration === 5) this.field.weatherState.duration = 8;
		},
		onSideConditionStart(side, source, condition) {
			if (condition.id !== 'tailwind') return;
			side.sideConditions['tailwind'].duration = 6;
			if (this.field.setWeather('deltastream', source)) this.field.weatherState.duration = 6;
		},
		onWeather(target) {
			if (!this.field.isWeather(['hail', 'snowscape']) || this.effectState.turn === this.turn) return;
			this.effectState.turn = this.turn;
			this.effectState.counter = (this.effectState.counter || 0) + 1;
			if (this.effectState.counter < 3) return;
			this.add('-message', "The mountain was covered in snow!");
			this.field.addPseudoWeather('snowymountain', target, this.effect);
		},
		onResidualOrder: 28,
		onResidual(pokemon) {
			if (!this.field.isWeather('deltastream')) return;
			if (pokemon.hasAbility('windrider')) this.boost({ atk: 1 }, pokemon, pokemon);
			if (pokemon.hasAbility('windpower')) {
				this.add('-message', `The wind charged ${pokemon.name} with power!`);
				pokemon.addVolatile('charge');
			}
		},
	},
	darkcrystalcavern: {
		name: "Dark Crystal Cavern",
		seed: 'magicalseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Dark',
		introMessage: "Darkness is gathering...",
		naturePower: 'darkpulse',
		secretPower: { chance: 30, boosts: { accuracy: -1 } },
		damageMods: {
			1.5: [
				'darkpulse', 'nightdaze', 'nightslash', 'shadowball', 'shadowpunch', 'shadowclaw', 'shadowsneak', 'shadowforce',
				'shadowbone', 'aurorabeam', 'signalbeam', 'flashcannon', 'lusterpurge', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam',
				'technoblast', 'doomdesire', 'doomdummy', 'powergem', 'moongeistbeam', 'photongeyser', 'diamondstorm',
				'menacingmoonrazemaelstrom', 'blackholeeclipse', 'luminacrash', 'terastarstorm',
			],
			2: ['prismaticlaser'],
			0.5: ['lightthatburnsthesky'],
		},
		accuracyMods: { 100: ['darkvoid'] },
		moveMessages: {
			"The darkness began to gather...!": ['darkpulse', 'nightdaze', 'nightslash'],
			"The darkness strengthened the attack!": [
				'shadowball', 'shadowpunch', 'shadowclaw', 'shadowsneak', 'shadowforce', 'shadowbone', 'menacingmoonrazemaelstrom',
			],
			"The crystals' light strengthened the attack!": [
				'aurorabeam', 'signalbeam', 'flashcannon', 'lusterpurge', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam', 'technoblast',
				'doomdummy', 'powergem', 'moongeistbeam', 'photongeyser', 'diamondstorm', 'luminacrash', 'terastarstorm',
			],
			"The crystal split the attack!": ['prismaticlaser'],
			"The consuming darkness fed the attack!": ['blackholeeclipse'],
			"{2} couldn't consume much light...": ['lightthatburnsthesky'],
		},
		typeMods: { Dark: ['terastarstorm'] },
		fieldChange: { cave: ['earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage'] },
		changeMessage: {
			"The dark crystals were shattered!": ['earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage'],
		},
		onModifyDef(def, target) {
			if (target.hasType(['Dark', 'Ghost'])) this.chainModify(1.5);
			if (target.hasAbility('prismarmor')) this.chainModify(1.33);
		},
		onModifySpD(spd, target) {
			if (target.hasType(['Dark', 'Ghost'])) this.chainModify(1.5);
			if (target.hasAbility('prismarmor')) this.chainModify(1.33);
		},
		onModifyDamage(damage, source, target, move) {
			if (target.hasAbility('shadowshield') && target.getMoveHitData(move).typeMod > 0) return this.chainModify(0.75);
		},
		onModifyMove(move, pokemon) {
			if (this.dex.countsAs('Moves', move.id, 'flash')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, ['solarbeam', 'solarblade']) &&
				!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) {
				move.onTryMove = undefined;
			}
		},
		onTryMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['solarbeam', 'solarblade']) &&
				!['sunnyday', 'desolateland'].includes(source.effectiveWeather())) {
				source.removeVolatile('twoturnmove');
				this.add('-fail', source);
				this.attrLastMove('[still]');
				return null;
			}
		},
		onTryHeal(damage, target, source, effect) {
			if (effect?.effectType !== 'Move') return;
			if (this.dex.countsAs('Moves', effect.id, 'moonlight')) return this.modify(target.maxhp, 0.75);
			if (this.dex.countsAs('Moves', effect.id, ['morningsun', 'synthesis'])) return this.modify(target.maxhp, 0.25);
		},
		onWeather(target) {
			if (!this.field.isWeather(['sunnyday', 'desolateland'])) return;
			this.add('-message', "The sun lit up the crystal cavern!");
			this.field.addPseudoWeather('crystalcavern', target, this.effect);
		},
		onSeed(pokemon) {
			pokemon.addVolatile('magiccoat');
		},
	},
	crystalcavern: {
		name: "Crystal Cavern",
		seed: 'magicalseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Dragon',
		introMessage: "The cave is littered with crystals.",
		naturePower: 'powergem',
		secretPower: {
			chance: 30,
			onHit(target, source) {
				const effect = this.sample(['brn', 'frz', 'slp', 'confusion']);
				if (effect === 'confusion') target.addVolatile(effect, source);
				else target.trySetStatus(effect, source);
			},
		},
		damageMods: {
			1.3: [
				'aurorabeam', 'signalbeam', 'flashcannon', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam', 'technoblast',
				'doomdesire', 'doomdummy', 'moongeistbeam', 'photongeyser', 'menacingmoonrazemaelstrom', 'luminacrash',
			],
			1.5: [
				'powergem', 'diamondstorm', 'ancientpower', 'judgment', 'rocksmash', 'rocktomb', 'strength',
				'rockclimb', 'multiattack', 'prismaticlaser', 'lusterpurge', 'terastarstorm',
			],
		},
		moveMessages: {
			"The crystals' light strengthened the attack!": [
				'aurorabeam', 'signalbeam', 'flashcannon', 'lusterpurge', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam',
				'technoblast', 'doomdummy', 'moongeistbeam', 'photongeyser', 'prismaticlaser',
				'menacingmoonrazemaelstrom', 'luminacrash', 'terastarstorm',
			],
			"The crystals strengthened the attack!": [
				'powergem', 'diamondstorm', 'ancientpower', 'judgment', 'rocksmash', 'rocktomb', 'strength',
				'rockclimb', 'multiattack',
			],
		},
		typeBoosts: { 1.5: ['Rock', 'Dragon'] },
		typeMessages: {
			"The crystals charged the attack!": ['Rock'],
			"The crystal energy strengthened the attack!": ['Dragon'],
		},
		fieldChange: {
			cave: ['earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage'],
			darkcrystalcavern: ['darkpulse', 'darkvoid', 'nightdaze', 'lightthatburnsthesky'],
		},
		changeMessage: {
			"The crystals were broken up!": ['earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage'],
			"The crystals' light was warped by the darkness!": ['darkpulse', 'darkvoid', 'nightdaze'],
			"The crystals' light was consumed!": ['lightthatburnsthesky'],
		},
		changeCounter: { cave: 2 },
		counterIncreases: { 1: ['earthquake', 'bulldoze', 'magnitude', 'fissure'], 2: ['tectonicrage'] },
		counterMessages: {
			"The crystals are starting to crack...": ['earthquake', 'bulldoze', 'magnitude', 'fissure'],
		},
		keepBackup: [
			'earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage', 'darkpulse', 'darkvoid', 'nightdaze',
		],
		onFieldStart(field, source, effect) {
			this.formatData.roll ||= 0;
			if (effect?.id !== 'darkcrystalcavern' || !this.field.weatherState.duration) return;
			this.effectState.temp = this.field.weatherState.duration + 1;
			this.effectState.sunlit = true;
			this.effectState.permanentOnChange = true;
		},
		onFieldResidualOrder: 27,
		onFieldResidualSubOrder: 5,
		onFieldResidual() {
			if (this.effectState.sunlit && !['sunnyday', 'desolateland'].includes(this.field.weather)) this.effectState.temp = 1;
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('teraformzero')) this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onMimicry(type, pokemon) {
			type = CRYSTAL_ROLLS[this.formatData.roll];
			if (pokemon.getTypes().join() !== type) this.formatData.roll = (this.formatData.roll + 1) % CRYSTAL_ROLLS.length;
			return type;
		},
		onResidual(pokemon) {
			this.runEvent('TerrainChange', pokemon);
		},
		onModifyDef(def, target) {
			if (target.hasAbility('prismarmor')) this.chainModify(1.33);
		},
		onModifySpD(spd, target) {
			if (target.hasAbility('prismarmor')) this.chainModify(1.33);
		},
		onModifyMovePriority: -1,
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, 'rockpolish')) move.boosts = { spe: 2, atk: 1, spa: 1 };
			if (this.dex.countsAs('Moves', move.id, 'camouflage') && this.field.isTerrain('')) {
				move.onHit = function (target) {
					const type = CRYSTAL_ROLLS[this.formatData.roll];
					if (target.getTypes().join() === type || !target.setType(type)) return false;
					this.formatData.roll = (this.formatData.roll + 1) % CRYSTAL_ROLLS.length;
					this.add('-start', target, 'typechange', type);
				};
			}
			if (move.category !== 'Status' && (move.type === 'Rock' || this.dex.countsAs('Moves', move.id, [
				'judgment', 'rockclimb', 'strength', 'multiattack', 'prismaticlaser', 'terablast', 'terastarstorm',
			]))) {
				move.rolledType = CRYSTAL_ROLLS[this.formatData.roll];
				this.formatData.roll = (this.formatData.roll + 1) % CRYSTAL_ROLLS.length;
			}
		},
		onModifyDamage(damage, source, target, move) {
			if (target.hasAbility('terashell') && target.abilityState.resisted) return this.chainModify(0.5);
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id !== 'stealthrock') return;
			const type = CRYSTAL_ROLLS[this.formatData.roll];
			this.formatData.roll = (this.formatData.roll + 1) % CRYSTAL_ROLLS.length;
			if (!this.dex.getImmunity(type, target)) return false;
			return target.maxhp * 2 ** this.dex.getEffectiveness(type, target) / 8;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('magiccoat');
		},
	},
	snowymountain: {
		name: "Snowy Mountain",
		seed: 'telluricseed',
		seedBoosts: { spa: 2, accuracy: -1 },
		mimicry: 'Ice',
		introMessage: "The snow glows white on the mountain...",
		naturePower: 'avalanche',
		secretPower: { chance: 30, status: 'frz' },
		damageMods: {
			2: ['icywind'],
			1.5: [
				'vitalthrow', 'circlethrow', 'stormthrow', 'ominouswind', 'silverwind', 'twister', 'razorwind',
				'fairywind', 'avalanche', 'powdersnow', 'hypervoice', 'glaciate', 'mountaingale', 'bittermalice',
				'gust', 'chillingwater',
			],
			0.5: ['scald', 'steameruption', 'hydrosteam'],
		},
		accuracyMods: { 0: ['thunder'] },
		moveMessages: {
			"{1} was thrown partway down the mountain!": ['vitalthrow', 'circlethrow', 'stormthrow'],
			"The mountain winds strengthened the attack!": [
				'ominouswind', 'silverwind', 'twister', 'razorwind', 'fairywind', 'mountaingale', 'gust',
			],
			"The snow strengthened the attack!": ['avalanche', 'powdersnow', 'bittermalice', 'chillingwater'],
			"The cold softened the attack...": ['scald', 'steameruption', 'hydrosteam'],
			"The frigid wind strengthened the attack!": ['icywind'],
			"Yodelayheehoo~": ['hypervoice'],
		},
		typeAddOns: { Ice: ['Rock'] },
		typeBoosts: { 1.5: ['Rock', 'Ice', 'Flying'], 0.5: ['Fire'] },
		typeMessages: {
			"The snowy mountain strengthened the attack!": ['Rock', 'Ice'],
			"The open air strengthened the attack!": ['Flying'],
			"The cold softened the attack!": ['Fire'],
		},
		fieldChange: {
			mountain: [
				'heatwave', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown', 'incinerate',
				'infernooverdrive', 'burningjealousy', 'ragingfury',
			],
			volcanictop: ['eruption', 'magmadrift'],
			skyfield: ['fly', 'bounce'],
		},
		changeMessage: {
			"The snow melted away!": [
				'heatwave', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown', 'incinerate',
				'infernooverdrive', 'burningjealousy', 'ragingfury',
			],
			"The mountain erupted!": ['eruption', 'magmadrift'],
			"The battle was taken to the skies!": ['fly', 'bounce'],
		},
		onBasePower(basePower, source, target, move) {
			if (['aerilate', 'refrigerate'].includes(move.typeChangerBoosted?.id || '')) this.chainModify(1.25);
			if (this.field.isWeather('deltastream') &&
				(move.flags['wind'] || (move.type === 'Flying' && move.category === 'Special'))) {
				if (move.flags['wind'] && !move.fieldMessages?.includes('wind')) {
					(move.fieldMessages ||= []).push('wind');
					this.add('-message', "The windy weather strengthened the attack!");
				}
				this.chainModify(1.5);
			}
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
			if (source.hasAbility('rockypayload') && move.type === 'Rock') this.chainModify(4, 3);
		},
		onModifySpA(atk, source, target, move) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
			if (source.hasAbility('rockypayload') && move.type === 'Rock') this.chainModify(4, 3);
		},
		onModifyDef(def, target) {
			if (target.hasType('Ice') && this.field.isWeather('hail')) this.chainModify(1.5);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('slushrush') && !this.field.isWeather(['hail', 'snowscape'])) return this.chainModify(2);
		},
		onModifyAccuracy(accuracy, target) {
			if (typeof accuracy === 'number' && target.hasAbility('snowcloak') && !this.suppressingAbility(target) &&
				!this.field.isWeather(['hail', 'snowscape'])) {
				return this.chainModify([3277, 4096]);
			}
		},
		onModifyPriority(priority, source, target, move) {
			if (move.type === 'Flying' && source.hasAbility('galewings') && source.hp < source.maxhp &&
				this.field.isWeather('deltastream')) {
				return priority + 1;
			}
		},
		onEffectiveness(typeMod, target, type) {
			if (type === 'Ice' && typeMod > 0 && target?.hasAbility('icescales') && !this.suppressingAbility(target)) return 0;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, 'bittermalice')) {
				move.secondaries = [...move.secondaries || [], { chance: 10, status: 'frz' }];
			}
			if (this.dex.countsAs('Moves', move.id, 'matchagotcha')) move.drain = [13, 20];
		},
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'drain' && this.activeMove && this.dex.countsAs('Moves', this.activeMove.id, 'matchagotcha')) {
				this.add('-message', "Warm tea tastes best in the cold!");
			}
		},
		onWeatherChange() {
			if (['sunnyday', 'hail', 'snowscape'].includes(this.field.weather) && this.field.weatherState.duration === 5) {
				this.field.weatherState.duration = 8;
			}
		},
		onSideConditionStart(side, source, condition) {
			if (condition.id !== 'tailwind') return;
			side.sideConditions['tailwind'].duration = 6;
			if (this.field.setWeather('deltastream', source)) this.field.weatherState.duration = 6;
		},
		onResidualOrder: 28,
		onResidual(pokemon) {
			if (pokemon.hasAbility('icebody')) this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
			if (!this.field.isWeather('deltastream')) return;
			if (pokemon.hasAbility('windrider')) this.boost({ atk: 1 }, pokemon, pokemon);
			if (pokemon.hasAbility('windpower')) {
				this.add('-message', `The wind charged ${pokemon.name} with power!`);
				pokemon.addVolatile('charge');
			}
		},
	},
	skyfield: {
		name: "Sky Field",
		seed: 'elementalseed',
		seedBoosts: { def: 1, spd: 1 },
		mimicry: 'Flying',
		introMessage: "The sky is filled with clouds.",
		naturePower: 'skyattack',
		secretPower: { chance: 30, volatileStatus: 'confusion' },
		damageMods: {
			0: ['earthquake', 'magnitude', 'bulldoze', 'dig', 'rototiller', 'spikes', 'toxicspikes', 'stickyweb'],
			1.5: [
				'icywind', 'silverwind', 'ominouswind', 'fairywind', 'aeroblast', 'flyingpress', 'skyuppercut',
				'thundershock', 'thunderbolt', 'steelwing', 'dragondarts', 'gravapple', 'dragonascent', 'thunder',
				'twister', 'razorwind', 'dive', 'esperwing', 'bleakwindstorm',
			],
			1.3: ['springtidestorm', 'wildboltstorm', 'sandsearstorm'],
		},
		accuracyMods: { 0: ['thunder', 'hurricane'] },
		moveMessages: {
			"The open skies strengthened the attack!": [
				'icywind', 'silverwind', 'ominouswind', 'fairywind', 'aeroblast', 'flyingpress', 'skyuppercut',
				'thundershock', 'thunderbolt', 'steelwing', 'dragondarts', 'gravapple', 'dragonascent', 'thunder',
				'twister', 'razorwind', 'dive', 'esperwing', 'springtidestorm', 'wildboltstorm', 'sandsearstorm',
				'bleakwindstorm',
			],
			"But there is no solid ground!": [
				'earthquake', 'magnitude', 'bulldoze', 'dig', 'rototiller', 'spikes', 'toxicspikes', 'stickyweb',
			],
		},
		typeMods: { Flying: ['dive', 'twister'] },
		typeBoosts: { 1.5: ['Flying'] },
		typeMessages: { "The open air strengthened the attack!": ['Flying'] },
		fieldChange: { mountain: ['gravity', 'ingrain', 'thousandarrows', 'smackdown', 'gravapple'] },
		changeMessage: {
			"The battle has been brought down to the mountains!": [
				'gravity', 'ingrain', 'thousandarrows', 'smackdown', 'gravapple',
			],
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('bigpecks')) this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility(['levitate', 'eelevate'])) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('cloudnine') && this.field.weather) {
				this.add('-activate', pokemon, 'ability: Cloud Nine');
				this.field.clearWeather();
			}
		},
		onSwitchInPriority: 1,
		onSwitchIn(pokemon) {
			for (const hazard of ['spikes', 'toxicspikes', 'stickyweb']) pokemon.side.removeSideCondition(hazard);
		},
		onSetWeather(target, source, weather) {
			const blocker = this.getAllActive().find(pokemon => pokemon.hasAbility('cloudnine'));
			if (!blocker) return;
			if (this.activeMove?.weather) this.add('-ability', blocker, 'Cloud Nine');
			return false;
		},
		onWeatherChange() {
			if (this.field.weatherState.duration === 5) this.field.weatherState.duration = 8;
		},
		onSideConditionStart(side, source, condition) {
			if (condition.id !== 'tailwind') return;
			side.sideConditions['tailwind'].duration = 8;
			if (this.field.setWeather('deltastream', source)) this.field.weatherState.duration = 8;
		},
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'aerilate') this.chainModify(1.25);
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
		},
		onModifySpA(atk, source) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
		},
		onModifyPriority(priority, source, target, move) {
			if (move.type === 'Flying' && source.hasAbility('galewings') && source.hp < source.maxhp) return priority + 1;
		},
		onModifyType(move, pokemon) {
			if (this.dex.countsAs('Moves', move.id, 'weatherball') && pokemon.effectiveWeather() === 'deltastream') {
				move.type = 'Flying';
			}
		},
		onModifyMove(move, pokemon) {
			if (this.dex.countsAs('Moves', move.id, 'weatherball') && pokemon.effectiveWeather() === 'deltastream') {
				move.basePower *= 2;
			}
		},
		onNegateImmunity(pokemon, type) {
			if (type === 'Ground' && this.activeMove &&
				(this.dex.countsAs('Moves', this.activeMove.id, 'bonemerang') || this.activePokemon?.hasAbility('longreach'))) {
				return false;
			}
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.category === 'Status') return;
			if (type === 'Flying' &&
				(this.dex.countsAs('Moves', move.id, 'bonemerang') || this.activePokemon?.hasAbility('longreach'))) {
				return 1;
			}
			if (this.dex.countsAs('Moves', move.id, 'flyingpress')) {
				return typeMod + Math.max(0, -this.dex.getEffectiveness('Flying', type));
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['razorwind', 'skyattack', 'fly', 'bounce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onTryHit(target, source, move) {
			const lastMove = target.lastMove;
			if (this.dex.countsAs('Moves', move.id, 'mirrormove') && lastMove?.flags['mirror'] &&
				!lastMove.isZ && !lastMove.isMax) {
				this.boost({ atk: 1, spa: 1, spe: 1 }, source, source, move);
			}
		},
		onSetStatus(status, target, source, effect) {
			if (status.id !== 'slp' || !target.hasAbility('earlybird') || this.suppressingAbility(target)) return;
			if ((effect as Move)?.status) this.add('-immune', target, '[from] ability: Early Bird');
			return false;
		},
		onTryAddVolatile(status, target) {
			if (status.id === 'yawn' && target.hasAbility('earlybird') && !this.suppressingAbility(target)) {
				this.add('-immune', target, '[from] ability: Early Bird');
				return null;
			}
		},
	},
	volcanictop: {
		name: "Volcanic Top",
		seed: 'telluricseed',
		seedBoosts: { def: 1 },
		mimicry: 'Fire',
		introMessage: "The mountain could erupt any time!",
		naturePower: 'eruption',
		secretPower: { chance: 30, status: 'brn' },
		damageMods: {
			1.5: [
				'ominouswind', 'silverwind', 'razorwind', 'icywind', 'gust', 'twister', 'smog', 'clearsmog',
				'precipiceblades', 'thunder', 'scald', 'steameruption', 'infernalparade', 'hydrosteam',
			],
			1.2: ['eruption', 'heatwave', 'magmastorm', 'lavaplume', 'magmadrift'],
			0.5: [
				'surf', 'muddywater', 'waterpledge', 'waterspout', 'hydropump', 'sparklingaria', 'hydrovortex',
				'oceanicoperetta',
			],
		},
		accuracyMods: { 0: ['thunder'] },
		moveMessages: {
			"The field super-heated the attack!": [
				'scald', 'steameruption', 'ominouswind', 'silverwind', 'razorwind', 'icywind', 'gust', 'twister',
				'smog', 'clearsmog', 'precipiceblades',
			],
			"The field powers up the flaming attacks!": [
				'eruption', 'heatwave', 'magmastorm', 'lavaplume', 'magmadrift', 'infernalparade',
			],
			"The field powers up the attack!": ['thunder'],
		},
		typeMods: {
			Fire: [
				'ominouswind', 'silverwind', 'razorwind', 'icywind', 'gust', 'twister', 'smog', 'clearsmog',
				'precipiceblades', 'explosion', 'selfdestruct', 'dig', 'dive', 'seismictoss', 'magnetbomb', 'eggbomb',
			],
		},
		typeAddOns: { Fire: ['Rock'] },
		typeBoosts: { 0.5: ['Ice'], 0.9: ['Water'], 1.5: ['Fire', 'Rock', 'Flying'] },
		typeMessages: {
			"The extreme heat softened the attack...": ['Ice', 'Water'],
			"The attack was super-heated!": ['Fire'],
			"The mountain strengthened the attack!!": ['Flying'],
		},
		typeExceptions: { Water: ['scald', 'hydrosteam', 'steameruption'] },
		fieldChange: { skyfield: ['fly', 'bounce'], mountain: ['blizzard', 'glaciate', 'subzeroslammer'] },
		changeMessage: {
			"The battle was taken to the skies!": ['fly', 'bounce'],
			"The field cooled off!": ['blizzard', 'glaciate', 'subzeroslammer'],
		},
		onFieldStart() {
			if (!['hail', 'snowscape'].includes(this.field.weather)) return;
			this.add('-message', this.field.weather === 'hail' ? "The hail melted away!" : "The snow melted away!");
			this.field.clearWeather();
		},
		onSetWeather(target, source, weather) {
			if (!['hail', 'snowscape'].includes(weather.id)) return;
			this.add('-message', weather.id === 'hail' ? "The hail melted away." : "The snow melted away.");
			return false;
		},
		onBasePower(basePower, source, target, move) {
			if (this.field.isWeather('deltastream') &&
				(move.flags['wind'] || (move.type === 'Flying' && move.category === 'Special'))) {
				if (move.flags['wind'] && !move.fieldMessages?.includes('wind')) {
					(move.fieldMessages ||= []).push('wind');
					this.add('-message', "The windy weather strengthened the attack!");
				}
				this.chainModify(1.5);
			}
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
			if (source.hasAbility('rockypayload') && move.type === 'Rock') this.chainModify(4, 3);
		},
		onModifySpA(atk, source, target, move) {
			if (source.hasAbility('longreach')) this.chainModify(1.5);
			if (source.hasAbility('rockypayload') && move.type === 'Rock') this.chainModify(4, 3);
		},
		onModifyPriority(priority, source, target, move) {
			if (move.type === 'Flying' && source.hasAbility('galewings') && source.hp < source.maxhp &&
				this.field.isWeather('deltastream')) {
				return priority + 1;
			}
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.id === 'stealthrock') return this.dex.getEffectiveness('Fire', type);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'smokescreen')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'poisongas')) move.status = 'tox' as ID;
			if (move.self?.volatileStatus === 'lockedmove') {
				move.self = this.dex.countsAs('Moves', move.id, 'ragingfury') ? undefined : { volatileStatus: 'confusion' };
			}
		},
		onTryHit(target, source, move) {
			if (move.type === 'Fire' && target !== source && target.hasAbility('magmaarmor') && !this.suppressingAbility(target)) {
				this.add('-immune', target, '[from] ability: Magma Armor');
				return null;
			}
		},
		onSideConditionStart(side, source, condition) {
			if (condition.id !== 'tailwind') return;
			side.sideConditions['tailwind'].duration = 6;
			if (this.field.setWeather('deltastream', source)) this.field.weatherState.duration = 6;
		},
		onSwitchIn(pokemon) {
			if (pokemon.species.id === 'eiscue' && pokemon.hasAbility('iceface')) {
				pokemon.formeChange('Eiscue-Noice', pokemon.getAbility(), true);
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, [
				'surf', 'muddywater', 'waterpledge', 'waterspout', 'sparklingaria', 'oceanicoperetta', 'hydrovortex', 'hydropump',
				'watersport',
			])) {
				this.add('-message', "Steam shot up from the field!");
				for (const pokemon of this.getAllActive()) {
					if (!pokemon.isSemiInvulnerable() && !pokemon.volatiles['commanding']) this.boost({ accuracy: -1 }, pokemon);
				}
			}
			if (this.dex.countsAs('Moves', move.id, [
				'bulldoze', 'earthquake', 'magnitude', 'eruption', 'precipiceblades', 'lavaplume', 'magmadrift', 'earthpower',
				'feverpitch',
			]) && !this.effectState.eruption) {
				this.add('-message', "The volcano is going to erupt!");
				this.effectState.eruption = true;
			}
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			if (this.field.weather === 'desolateland' && !this.effectState.eruption) {
				this.add('-message', "The volcano is going to erupt!");
				this.effectState.eruption = true;
			}
			if (!this.effectState.eruption) return;
			this.effectState.eruption = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasType('Fire') || pokemon.volatiles['aquaring'] || pokemon.side.sideConditions['wideguard'] ||
					pokemon.hasAbility([
						'magmaarmor', 'flashfire', 'flareboost', 'blaze', 'flamebody', 'solidrock', 'sturdy', 'battlearmor',
						'shellarmor', 'waterbubble', 'magicguard', 'wonderguard', 'prismarmor',
					])) {
					this.add('-message', `${pokemon.name} is immune to the eruption!`);
				} else {
					this.add('-message', `${pokemon.name} is hurt by the eruption!`);
					const multiplier = 2 ** this.dex.getEffectiveness('Fire', pokemon) / (pokemon.hasAbility('thickfat') ? 2 : 1) *
						(pokemon.volatiles['tarshot'] ? 2 : 1);
					this.damage(Math.floor(pokemon.baseMaxhp / 8 * multiplier), pokemon, null, this.effect);
					if (!pokemon.hp) continue;
				}
				if (pokemon.hasAbility('magmaarmor')) this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
				if (pokemon.hasAbility('flareboost')) this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
				if (pokemon.hasAbility('flashfire')) pokemon.addVolatile('flashfire');
				if (pokemon.hasAbility('blaze')) pokemon.addVolatile('blazed');
				if (pokemon.status === 'slp' && !pokemon.hasAbility('soundproof')) {
					this.add('-message', `${pokemon.name} woke up due to the eruption!`);
					pokemon.cureStatus();
				}
				if (pokemon.removeVolatile('leechseed')) {
					this.add('-message', `${pokemon.name}'s Leech Seed burned away in the eruption!`);
				}
			}
			let removed = false;
			for (const side of this.sides) {
				for (const hazard of ['spikes', 'toxicspikes', 'stealthrock', 'stickyweb']) {
					if (side.removeSideCondition(hazard)) removed = true;
				}
			}
			if (removed) this.add('-message', "The eruption removed all hazards from the field!");
		},
		onResidualOrder: 28,
		onResidual(pokemon) {
			if (pokemon.hasAbility('steamengine') && pokemon.activeTurns) this.boost({ spe: 1 }, pokemon, pokemon);
			if (pokemon.species.id === 'eiscue' && pokemon.hasAbility('iceface')) {
				pokemon.formeChange('Eiscue-Noice', pokemon.getAbility(), true);
			}
			if (pokemon.moveThisTurn === 'burnup') {
				pokemon.setType(pokemon.species.types);
				this.add('-start', pokemon, 'typechange', pokemon.getTypes().join('/'), '[silent]');
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('shelltrap');
		},
	},
	cave: {
		name: "Cave",
		seed: 'telluricseed',
		seedBoosts: { def: 2 },
		mimicry: 'Rock',
		introMessage: "The cave echoes dully...",
		naturePower: 'rocktomb',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: { 0: ['skydrop'], 1.5: ['rocktomb', 'drumbeating', 'hyperdrill', 'drillrun'] },
		moveMessages: {
			"...Piled on!": ['rocktomb'],
			"Tunneled through!": ['drillrun', 'hyperdrill'],
			"ECHO-Echo-echo!": ['drumbeating'],
			"The cave's low ceiling makes flying high impossible...": ['skydrop'],
		},
		typeBoosts: { 1.5: ['Rock'], 0.5: ['Flying'] },
		typeMessages: { "The cave choked out the air!": ['Flying'], "The cavern strengthened the attack!": ['Rock'] },
		flagBoosts: { 1.5: ['sound'] },
		flagMessages: { "ECHO-Echo-echo!": ['sound'] },
		typeConditions: { noncontact: ['Flying'] },
		fieldChange: {
			crystalcavern: ['powergem', 'diamondstorm', 'terastarstorm'],
			icyfield: ['blizzard', 'subzeroslammer'],
			corruptedcave: ['sludgewave', 'aciddownpour'],
			volcanicfield: ['feverpitch', 'magmadrift', 'eruption', 'lavaplume', 'heatwave', 'overheat', 'fusionflare'],
			dragonsden: ['dragonpulse', 'dracometeor', 'devastatingdrake'],
			deepearth: ['gravity'],
		},
		changeMessage: {
			"The cave was littered with crystals!": ['powergem', 'diamondstorm'],
			"The cavern froze over!": ['blizzard', 'subzeroslammer'],
			"The cave was corrupted!": ['sludgewave', 'aciddownpour'],
			"The flame ignited the cave!": [
				'feverpitch', 'magmadrift', 'eruption', 'lavaplume', 'heatwave', 'overheat', 'fusionflare',
			],
			"The draconic energy mutated the field!": ['dragonpulse', 'dracometeor', 'devastatingdrake'],
			"The battle was pulled deeper into the earth!": ['gravity'],
		},
		changeCounter: { dragonsden: 2, volcanicfield: 2, deepearth: 2, icyfield: 2 },
		counterIncreases: {
			1: [
				'dragonpulse', 'feverpitch', 'magmadrift', 'eruption', 'lavaplume', 'heatwave', 'overheat',
				'fusionflare', 'gravity', 'blizzard',
			],
			2: ['dracometeor', 'devastatingdrake', 'subzeroslammer'],
		},
		counterMessages: {
			"Draconic energy seeps in...": ['dragonpulse'],
			"The cave is heating up...": [
				'feverpitch', 'magmadrift', 'eruption', 'lavaplume', 'heatwave', 'overheat', 'fusionflare',
			],
			"Intense gravity is pulling from deep below...": ['gravity'],
			"Frost began to spread...": ['blizzard'],
		},
		keepBackup: ['blizzard', 'subzeroslammer'],
		onBasePower(basePower, source, target, move) {
			if (move.flags['sound'] && source.hasAbility('punkrock')) this.chainModify([15, 13]);
		},
		onModifyMove(move) {
			if (move.type !== 'Ground' || move.category === 'Status') return;
			if (!move.ignoreImmunity) move.ignoreImmunity = {};
			if (move.ignoreImmunity !== true) move.ignoreImmunity['Ground'] = true;
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['fly', 'bounce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'stealthrock') return damage * 2;
		},
		onAfterMove(source, target, move) {
			if (!this.dex.countsAs('Moves', move.id, [
				'earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage', 'continentalcrush',
			])) return;
			if (!this.effectState.collapse) {
				this.add('-message', "Bits of rock fell from the crumbling ceiling!");
				this.effectState.collapse = true;
				return;
			}
			this.effectState.collapse = false;
			this.add('-message', "The quake collapsed the ceiling!");
			for (const pokemon of this.getAllActive()) {
				const side = pokemon.side.sideConditions;
				if (pokemon.hasAbility(['bulletproof', 'rockhead', 'eartheater']) || pokemon.isSemiInvulnerable() ||
					side['wideguard'] || side['matblock'] || (side['quickguard'] && move.priority > 0) ||
					pokemon.volatiles['commanding'] || PROTECTS.some(id => pokemon.volatiles[id])) {
					continue;
				}
				let damage = pokemon.maxhp;
				if (pokemon.volatiles['endure'] || pokemon.hasAbility(['sturdy', 'stalwart'])) damage--;
				if (pokemon.hasAbility(['shellarmor', 'battlearmor', 'armortail'])) damage = Math.floor(damage / 2);
				if (pokemon.hasAbility(['prismarmor', 'solidrock'])) damage = Math.floor(damage / 3);
				if (damage) this.directDamage(damage, pokemon);
			}
		},
		onSeed(pokemon) {
			const typeMod = this.clampIntRange(pokemon.runEffectiveness(this.dex.getActiveMove('stealthrock')), -6, 6);
			this.damage(pokemon.maxhp * (2 ** typeMod) / 4, pokemon);
		},
	},
	blazed: {
		name: "Blazed",
		noCopy: true,
		onStart(pokemon) {
			this.add('-message', `The power of ${pokemon.name}'s Fire-type moves rose!`);
		},
		onModifyAtk(atk, attacker, defender, move) {
			if (move.type === 'Fire' && attacker.hp > attacker.maxhp / 3 && attacker.hasAbility('blaze') &&
				this.field.pseudoWeather['volcanictop']) {
				return this.chainModify(1.5);
			}
		},
		onModifySpA(atk, attacker, defender, move) {
			if (move.type === 'Fire' && attacker.hp > attacker.maxhp / 3 && attacker.hasAbility('blaze') &&
				this.field.pseudoWeather['volcanictop']) {
				return this.chainModify(1.5);
			}
		},
	},
	electricterrainfield: {
		name: "Electric Terrain Field",
		seed: 'elementalseed',
		seedBoosts: { spe: 1 },
		mimicry: 'Electric',
		introMessage: "The field is hyper-charged!",
		naturePower: 'thunderbolt',
		secretPower: { chance: 30, status: 'par' },
		damageMods: {
			2: ['magnetbomb'],
			1.5: [
				'explosion', 'selfdestruct', 'hurricane', 'surf', 'smackdown', 'muddywater', 'thousandarrows',
				'wildboltstorm', 'hydrovortex',
			],
		},
		moveMessages: {
			"The explosion became hyper-charged!": ['explosion', 'selfdestruct'],
			"The attack became hyper-charged!": [
				'hurricane', 'surf', 'smackdown', 'hydrovortex', 'muddywater', 'thousandarrows', 'wildboltstorm',
			],
			"The attack powered up!": ['magnetbomb'],
		},
		typeMods: {
			Electric: [
				'explosion', 'selfdestruct', 'smackdown', 'surf', 'muddywater', 'hurricane', 'thousandarrows',
				'hydrovortex',
			],
		},
		typeBoosts: { 1.5: ['Electric'] },
		typeMessages: { "The Electric Terrain strengthened the attack!": ['Electric'] },
		typeConditions: { grounded: ['Electric'] },
		fieldChange: { none: ['tectonicrage'] },
		changeMessage: { "The hyper-charged terrain shorted out!": ['tectonicrage'] },
		terrain: 'electricterrain',
		returnMessage: "The field electrified again!",
		endMessage: "The electricity disappeared from the battlefield.",
		overlay: {
			damageMods: {
				2: ['magnetbomb'],
				1.5: ['explosion', 'selfdestruct', 'hurricane', 'surf', 'smackdown', 'muddywater', 'thousandarrows', 'wildboltstorm'],
			},
			typeMods: {
				Electric: ['explosion', 'selfdestruct', 'smackdown', 'surf', 'muddywater', 'hurricane', 'thousandarrows'],
			},
			moveMessages: {
				"The explosion became hyper-charged!": ['explosion', 'selfdestruct'],
				"The attack became hyper-charged!": [
					'hurricane', 'surf', 'smackdown', 'muddywater', 'thousandarrows', 'wildboltstorm',
				],
				"The attack powered up!": ['magnetbomb'],
			},
		},
		gulpMissile: 'cramorantgorging',
		onEntry(pokemon) {
			if (pokemon.hasAbility(['lightningrod', 'electromorphosis'])) {
				this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasItem('cellbattery')) pokemon.useItem();
		},
		onNegateImmunity(pokemon, type) {
			if (type === 'Electric' && this.activePokemon?.hasAbility('teravolt') && this.activeMove?.type === 'Electric') {
				return false;
			}
		},
		onTryMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'focuspunch')) {
				this.add('-fail', source);
				return false;
			}
		},
		onBasePowerPriority: 30,
		onBasePower(basePower, source, target, move) {
			if (move.category === 'Special' && source.allies().some(ally => ally.hasAbility('battery'))) {
				this.chainModify(15, 13);
			}
			if (move.typeChangerBoosted?.id === 'galvanize') this.chainModify(5, 4);
			if (move.type === 'Electric' && source.isGrounded() && !source.isSemiInvulnerable() &&
				this.field.isTerrain('electricterrain')) {
				this.chainModify([4096, 5325]);
			}
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('transistor') && move.type === 'Electric') return this.chainModify(16, 13);
		},
		onModifySpA(spa, source, target, move) {
			if (source.hasAbility('transistor') && move.type === 'Electric') return this.chainModify(16, 13);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'paraboliccharge')) move.drain = [3, 4];
			if (this.dex.countsAs('Moves', move.id, 'wildcharge')) delete move.recoil;
			if (this.dex.countsAs('Moves', move.id, 'charge')) move.boosts = { spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'eerieimpulse')) move.boosts = { spa: -3 };
			if (this.dex.countsAs('Moves', move.id, 'electroweb')) move.secondaries = [{ chance: 100, boosts: { spe: -2 } }];
			if (this.dex.countsAs('Moves', move.id, 'magneticflux')) {
				move.onHitSide = function (side, source) {
					let didSomething = false;
					for (const target of side.allies()) {
						didSomething = this.boost(target.hasAbility(['plus', 'minus']) ? { def: 2, spd: 2 } : { def: 1, spd: 1 },
							target, source, move, false, true) || didSomething;
					}
					return didSomething;
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'electroshot')) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('static') && this.checkMoveMakesContact(move, source, target) && this.randomChance(3, 7)) {
				source.trySetStatus('par', target);
			}
		},
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn !== move.id) return;
			if (this.dex.countsAs('Moves', move.id, 'mudsport') && !this.effectState.temp) {
				this.add('-message', "The hyper-charged terrain shorted out!");
				const rule = this.dex.conditions.get('rejuvenationfields');
				this.field.pseudoWeather[rule.id].backup = this.effect.id;
				this.field.pseudoWeather[rule.id].blank = 5;
				this.singleEvent('BreakField', rule, this.field.pseudoWeather[rule.id], source);
				return;
			}
			if (this.dex.countsAs('Moves', move.id, 'electrify') && target?.hp && target.setType('Electric')) {
				this.add('-start', target, 'typechange', 'Electric');
			}
		},
		onSwitchIn(pokemon) {
			const spikes = pokemon.side.sideConditions['spikes'];
			if (spikes && !pokemon.isGrounded() && !pokemon.hasItem('heavydutyboots')) {
				this.damage([0, 3, 4, 6][spikes.layers] * pokemon.maxhp / 24, pokemon, null, this.dex.conditions.get('spikes'));
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'spikes') {
				return this.dex.getImmunity('Electric', target) && damage * 2 ** this.dex.getEffectiveness('Electric', target);
			}
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'thundercage')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('voltabsorb') && pokemon.hp < pokemon.maxhp) {
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				this.add('-message', `${pokemon.name} absorbed stray electricity!`);
			}
			if (pokemon.hasAbility('motordrive') && pokemon.activeTurns) {
				this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('slowstart') && pokemon.abilityState.counter > 1) pokemon.abilityState.counter--;
		},
		onSuppressAbility(suppressed, pokemon) {
			if (pokemon.ability === 'comatose') return true;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('charge');
		},
	},
	grassyterrainfield: {
		name: "Grassy Terrain Field",
		seed: 'elementalseed',
		seedBoosts: { def: 1 },
		mimicry: 'Grass',
		introMessage: "The field is in full bloom.",
		naturePower: 'energyball',
		secretPower: { chance: 30, status: 'slp' },
		damageMods: {
			1.5: ['fairywind', 'silverwind', 'ominouswind', 'icywind', 'razorwind', 'gust', 'twister', 'grassknot'],
			0.5: ['muddywater', 'surf', 'earthquake', 'magnitude', 'bulldoze'],
		},
		accuracyMods: { 80: ['grasswhistle'] },
		moveMessages: {
			"The wind picked up strength from the field!": [
				'fairywind', 'silverwind', 'ominouswind', 'icywind', 'razorwind', 'gust', 'twister',
			],
			"The grass strengthened the attack!": ['grassknot'],
			"The grass softened the attack...": ['muddywater', 'surf', 'earthquake', 'magnitude', 'bulldoze'],
		},
		typeBoosts: { 1.5: ['Grass', 'Fire'] },
		typeMessages: {
			"The Grassy Terrain strengthened the attack!": ['Grass'],
			"The grass below caught flame!": ['Fire'],
		},
		typeConditions: { grounded: ['Grass'], targetGrounded: ['Fire'] },
		fieldChange: { corrosivefield: ['sludgewave', 'aciddownpour'], swampfield: ['surf', 'muddywater'] },
		changeMessage: {
			"The grassy terrain was corroded!": ['sludgewave', 'aciddownpour'],
			"The grassy terrain became marshy!": ['surf', 'muddywater'],
		},
		changeCounter: { swampfield: 3 },
		counterIncreases: { 1: ['surf'], 2: ['muddywater'] },
		counterMessages: { "The ground became waterlogged...": ['surf', 'muddywater'] },
		terrain: 'grassyterrain',
		endMessage: "The grass disappeared from the battlefield.",
		overlay: {
			damageMods: { 1.5: ['fairywind', 'silverwind', 'ominouswind', 'icywind', 'razorwind', 'gust', 'twister'] },
			moveMessages: {
				"The wind picked up strength from the field!": [
					'fairywind', 'silverwind', 'ominouswind', 'icywind', 'razorwind', 'gust', 'twister',
				],
			},
		},
		onWeatherChange(target, source) {
			if (!this.field.isWeather('desolateland')) return;
			this.add('-message', "The extremely harsh sunlight dried out the meadow!");
			this.field.addPseudoWeather('desertfield', source);
		},
		onBasePower(basePower, source, target, move) {
			if (!this.field.isTerrain('grassyterrain')) return;
			if (['earthquake', 'bulldoze', 'magnitude'].includes(move.id) && target.isGrounded() &&
				!target.isSemiInvulnerable()) {
				return this.chainModify(2);
			}
			if (move.type === 'Grass' && source.isGrounded()) return this.chainModify([4096, 5325]);
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('overgrow') && move.type === 'Grass' && source.hp > source.maxhp / 3) {
				return this.chainModify(1.5);
			}
		},
		onModifySpA(spa, source, target, move) {
			if (source.hasAbility('overgrow') && move.type === 'Grass' && source.hp > source.maxhp / 3) {
				return this.chainModify(1.5);
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id !== 'cottondown') return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'coil')) move.boosts = { atk: 2, def: 2, accuracy: 2 };
			if (this.dex.countsAs('Moves', move.id, 'growth')) move.boosts = { atk: 2, spa: 2 };
			if (this.dex.countsAs('Moves', move.id, 'cottonspore')) move.boosts = { spe: -3 };
			if (this.dex.countsAs('Moves', move.id, ['absorb', 'megadrain', 'gigadrain', 'hornleech'])) move.drain = [3, 4];
			if (this.dex.countsAs('Moves', move.id, 'naturesmadness')) {
				move.damageCallback = function (pokemon, target) {
					return this.clampIntRange(Math.floor(target.getUndynamaxedHP() * 0.75), 1);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'floralhealing')) {
				move.onHit = function (target) {
					if (!this.heal(target.baseMaxhp)) {
						this.add('-fail', target, 'heal');
						return this.NOT_FAIL;
					}
				};
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'worryseed') && this.lastSuccessfulMoveThisTurn === move.id && target?.hp) {
				this.boost({ atk: -1 }, target, source, move);
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (target.hasItem('bigroot') && ['drain', 'leechseed', 'ingrain', 'aquaring', 'strengthsap'].includes(effect?.id)) {
				this.chainModify(16, 13);
			}
			if (effect?.id === 'leechseed') return Math.round(damage * 1.3);
			if (effect?.effectType === 'Move' && this.dex.countsAs('Moves', effect.id, 'synthesis')) {
				return this.modify(target.maxhp, 0.75);
			}
		},
		onResidualOrder: 28,
		onResidualSubOrder: 1,
		onResidual(pokemon) {
			if (pokemon.hasAbility('sapsipper') && pokemon.hp < pokemon.maxhp) {
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('harvest') && pokemon.hp && !pokemon.item && this.dex.items.get(pokemon.lastItem).isBerry) {
				pokemon.setItem(pokemon.lastItem);
				pokemon.lastItem = '';
				this.add('-item', pokemon, pokemon.getItem(), '[from] ability: Harvest');
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	mistyterrainfield: {
		name: "Misty Terrain Field",
		seed: 'elementalseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Fairy',
		introMessage: "Mist settles on the field.",
		naturePower: 'mistball',
		secretPower: { chance: 30, boosts: { spa: -1 } },
		damageMods: {
			0: ['selfdestruct', 'explosion', 'mindblown'],
			1.5: [
				'mysticalfire', 'magicalleaf', 'doomdesire', 'doomdummy', 'icywind', 'mistball', 'aurasphere',
				'steameruption', 'silverwind', 'moongeistbeam', 'smog', 'clearsmog', 'strangesteam', 'springtidestorm',
				'hydrosteam',
			],
			0.5: ['darkpulse', 'shadowball', 'nightdaze'],
		},
		accuracyMods: { 100: ['sweetkiss'] },
		moveMessages: {
			"The mist's energy strengthened the attack!": [
				'mysticalfire', 'magicalleaf', 'doomdummy', 'icywind', 'mistball', 'aurasphere', 'steameruption',
				'silverwind', 'moongeistbeam', 'smog', 'clearsmog', 'strangesteam', 'springtidestorm', 'hydrosteam',
			],
			"The mist softened the attack...": ['darkpulse', 'shadowball', 'nightdaze'],
			"The damp mist prevented the explosion...": ['selfdestruct', 'explosion', 'mindblown'],
		},
		typeBoosts: { 1.5: ['Fairy'], 0.5: ['Dragon'] },
		typeMessages: {
			"The Misty Terrain strengthened the attack!": ['Fairy'],
			"The Misty Terrain weakened the attack!": ['Dragon'],
		},
		fieldChange: {
			none: [
				'whirlwind', 'gust', 'razorwind', 'defog', 'hurricane', 'twister', 'tailwind', 'supersonicskystrike',
				'bleakwindstorm',
			],
			corrosivemistfield: ['clearsmog', 'smog', 'poisongas', 'aciddownpour', 'corrosivegas'],
		},
		changeMessage: {
			"The mist was blown away!": [
				'whirlwind', 'gust', 'razorwind', 'defog', 'hurricane', 'twister', 'tailwind', 'supersonicskystrike',
				'bleakwindstorm',
			],
			"The mist was corroded!": ['clearsmog', 'smog', 'poisongas', 'aciddownpour'],
		},
		changeCounter: { corrosivemistfield: 2 },
		counterIncreases: { 1: ['clearsmog', 'poisongas', 'smog', 'corrosivegas'], 2: ['aciddownpour'] },
		counterMessages: { "Poison spread through the mist!": ['clearsmog', 'poisongas', 'smog', 'corrosivegas'] },
		keepBackup: ['clearsmog', 'smog', 'poisongas', 'aciddownpour', 'corrosivegas'],
		terrain: 'mistyterrain',
		endMessage: "The mist disappeared from the battlefield.",
		overlay: {
			damageMods: {
				1.5: [
					'mysticalfire', 'magicalleaf', 'doomdesire', 'icywind', 'mistball', 'aurasphere', 'steameruption',
					'silverwind', 'moongeistbeam', 'smog', 'clearsmog', 'strangesteam', 'springtidestorm', 'hydrosteam',
				],
			},
			moveMessages: {
				"The mist's energy strengthened the attack!": [
					'mysticalfire', 'magicalleaf', 'doomdesire', 'icywind', 'mistball', 'aurasphere', 'steameruption',
					'silverwind', 'moongeistbeam', 'smog', 'clearsmog', 'strangesteam', 'springtidestorm', 'hydrosteam',
				],
			},
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('watercompaction')) this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
		},
		onBasePowerPriority: 30,
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'pixilate') this.chainModify(5, 4);
			if (move.type === 'Dragon' && target.isGrounded() && !target.isSemiInvulnerable() &&
				this.field.isTerrain('mistyterrain')) {
				this.chainModify(2);
			}
		},
		onModifyDef(def, target) {
			if (target.hasAbility('marvelscale') && !target.status) return this.chainModify(1.5);
		},
		onModifySpD(spd, target) {
			if (target.hasType('Fairy')) return this.chainModify(1.5);
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'soulheart') boost.spd = 1;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'aromaticmist')) move.boosts = { spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'cosmicpower')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'sweetscent')) move.boosts = { evasion: -2, def: -1, spd: -1 };
		},
		onHit(target, source, move) {
			const wish = source.side.slotConditions[source.position]?.['wish'];
			if (this.dex.countsAs('Moves', move.id, 'wish') && wish?.startingTurn === this.getOverflowedTurnCount()) {
				wish.hp = source.maxhp * 0.75;
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'aquaring') return damage * 2;
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('dryskin') && pokemon.hp < pokemon.maxhp) {
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				this.add('-message', `${pokemon.name} was healed a little by the mist!`);
			}
		},
		onSeed(pokemon) {
			if (pokemon.side.addSlotCondition(pokemon, 'wish', pokemon) && !this.turn) this.log.pop();
			pokemon.side.slotConditions[pokemon.position]['wish'].hp = Math.floor((pokemon.maxhp + 1) * 0.75);
			pokemon.side.slotConditions[pokemon.position]['wish'].startingTurn = Math.max(this.turn - 1, 0);
		},
	},
	bigtoparena: {
		name: "Big Top Arena",
		seed: 'syntheticseed',
		seedBoosts: { atk: 1 },
		mimicry: 'Fighting',
		introMessage: "Now presenting...!",
		naturePower: 'acrobatics',
		secretPower: { chance: 30, boosts: { spd: -1 } },
		damageMods: {
			1.5: [
				'vinewhip', 'powerwhip', 'firelash', 'fierydance', 'petaldance', 'revelationdance', 'fly', 'acrobatics',
				'firstimpression', 'drumbeating', 'payday', 'flowertrick', 'aquastep', 'makeitrain',
			],
		},
		accuracyMods: { 100: ['sing'] },
		moveMessages: {
			"Back, foul beast!": ['vinewhip', 'powerwhip', 'firelash'],
			"What grace!": ['fierydance', 'petaldance', 'revelationdance', 'aquastep'],
			"An extravagant aerial finish!": ['fly', 'acrobatics'],
			"And what an entrance it is!": ['firstimpression'],
			"And a little extra for you, darling!": ['payday', 'makeitrain'],
			"Loud and clear!": ['drumbeating'],
			"A spectacular magic trick!": ['flowertrick'],
		},
		flagBoosts: { 1.5: ['sound'] },
		flagMessages: { "Loud and clear!": ['sound'] },
		onEntry(pokemon) {
			if (pokemon.hasAbility('zerotohero') && pokemon.species.id === 'palafinhero' && !pokemon.m.cheered) {
				pokemon.m.cheered = true;
				pokemon.addVolatile('helpinghand', pokemon);
				this.add('-message', `The crowd cheers for ${pokemon.name}!`);
			}
			if (pokemon.hasAbility('costar') && pokemon.allies().length) {
				this.boost({ atk: 1, spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (!this.effectState[`lunardance${pokemon.side.id}${pokemon.position}`]) return;
			delete this.effectState[`lunardance${pokemon.side.id}${pokemon.position}`];
			pokemon.side.removeSlotCondition(pokemon, 'lunardance');
			this.boost({ atk: 1, def: 1, spa: 1, spd: 1, spe: 1 }, pokemon, pokemon);
			this.add('-message', `${pokemon.name} became cloaked in mystical moonlight!`);
		},
		onWeatherChange() {
			if (this.field.isWeather('snowscape') && this.field.weatherState.duration === 5 &&
				this.activeMove && this.dex.countsAs('Moves', this.activeMove.id, 'chillyreception')) {
				this.field.weatherState.duration = 8;
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('punkrock') && move.flags['sound']) this.chainModify(15, 13);
			if (this.dex.countsAs('Moves', move.id, 'acrobatics') && source.item) this.chainModify(2);
			if ((move.type !== 'Fighting' || move.category !== 'Physical') &&
				!this.dex.countsAs('Moves', move.id, STRIKER_MOVES)) {
				return;
			}
			const strong = source.hasAbility(['hugepower', 'guts', 'purepower', 'sheerforce']);
			const roll = STRIKER_ROLLS[
				this.clampIntRange((strong ? (this.random(14) < 8 ? 13 : 14) : this.random(14)) + source.boosts.atk, 0, 14)
			];
			this.add('-message', "WHAMMO!");
			this.add('-message', roll >= 3 ? "...OVER 9000!!!" : roll >= 2 ? "...POWERFUL!" : roll >= 1.5 ? "...NICE!" :
				roll >= 1 ? "...OK!" : "...WEAK!");
			return this.chainModify(roll);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'dragondance')) move.boosts = { atk: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'quiverdance')) move.boosts = { spa: 2, spd: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'swordsdance')) move.boosts = { atk: 3 };
			if (this.dex.countsAs('Moves', move.id, 'featherdance')) move.boosts = { atk: -3 };
			if (this.dex.countsAs('Moves', move.id, 'victorydance')) move.boosts = { atk: 2, def: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'teeterdance')) move.boosts = { def: -1 };
			if (this.dex.countsAs('Moves', move.id, 'noretreat')) {
				move.onTry = undefined;
				move.volatileStatus = undefined;
				move.boosts = { def: -1, spd: -1, atk: 2, spa: 2, spe: 2 };
			}
			if (this.dex.countsAs('Moves', move.id, 'clangoroussoul')) {
				move.boosts = { atk: 2, def: 2, spa: 2, spd: 2, spe: 2 };
				move.onTry = function (source) {
					if (source.hp <= Math.floor(source.maxhp / 2) || source.maxhp === 1) return false;
				};
				move.onHit = function (pokemon) {
					this.directDamage(Math.floor(pokemon.maxhp / 2));
				};
			}
		},
		onAfterMove(source, target, move) {
			if (source.hp && source.hasAbility('dancer') && move.flags['dance'] && !move.isExternal) {
				this.boost({ spa: 1, spe: 1 }, source, source, source.getAbility());
			}
			if (this.lastSuccessfulMoveThisTurn !== move.id) return;
			if (this.dex.countsAs('Moves', move.id, 'lunardance')) {
				this.effectState[`lunardance${source.side.id}${source.position}`] = true;
			}
			if (this.dex.countsAs('Moves', move.id, 'bellydrum') && source.hp) {
				this.boost({ def: 1, spd: 1 }, source, source, move);
			}
			if (this.dex.countsAs('Moves', move.id, 'spotlight')) {
				if (source.hp) this.boost({ atk: 1, spa: 1 }, source, source, move);
				if (target?.hp) this.boost({ atk: 1, spa: 1 }, target, source, move);
			}
			if (this.dex.countsAs('Moves', move.id, 'encore') && target?.volatiles['encore']) {
				target.volatiles['encore'].duration = 6;
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('helpinghand');
		},
	},
	volcanicfield: {
		name: "Volcanic Field",
		seed: 'elementalseed',
		seedBoosts: { atk: 1, spa: 1, spe: 1 },
		mimicry: 'Fire',
		introMessage: "The field is molten!",
		naturePower: 'flamethrower',
		secretPower: { chance: 30, status: 'brn' },
		damageMods: { 2: ['smog', 'clearsmog'], 1.5: ['smackdown', 'thousandarrows', 'rockslide', 'infernalparade'] },
		accuracyMods: { 100: ['willowisp'] },
		moveMessages: {
			"The flames spread from the attack!": ['smog', 'clearsmog', 'infernalparade'],
			"{1} was knocked into the flames!": ['smackdown', 'thousandarrows', 'rockslide'],
		},
		typeMods: { Fire: ['smackdown', 'smog', 'clearsmog', 'thousandarrows', 'rockslide'] },
		typeBoosts: { 1.5: ['Fire'], 0.5: ['Grass', 'Ice'] },
		typeMessages: {
			"The blaze amplified the attack!": ['Fire'],
			"The blaze softened the attack...": ['Grass', 'Ice'],
		},
		typeConditions: { grounded: ['Fire'], targetGrounded: ['Grass'] },
		fieldChange: {
			cave: [
				'whirlwind', 'gust', 'razorwind', 'defog', 'hurricane', 'twister', 'tailwind', 'supersonicskystrike',
				'watersport', 'surf', 'muddywater', 'waterspout', 'waterpledge', 'sparklingaria', 'sludgewave',
				'sandtomb', 'continentalcrush', 'hydrovortex', 'oceanicoperetta',
			],
		},
		changeMessage: {
			"The grime snuffed out the flame!": ['sludgewave'],
			"The wind snuffed out the flame!": [
				'whirlwind', 'gust', 'razorwind', 'defog', 'hurricane', 'twister', 'tailwind', 'supersonicskystrike',
			],
			"The water snuffed out the flame!": [
				'watersport', 'surf', 'muddywater', 'waterspout', 'waterpledge', 'sparklingaria', 'hydrovortex',
				'oceanicoperetta',
			],
			"The sand snuffed out the flame!": ['sandtomb', 'continentalcrush'],
		},
		statusShields: ['burningbulwark'],
		onFieldStart() {
			if (!['hail', 'snowscape'].includes(this.field.weather)) return;
			this.add('-message', this.field.weather === 'hail' ? "The hail melted away!" : "The snow melted away!");
			this.field.clearWeather();
		},
		onSetWeather(target, source, weather) {
			if (!['hail', 'snowscape'].includes(weather.id)) return;
			this.add('-message', weather.id === 'hail' ? "The hail melted away." : "The snow melted away.");
			return false;
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('magmaarmor')) this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onSwitchIn(pokemon) {
			if (pokemon.species.id === 'eiscue' && pokemon.hasAbility('iceface')) {
				pokemon.formeChange('Eiscue-Noice', pokemon.getAbility(), true);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('flareboost') && source.status !== 'brn' && move.category === 'Special') this.chainModify(1.5);
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('blaze') && move.type === 'Fire' && source.hp > source.maxhp / 3) this.chainModify(1.5);
		},
		onModifySpA(atk, source, target, move) {
			if (source.hasAbility('blaze') && move.type === 'Fire' && source.hp > source.maxhp / 3) this.chainModify(1.5);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'smokescreen')) move.boosts = { accuracy: -2 };
		},
		onSetStatus(status) {
			if (status.id === 'frz') return false;
		},
		onTryAddVolatile(status, target, source, effect) {
			if (status.id === 'confusion' && effect?.id === 'lockedmove' &&
				this.dex.countsAs('Moves', target.volatiles['lockedmove'].move, 'ragingfury')) {
				return null;
			}
		},
		onDamage(damage, target, source, effect) {
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'firespin')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onWeather(target) {
			if (!this.field.isWeather(['raindance', 'primordialsea', 'sandstorm'])) return;
			this.add('-message', this.field.isWeather('sandstorm') ?
				"The sand snuffed out the flame!" : "The rain snuffed out the flame!");
			this.field.addPseudoWeather('cave', target, this.effect);
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			let burned = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility('flashfire') && !pokemon.volatiles['flashfire']) pokemon.addVolatile('flashfire');
				if (!pokemon.isGrounded() || pokemon.hasType('Fire') || pokemon.volatiles['aquaring'] ||
					pokemon.volatiles['dig'] || pokemon.volatiles['dive'] ||
					pokemon.hasAbility([
						'flareboost', 'magmaarmor', 'flamebody', 'flashfire', 'waterveil', 'magicguard', 'heatproof', 'waterbubble',
					])) {
					continue;
				}
				if (pokemon.hasAbility('wellbakedbody')) {
					this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
					continue;
				}
				if (!burned) this.add('-message', "The Pokémon were burned by the field!");
				burned = true;
				const multiplier = 2 ** this.dex.getEffectiveness('Fire', pokemon) * (pokemon.volatiles['tarshot'] ? 2 : 1) *
					(pokemon.hasAbility(['leafguard', 'icebody', 'fluffy', 'grasspelt']) ? 2 : 1);
				this.damage(Math.floor(pokemon.baseMaxhp / 8 * multiplier), pokemon, null, this.effect);
				if (pokemon.hp && pokemon.hasAbility('thermalexchange')) {
					this.boost({ atk: 1 }, pokemon, pokemon, pokemon.getAbility());
				}
			}
		},
		onResidualOrder: 28,
		onResidual(pokemon) {
			if (pokemon.hasAbility('steamengine') && pokemon.activeTurns) this.boost({ spe: 1 }, pokemon, pokemon);
			if (pokemon.species.id === 'eiscue' && pokemon.hasAbility('iceface')) {
				pokemon.formeChange('Eiscue-Noice', pokemon.getAbility(), true);
			}
			if (pokemon.moveThisTurn === 'burnup') {
				pokemon.setType(pokemon.species.types);
				this.add('-start', pokemon, 'typechange', pokemon.getTypes().join('/'), '[silent]');
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('partiallytrapped', pokemon, this.dex.getActiveMove('firespin'));
			if (pokemon.volatiles['partiallytrapped']) pokemon.volatiles['partiallytrapped'].duration = 5;
		},
	},
	swampfield: {
		name: "Swamp Field",
		seed: 'telluricseed',
		seedBoosts: { def: 1 },
		mimicry: 'Water',
		introMessage: "The field is swamped.",
		naturePower: 'muddywater',
		secretPower: { chance: 30, boosts: { spe: -1 } },
		damageMods: {
			0: ['selfdestruct', 'explosion', 'mindblown'],
			1.5: [
				'mudbomb', 'mudshot', 'mudslap', 'mudbarrage', 'muddywater', 'sludgewave', 'gunkshot', 'brine',
				'smackdown', 'thousandarrows', 'hydrovortex', 'savagespinout',
			],
			0.25: ['earthquake', 'magnitude', 'bulldoze'],
		},
		accuracyMods: { 100: ['sleeppowder', 'stunspore', 'poisonpowder'] },
		moveMessages: {
			"The murk strengthened the attack!": [
				'mudbomb', 'mudshot', 'mudslap', 'mudbarrage', 'muddywater', 'sludgewave', 'gunkshot', 'brine',
				'smackdown', 'thousandarrows', 'hydrovortex',
			],
			"The attack dissipated in the soggy ground...": ['earthquake', 'magnitude', 'bulldoze'],
			"The dampness prevents the explosion!": ['selfdestruct', 'explosion', 'mindblown'],
			"There are bugs EVERYWHERE!": ['savagespinout'],
		},
		typeMods: { Water: ['smackdown', 'thousandarrows'] },
		typeBoosts: { 1.3: ['Bug', 'Water', 'Grass'], 0.8: ['Fire'] },
		typeMessages: {
			"Bugs are swarming!": ['Bug'],
			"The dampness strengthened the attack!": ['Water'],
			"Thick mangroves line the area!": ['Grass'],
			"The dampness weakened the flame...": ['Fire'],
		},
		gulpMissile: 'cramorantgulping',
		onEntry(pokemon) {
			if (pokemon.hasAbility('rattled')) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'mudshot')) move.secondaries = [{ chance: 100, boosts: { spe: -2 } }];
			if (this.dex.countsAs('Moves', move.id, 'strugglebug')) move.secondaries = [{ chance: 100, boosts: { spa: -2 } }];
			if (this.dex.countsAs('Moves', move.id, 'shelter')) move.boosts = { def: 3 };
			if (this.dex.countsAs('Moves', move.id, 'stringshot')) {
				const stat = this.sample(OMNI_STATS);
				move.boosts = stat === 'spe' ? { spe: -3 } : { spe: -2, [stat]: -1 };
			}
		},
		onPrepareHit(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'roar')) this.add('-message', "What are ya doin' in my swamp?!");
		},
		onHit(target, source, move) {
			if (this.dex.countsAs('Moves', move.id, 'spiderweb') && target.volatiles['trapped']) {
				target.volatiles['trapped'].swampWeb = true;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (this.dex.countsAs('Moves', move.id, 'attackorder')) this.boost({ [this.sample(OMNI_STATS)]: -1 }, target, source);
			if (target.hasAbility('gooey') && source.hp && this.checkMoveMakesContact(move, source, target)) {
				this.boost({ spe: -1 }, source, target, target.getAbility(), true);
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'aquaring') return damage * 2;
			if (['drain', 'leechseed', 'strengthsap'].includes(effect?.id) && source?.hp && source !== target) {
				this.boost({ [this.sample(OMNI_STATS)]: -1 }, source, target);
			}
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			let sank = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.isGrounded() && !pokemon.hasItem(['heavydutyboots', 'clearamulet']) &&
					!pokemon.hasAbility(['whitesmoke', 'clearbody', 'quickfeet', 'swiftswim', 'propellertail']) &&
					this.boost({ spe: pokemon.volatiles['partiallytrapped'] ? -2 : -1 }, pokemon)) {
					sank = true;
				}
				if (pokemon.hasAbility('dryskin')) this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				const trapped = pokemon.volatiles['trapped'];
				if (trapped?.swampWeb) this.boost({ [this.sample(OMNI_STATS)]: -1 }, pokemon, trapped.source);
				if (pokemon.hasAbility('watercompaction') && pokemon.isGrounded()) {
					this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
				}
			}
			if (sank) this.add('-message', "The Pokémon's Speed sank...");
		},
		onResidualOrder: 13,
		onResidual(pokemon) {
			const trap = pokemon.volatiles['partiallytrapped'];
			if (trap && this.dex.countsAs('Moves', trap.sourceEffect.id, ['snaptrap', 'infestation'])) {
				this.boost({ [this.sample(OMNI_STATS)]: -1 }, pokemon);
			}
			if ((pokemon.status === 'slp' || pokemon.hasAbility('comatose')) && !pokemon.hasAbility('magicguard')) {
				this.add('-message', `${pokemon.name}'s strength is sapped by the swamp!`);
				this.damage(pokemon.baseMaxhp / (trap ? 8 : 16), pokemon, null, this.effect);
			}
		},
		onSeed(pokemon) {
			if (!pokemon.getAbility().flags['cantsuppress']) pokemon.setAbility('clearbody');
		},
	},
	rainbowfield: {
		name: "Rainbow Field",
		seed: 'magicalseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Dragon',
		introMessage: "What does it mean?",
		endMessage: "The rainbow disappeared.",
		naturePower: 'aurorabeam',
		secretPower: {
			chance: 30,
			onHit(target, source) {
				const effect = this.sample(['par', 'psn', 'brn', 'frz', 'slp']);
				if (effect === 'confusion') target.addVolatile(effect, source);
				else target.trySetStatus(effect, source);
			},
		},
		damageMods: {
			1.5: [
				'silverwind', 'mysticalfire', 'dragonpulse', 'triattack', 'sacredfire', 'firepledge', 'waterpledge',
				'grasspledge', 'aurorabeam', 'mirrorbeam', 'judgment', 'relicsong', 'hiddenpower', 'secretpower',
				'weatherball', 'mistball', 'heartstamp', 'moonblast', 'zenheadbutt', 'sparklingaria', 'fleurcannon',
				'prismaticlaser', 'twinkletackle', 'oceanicoperetta', 'solarbeam', 'solarblade', 'dazzlinggleam',
				'luminacrash',
			],
			0.5: ['darkpulse', 'shadowball', 'nightdaze', 'neverendingnightmare'],
		},
		moveMessages: {
			"The attack was rainbow-charged!": [
				'silverwind', 'mysticalfire', 'dragonpulse', 'triattack', 'sacredfire', 'firepledge', 'waterpledge',
				'grasspledge', 'aurorabeam', 'mirrorbeam', 'judgment', 'relicsong', 'hiddenpower', 'secretpower',
				'weatherball', 'mistball', 'heartstamp', 'moonblast', 'zenheadbutt', 'sparklingaria', 'fleurcannon',
				'prismaticlaser', 'twinkletackle', 'oceanicoperetta', 'solarbeam', 'solarblade', 'dazzlinggleam',
				'luminacrash',
			],
			"The rainbow softened the attack...": ['darkpulse', 'shadowball', 'nightdaze', 'neverendingnightmare'],
		},
		overlay: {
			damageMods: {
				1.5: [
					'silverwind', 'mysticalfire', 'dragonpulse', 'triattack', 'sacredfire', 'firepledge', 'waterpledge',
					'grasspledge', 'aurorabeam', 'mirrorbeam', 'judgment', 'relicsong', 'hiddenpower', 'secretpower',
					'weatherball', 'mistball', 'heartstamp', 'moonblast', 'zenheadbutt', 'sparklingaria', 'fleurcannon',
					'prismaticlaser',
				],
			},
			moveMessages: {
				"The attack was rainbow-charged!": [
					'silverwind', 'mysticalfire', 'dragonpulse', 'triattack', 'sacredfire', 'firepledge', 'waterpledge',
					'grasspledge', 'aurorabeam', 'mirrorbeam', 'judgment', 'relicsong', 'hiddenpower', 'secretpower',
					'weatherball', 'mistball', 'heartstamp', 'moonblast', 'zenheadbutt', 'sparklingaria', 'fleurcannon',
					'prismaticlaser',
				],
			},
		},
		typeBoosts: { 1.5: ['Normal'] },
		typeMessages: { "The rainbow energized the attack!": ['Normal'] },
		typeConditions: { special: ['Normal'] },
		fieldChange: { none: ['lightthatburnsthesky', 'sandsearstorm'] },
		changeMessage: {
			"The rainbow was consumed!": ['lightthatburnsthesky'],
			"The sandstorm blocked out the rainbow!": ['sandsearstorm'],
		},
		onWeather(target) {
			if (!this.field.isWeather(['sandstorm', 'hail', 'snowscape'])) return;
			this.add('-message', "The weather blocked out the rainbow!");
			const rule = this.dex.conditions.get('rejuvenationfields');
			this.singleEvent('BreakField', rule, this.field.pseudoWeather[rule.id], target);
		},
		onResidual(pokemon) {
			if (pokemon.hasAbility('cloudnine')) {
				const stats = [...OMNI_STATS, 'accuracy', 'evasion'].filter(stat => pokemon.boosts[stat as BoostID] < 6);
				if (stats.length) this.boost({ [this.sample(stats)]: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if ((pokemon.status === 'slp' || pokemon.hasAbility('comatose')) && this.heal(pokemon.baseMaxhp / 16, pokemon)) {
				this.add('-message', `${pokemon.name} recovered health in its peaceful sleep!`);
			}
		},
		onDamage(damage, target, source, effect) {
			if (['nightmare', 'baddreams'].includes(effect?.id)) return false;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'soulheart') boost.spd = 1;
		},
		onModifyDef(def, target) {
			if (target.hasAbility('prismarmor')) this.chainModify(1.33);
			if (target.hasAbility('marvelscale') && !target.status) this.chainModify(1.5);
		},
		onModifySpD(spd, target) {
			if (target.hasAbility('prismarmor')) this.chainModify(1.33);
		},
		onAccuracy(accuracy, target, source, move) {
			if (move.category === 'Status' && typeof accuracy === 'number' && target.hasAbility('wonderskin')) return false;
		},
		onModifyDamage(damage, source, target, move) {
			if (move.type === 'Poison' && target.alliesAndSelf().some(ally => ally.hasAbility('pastelveil'))) {
				return this.chainModify(0.5);
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['solarbeam', 'solarblade'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onModifyMovePriority: -3,
		onModifyMove(move, pokemon) {
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, 'meditate')) move.boosts = { atk: 3 };
			if (this.dex.countsAs('Moves', move.id, 'cosmicpower')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'sonicboom')) move.damage = 140;
			if (this.dex.countsAs('Moves', move.id, 'weatherball') && move.basePower === this.dex.moves.get(move.id).basePower) {
				move.basePower *= 2;
			}
			if (move.type === 'Normal' && move.category === 'Special') {
				move.rolledType = this.sample(this.dex.types.names().filter(type => !['Normal', 'Stellar'].includes(type)));
			}
			const flinches = this.dex.moves.get(move.id).secondaries?.some(secondary => secondary.volatileStatus === 'flinch');
			const grace = pokemon.hasAbility('serenegrace');
			if (grace && flinches) return;
			for (const secondary of move.secondaries || []) {
				if (secondary.volatileStatus === 'flinch' && !flinches && (grace || pokemon.hasAbility('stench'))) continue;
				if (secondary.chance) secondary.chance *= 2;
			}
			if (move.self?.chance) move.self.chance *= 2;
		},
		onPrepareHit(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'sonicboom')) this.add('-message', "It's a Sonic Rainboom!");
		},
		onHit(target, source, move) {
			const wish = source.side.slotConditions[source.position]?.['wish'];
			if (this.dex.countsAs('Moves', move.id, 'wish') && wish?.startingTurn === this.getOverflowedTurnCount()) {
				wish.hp = source.maxhp * 0.75;
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (target === source && this.dex.countsAs('Moves', effect?.id, 'lifedew')) return damage * 2;
		},
		onSeed(pokemon) {
			if (pokemon.side.addSlotCondition(pokemon, 'wish', pokemon) && !this.turn) this.log.pop();
			pokemon.side.slotConditions[pokemon.position]['wish'].hp = Math.floor((pokemon.maxhp + 1) * 0.75);
			pokemon.side.slotConditions[pokemon.position]['wish'].startingTurn = Math.max(this.turn - 1, 0);
		},
	},
	corrosivefield: {
		name: "Corrosive Field",
		seed: 'telluricseed',
		mimicry: 'Poison',
		introMessage: "The field is corrupted!",
		naturePower: 'acidspray',
		secretPower: { chance: 30, status: 'psn' },
		damageMods: {
			2: ['acid', 'acidspray', 'grassknot', 'snaptrap'],
			1.5: [
				'smackdown', 'mudslap', 'mudshot', 'mudbomb', 'muddywater', 'whirlpool', 'thousandarrows', 'appleacid',
			],
		},
		accuracyMods: { 100: ['poisonpowder', 'sleeppowder', 'stunspore', 'toxic'] },
		moveMessages: {
			"The corrosion strengthened the attack!": [
				'smackdown', 'mudslap', 'mudshot', 'mudbomb', 'muddywater', 'whirlpool', 'thousandarrows', 'appleacid',
				'acid', 'acidspray', 'grassknot', 'snaptrap',
			],
		},
		typeMods: {
			Poison: [
				'smackdown', 'mudslap', 'mudshot', 'muddywater', 'whirlpool', 'mudbomb', 'thousandarrows', 'appleacid',
			],
		},
		typeAddOns: { Poison: ['Grass'] },
		fieldChange: { grassyterrainfield: ['seedflare', 'purify'] },
		changeMessage: { "The polluted field was purified!": ['seedflare', 'purify'] },
		onSwitchInPriority: 100,
		onSwitchIn(pokemon) {
			this.effectState.toxicSpikes = pokemon.side.sideConditions['toxicspikes']?.layers;
			if (!pokemon.isGrounded() || pokemon.hasType(['Poison', 'Steel']) || pokemon.hasItem('heavydutyboots') ||
				pokemon.hasAbility(['magicguard', 'poisonheal', 'immunity', 'wonderguard', 'toxicboost', 'pastelveil']) ||
				!this.dex.getImmunity('Poison', pokemon)) {
				return;
			}
			this.add('-message', `${pokemon.name} was seared by the corrosion!`);
			this.damage(Math.floor(pokemon.baseMaxhp / 4 * 2 ** this.dex.getEffectiveness('Poison', pokemon)), pokemon);
		},
		onEntry(pokemon) {
			if (this.effectState.toxicSpikes && pokemon.hp && !pokemon.side.sideConditions['toxicspikes']) {
				pokemon.side.addSideCondition('toxicspikes');
				Object.assign(pokemon.side.sideConditions['toxicspikes'], { layers: this.effectState.toxicSpikes });
			}
			delete this.effectState.toxicSpikes;
		},
		onModifyCritRatio(critRatio, source, target) {
			if (source.hasAbility('merciless') && source.isGrounded()) return 5;
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('corrosion')) return this.chainModify(1.5);
		},
		onModifySpA(spa, source) {
			if (source.hasAbility('corrosion')) return this.chainModify(1.5);
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('toxicboost') && !['psn', 'tox'].includes(source.status) && source.isGrounded() &&
				move.category === 'Physical') {
				this.chainModify(1.5);
			}
			if (this.dex.countsAs('Moves', move.id, ['venoshock', 'barbbarrage']) && !['psn', 'tox'].includes(target.status)) {
				this.chainModify(2);
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'acidarmor')) move.boosts = { def: 3 };
			if (this.dex.countsAs('Moves', move.id, 'venomdrench')) {
				move.onHit = function (target, source) {
					return !!this.boost({ atk: -1, spa: -1, spe: -1 }, target, source, move);
				};
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'floralhealing') && this.lastSuccessfulMoveThisTurn === move.id && target?.hp) {
				target.trySetStatus('psn', source, move);
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (source.hasAbility('toxicchain') && target.hp && !target.status && target.hasType(['Poison', 'Steel']) &&
				this.randomChance(3, 10)) {
				target.setStatus('tox', source, source.getAbility(), true);
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id !== 'ingrain' || target.hasType(['Poison', 'Steel'])) return;
			if (!target.hasAbility('magicguard')) {
				this.add('-message', `${target.name} absorbed foul nutrients with its roots!`);
				this.damage(target.baseMaxhp / 16, target);
			}
			return false;
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('poisonheal') && !['psn', 'tox'].includes(pokemon.status) && pokemon.isGrounded()) {
				this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('grasspelt') && !pokemon.hasType(['Poison', 'Steel'])) {
				this.add('-message', `${pokemon.name}'s pelt is withering!`);
				this.damage(pokemon.baseMaxhp / 8, pokemon);
			}
			if ((pokemon.status === 'slp' || pokemon.hasAbility('comatose')) && pokemon.isGrounded() &&
				!pokemon.hasType(['Poison', 'Steel']) &&
				!pokemon.hasAbility(['magicguard', 'poisonheal', 'toxicboost', 'wonderguard', 'immunity', 'pastelveil'])) {
				this.add('-message', `${pokemon.name} is seared by the corrosion!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('banefulbunker');
		},
	},
	corrosivemistfield: {
		name: "Corrosive Mist Field",
		seed: 'elementalseed',
		seedBoosts: { atk: 1, spa: 1 },
		mimicry: 'Poison',
		introMessage: "Corrosive mist settles on the field!",
		naturePower: 'corrosivegas',
		secretPower: { chance: 30, status: 'psn' },
		damageMods: { 1.5: ['bubblebeam', 'acidspray', 'bubble', 'smog', 'clearsmog', 'sparklingaria', 'appleacid'] },
		accuracyMods: { 100: ['toxic'] },
		moveMessages: {
			"The poison strengthened the attack!": [
				'bubblebeam', 'acidspray', 'bubble', 'smog', 'clearsmog', 'sparklingaria', 'appleacid',
			],
		},
		typeMods: { Poison: ['bubble', 'bubblebeam', 'energyball', 'sparklingaria', 'appleacid', 'mistyexplosion'] },
		typeBoosts: { 1.5: ['Fire'] },
		typeMessages: { "The toxic mist caught flame!": ['Fire'] },
		fieldChange: {
			none: [
				'whirlwind', 'gust', 'razorwind', 'defog', 'hurricane', 'twister', 'tailwind', 'supersonicskystrike',
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'incinerate', 'infernooverdrive', 'burningjealousy', 'selfdestruct', 'explosion', 'bleakwindstorm',
			],
			mistyterrainfield: ['seedflare'],
			corrosivefield: ['gravity'],
		},
		changeMessage: {
			"The mist was blown away!": [
				'whirlwind', 'gust', 'razorwind', 'defog', 'hurricane', 'twister', 'tailwind', 'supersonicskystrike',
				'bleakwindstorm',
			],
			"The polluted mist was purified!": ['seedflare'],
			"The toxic mist collected on the ground!": ['gravity'],
			"The toxic mist combusted!": [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'incinerate', 'infernooverdrive', 'burningjealousy', 'selfdestruct', 'explosion',
			],
		},
		keepBackup: ['gravity'],
		onFieldChange(change, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown', 'incinerate',
				'infernooverdrive', 'burningjealousy', 'selfdestruct', 'explosion',
			]) && this.getAllActive().some(pokemon => pokemon.hasAbility('damp'))) {
				return '';
			}
			return change;
		},
		onAfterMovePriority: 1,
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn === move.id && target?.hp &&
				this.dex.countsAs('Moves', move.id, ['floralhealing', 'lifedew'])) {
				target.trySetStatus('psn', source, move);
			}
			if (!this.dex.countsAs('Moves', move.id, [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown', 'incinerate',
				'infernooverdrive', 'burningjealousy', 'selfdestruct', 'explosion',
			])) {
				return;
			}
			if (this.getAllActive().some(pokemon => pokemon.hasAbility('damp'))) {
				this.add('-message', "The dampness prevents a complete explosion!");
				return;
			}
			for (const pokemon of this.getAllActive()) {
				if (pokemon.isSemiInvulnerable() || pokemon.hasAbility('flashfire') || pokemon.volatiles['protect'] ||
					pokemon.volatiles['commanding'] || pokemon.side.sideConditions['wideguard'] ||
					pokemon.side.sideConditions['matblock'] || (pokemon.side.sideConditions['quickguard'] && move.priority > 0)) {
					continue;
				}
				this.damage(pokemon.maxhp - (pokemon.volatiles['endure'] || pokemon.hasAbility('sturdy') ? 1 : 0), pokemon);
			}
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('watercompaction')) this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Flying' && move.category === 'Special') return typeMod + this.dex.getEffectiveness('Poison', type);
		},
		onModifyCritRatio(critRatio, source, target) {
			if (source.hasAbility('merciless')) return 5;
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('corrosion')) return this.chainModify(1.5);
		},
		onModifySpA(spa, source) {
			if (source.hasAbility('corrosion')) return this.chainModify(1.5);
		},
		onBasePower(basePower, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'mistyexplosion') && source.isGrounded()) this.chainModify(1.5);
			if (source.hasAbility('toxicboost') && !['psn', 'tox'].includes(source.status) && move.category === 'Physical') {
				this.chainModify(1.5);
			}
			if (this.dex.countsAs('Moves', move.id, ['venoshock', 'barbbarrage']) && !['psn', 'tox'].includes(target.status)) {
				this.chainModify(2);
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'acidarmor')) move.boosts = { def: 3 };
			if (this.dex.countsAs('Moves', move.id, 'smokescreen')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'venomdrench')) {
				move.onHit = function (target, source) {
					return !!this.boost({ atk: -1, spa: -1, spe: -1 }, target, source, move);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'corrosivegas')) move.boosts = { atk: -1, def: -1, spa: -1, spd: -1, spe: -1 };
		},
		onDamagingHit(damage, target, source, move) {
			if (source.hasAbility('toxicchain') && target.hp && !target.status && target.hasType(['Poison', 'Steel']) &&
				this.randomChance(3, 10)) {
				target.setStatus('tox', source, source.getAbility(), true);
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'aftermath') return target.baseMaxhp / 2;
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id !== 'aquaring' || target.hasType(['Poison', 'Steel'])) return;
			this.add('-message', `${target.name}'s Aqua Ring absorbed the poison!`);
			this.damage(target.baseMaxhp / 16, target);
			return false;
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			if (this.getAllActive().some(pokemon => pokemon.hasAbility('neutralizinggas'))) return;
			let poisoned = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.status || !pokemon.runStatusImmunity('psn')) continue;
				if (pokemon.setStatus('psn', null, this.effect) && !poisoned) {
					this.add('-message', "The Pokémon were poisoned by the corrosive mist!");
					poisoned = true;
				}
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('poisonheal') && !['psn', 'tox'].includes(pokemon.status)) {
				this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
			}
			if (!pokemon.hasAbility('dryskin') || pokemon.hasType('Steel')) return;
			if (pokemon.hasType('Poison')) {
				if (pokemon.hp < pokemon.maxhp) this.add('-message', `${pokemon.name} was healed by the poison!`);
				this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
			} else {
				this.add('-message', `${pokemon.name} absorbed the poison!`);
				this.damage(pokemon.baseMaxhp / 8, pokemon);
			}
		},
		onTerrainChange() {
			if (this.field.isTerrain('mistyterrain')) this.field.clearTerrain();
		},
		onSeed(pokemon) {
			pokemon.trySetStatus('psn', pokemon);
		},
	},
	desertfield: {
		name: "Desert Field",
		seed: 'telluricseed',
		seedBoosts: { def: 1, spd: 1, spe: 1 },
		mimicry: 'Ground',
		introMessage: "The field is rife with sand.",
		naturePower: 'sandtomb',
		secretPower: { chance: 30, boosts: { accuracy: -1 } },
		damageMods: {
			0: ['soak', 'aquaring', 'lifedew'],
			1.5: [
				'needlearm', 'pinmissile', 'dig', 'sandtomb', 'heatwave', 'thousandwaves', 'burnup',
				'searingsunrazesmash', 'hydrosteam', 'solarblade', 'solarbeam', 'scald', 'steameruption',
				'sandsearstorm', 'boneclub', 'bonerush', 'bonemerang', 'shadowbone', 'scorchingsands',
			],
		},
		moveMessages: {
			"The desert strengthened the attack!": [
				'needlearm', 'pinmissile', 'dig', 'sandtomb', 'heatwave', 'thousandwaves', 'burnup',
				'searingsunrazesmash', 'solarblade', 'solarbeam', 'scald', 'steameruption', 'hydrosteam',
				'sandsearstorm', 'scorchingsands',
			],
			"The lifeless desert strengthened the attack!": ['boneclub', 'bonerush', 'bonemerang', 'shadowbone'],
			"The desert is too dry...": ['soak', 'aquaring', 'lifedew'],
		},
		typeBoosts: { 0.5: ['Water', 'Electric'] },
		typeMessages: { "The desert softened the attack...": ['Water', 'Electric'] },
		typeConditions: { grounded: ['Water'], targetGrounded: ['Electric'] },
		typeExceptions: { Water: ['scald', 'steameruption', 'hydrosteam'] },
		onEntry(pokemon) {
			if (!pokemon.hasAbility('protosynthesis') || pokemon.volatiles['protosynthesis']) return;
			pokemon.addVolatile('protosynthesis');
			if (pokemon.volatiles['protosynthesis']) {
				Object.assign(pokemon.volatiles['protosynthesis'], { fromBooster: true, newWorld: true });
			}
		},
		onFieldEnd() {
			for (const pokemon of this.getAllActive()) {
				if (pokemon.volatiles['protosynthesis']?.newWorld) pokemon.removeVolatile('protosynthesis');
			}
		},
		onWeatherChange() {
			if (['sunnyday', 'sandstorm'].includes(this.field.weather) && this.field.weatherState.duration === 5) {
				this.field.weatherState.duration = 8;
			}
		},
		onWeather(target) {
			if (target.effectiveWeather() === 'sunnyday' && target.hasType(['Grass', 'Water']) &&
				!target.hasAbility(['solarpower', 'chlorophyll'])) {
				this.add('-message', `${target.name} was hurt by the sunlight!`);
				this.damage(target.baseMaxhp / 8, target);
			}
		},
		onTryHit(target, source, move) {
			if (move.type === 'Water' && target !== source && target.hasType(['Grass', 'Water']) &&
				['sunnyday', 'desolateland'].includes(target.effectiveWeather())) {
				if (this.heal(target.baseMaxhp / 4, target)) {
					this.add('-message', `${target.name} had its HP restored.`);
				} else {
					this.add('-immune', target);
				}
				return null;
			}
		},
		onModifySpD(spd, target) {
			if (target.hasType('Ground')) return this.chainModify(1.5);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('sandrush') && !this.field.isWeather('sandstorm')) return this.chainModify(2);
		},
		onModifyAccuracy(accuracy, target) {
			if (typeof accuracy === 'number' && target.hasAbility('sandveil') && !this.suppressingAbility(target) &&
				!this.field.isWeather('sandstorm')) {
				return this.chainModify([3277, 4096]);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('sandforce') && !this.field.isWeather('sandstorm') &&
				['Rock', 'Ground', 'Steel'].includes(move.type)) {
				return this.chainModify([5325, 4096]);
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'sandattack')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'shoreup')) {
				move.onHit = function (pokemon) {
					if (!this.heal(this.modify(pokemon.maxhp, 0.667))) {
						this.add('-fail', pokemon, 'heal');
						return this.NOT_FAIL;
					}
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'dig')) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('sandspit') && source.hp) this.boost({ accuracy: -1 }, source, target, target.getAbility());
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'sandstorm') return target.baseMaxhp / 8;
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'sandtomb')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('wanderingspirit')) this.boost({ spe: -1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('eartheater') && pokemon.hp < pokemon.maxhp) {
				this.add('-message', `${pokemon.name} ate sand to recover!`);
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('dryskin')) {
				this.add('-message', `${pokemon.name} was hurt by the desert air!`);
				this.damage(pokemon.baseMaxhp / 8, pokemon);
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('partiallytrapped', pokemon, this.dex.getActiveMove('sandtomb'));
			if (pokemon.volatiles['partiallytrapped']) pokemon.volatiles['partiallytrapped'].duration = 5;
		},
	},
	icyfield: {
		name: "Icy Field",
		seed: 'elementalseed',
		seedBoosts: { spe: 2 },
		mimicry: 'Ice',
		introMessage: "The field is covered in ice.",
		naturePower: 'icebeam',
		secretPower: { chance: 30, status: 'frz' },
		damageMods: { 1.5: ['bittermalice', 'chillingwater'], 0.5: ['scald', 'steameruption', 'hydrosteam'] },
		moveMessages: {
			"The cold strengthened the attack!": ['bittermalice', 'chillingwater'],
			"The cold softened the attack...": ['scald', 'steameruption', 'hydrosteam'],
		},
		typeAddOns: { Ice: ['Rock'] },
		typeBoosts: { 1.5: ['Ice'], 0.5: ['Fire'] },
		typeMessages: { "The cold strengthened the attack!": ['Ice'], "The cold softened the attack...": ['Fire'] },
		fieldChange: {
			none: ['dive', 'earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage'],
			cave: [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'incinerate', 'infernooverdrive', 'burningjealousy', 'magmadrift', 'ragingfury',
			],
			watersurface: ['scald', 'steameruption', 'hydrosteam', 'matchagotcha'],
		},
		changeMessage: {
			"The ice was broken from underneath!": ['dive'],
			"The quake broke up the ice and revealed the water beneath!": [
				'earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage',
			],
			"The ice melted away!": [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'incinerate', 'infernooverdrive', 'burningjealousy', 'magmadrift', 'ragingfury',
			],
			"The hot water melted the ice!": ['scald', 'steameruption', 'hydrosteam'],
			"The hot tea melted the ice!": ['matchagotcha'],
		},
		changeCounter: { watersurface: 2 },
		counterIncreases: { 1: ['scald', 'hydrosteam', 'matchagotcha'], 2: ['steameruption'] },
		counterMessages: { "Parts of the ice melted!": ['scald', 'hydrosteam', 'matchagotcha'] },
		onFieldChange(change) {
			const backup = this.field.pseudoWeather['rejuvenationfields'].backup;
			const water = ['watersurface', 'murkwatersurface'].includes(backup);
			if (change === 'none') return water ? change : '';
			return water || backup === 'cave' ? 'none' : change;
		},
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'dive') &&
				['watersurface', 'murkwatersurface'].includes(this.field.pseudoWeather['rejuvenationfields'].backup)) {
				this.add('-message', `${pokemon.name} made a hole in the ice!`);
			}
		},
		onAfterMove(source, target, move) {
			if (source.hp && source.isGrounded() && (this.dex.countsAs('Moves', move.id, [
				'feint', 'rollout', 'defensecurl', 'steamroller', 'lunge', 'iceball', 'spinout', 'icespinner',
			]) || (this.dex.moves.get(move.id).priority >= 1 && move.category !== 'Status' && move.flags['contact'] &&
				!source.hasAbility('longreach') && !(move.flags['punch'] && source.hasItem('punchingglove')))) &&
				this.boost({ spe: 1 }, source, source, move, true)) {
				this.add('-message', `${source.name} gained momentum on the ice!`);
			}
			if (this.dex.countsAs('Moves', move.id, ['earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage']) &&
				!['watersurface', 'murkwatersurface'].includes(this.field.pseudoWeather['rejuvenationfields'].backup) &&
				this.sides.map(side => side.addSideCondition('spikes', source)).includes(true)) {
				this.add('-message', "The quake broke up the ice into spiky pieces!");
			}
		},
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'refrigerate') this.chainModify(1.25);
		},
		onModifyTypePriority: -2,
		onModifyType(move, pokemon) {
			if (move.flags['sound'] && pokemon.hasAbility('liquidvoice')) move.type = 'Ice';
		},
		onModifyDef(def, target) {
			if (target.hasType('Ice') && this.field.isWeather('hail')) this.chainModify(1.5);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('slushrush') && !this.field.isWeather(['hail', 'snowscape'])) return this.chainModify(2);
		},
		onModifyAccuracy(accuracy, target) {
			if (typeof accuracy === 'number' && target.hasAbility('snowcloak') && !this.suppressingAbility(target) &&
				!this.field.isWeather(['hail', 'snowscape'])) {
				return this.chainModify([3277, 4096]);
			}
		},
		onEffectiveness(typeMod, target, type) {
			if (type === 'Ice' && typeMod > 0 && target?.hasAbility('icescales') && !this.suppressingAbility(target)) return 0;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, 'bittermalice')) {
				move.secondaries = [...move.secondaries || [], { chance: 10, status: 'frz' }];
			}
			if (this.dex.countsAs('Moves', move.id, 'matchagotcha')) move.drain = [13, 20];
		},
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'drain' && this.activeMove && this.dex.countsAs('Moves', this.activeMove.id, 'matchagotcha')) {
				this.add('-message', "Warm tea tastes best in the cold!");
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'brn' && !target.hasAbility('heatproof')) return damage / 2;
		},
		onWeatherChange() {
			if (['hail', 'snowscape'].includes(this.field.weather) && this.field.weatherState.duration === 5) {
				this.field.weatherState.duration = 8;
			}
		},
		onResidualOrder: 28,
		onResidual(pokemon) {
			if (pokemon.hasAbility('icebody')) this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
		},
		onSeed(pokemon) {
			if (!pokemon.isGrounded()) return;
			this.damage(pokemon.baseMaxhp / [8, 8, 6, 4][pokemon.side.sideConditions['spikes']?.layers || 0], pokemon);
		},
	},
	rockyfield: {
		name: "Rocky Field",
		seed: 'telluricseed',
		seedBoosts: { def: 1, spd: 1 },
		mimicry: 'Rock',
		introMessage: "The field is littered with rocks.",
		naturePower: 'rocksmash',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			2: ['rocksmash'],
			1.5: ['rockclimb', 'strength', 'magnitude', 'earthquake', 'bulldoze', 'accelerock'],
		},
		moveMessages: {
			"The rocks strengthened the attack!": [
				'rockclimb', 'strength', 'magnitude', 'earthquake', 'bulldoze', 'accelerock',
			],
			"SMASH'D!": ['rocksmash'],
		},
		typeMods: { Rock: ['rockclimb', 'earthquake', 'magnitude', 'strength', 'bulldoze'] },
		typeBoosts: { 1.5: ['Rock'] },
		typeMessages: { "The field strengthened the attack!": ['Rock'] },
		onTryHit(target, source, move) {
			if (move.flags['bullet'] && target !== source && (target.volatiles['substitute'] || target.boosts.def > 0)) {
				this.add('-message', `${target.name} hid behind a rock to dodge the attack!`);
				return null;
			}
		},
		onTryAddVolatile(status, target) {
			if (status.id === 'flinch' && target.boosts.def >= 1) return null;
		},
		onBeforeMovePriority: 9,
		onBeforeMove(pokemon) {
			if (pokemon.volatiles['flinch'] && !pokemon.hasAbility(['steadfast', 'sturdy', 'magicguard'])) {
				this.add('-message', `${pokemon.name} was knocked into a rock!`);
				this.damage(pokemon.baseMaxhp / 4, pokemon);
			}
		},
		onModifyAccuracy(accuracy, target, source) {
			if (typeof accuracy === 'number' && source.hasAbility('longreach')) return this.chainModify(0.9);
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('rockypayload') && move.type === 'Rock') return this.chainModify(4, 3);
		},
		onModifySpA(spa, source, target, move) {
			if (source.hasAbility('rockypayload') && move.type === 'Rock') return this.chainModify(4, 3);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'rockpolish')) move.boosts = { spe: 3 };
			if (move.category !== 'Physical' || !move.flags['contact']) return;
			const onMoveFail = move.onMoveFail;
			move.onMoveFail = function (target, source, failed) {
				if (onMoveFail) onMoveFail.call(this, target, source, failed);
				if (source.hasAbility('rockhead') || !this.checkMoveMakesContact(failed, source, target)) return;
				this.add('-message', `${source.name} hit a rock instead!`);
				if (!source.hasAbility('magicguard')) {
					this.damage(source.baseMaxhp / (source.hasAbility('gorillatactics') ? 4 : 8), source, source);
				}
			};
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'stealthrock') return damage * 2;
		},
		onSeed(pokemon) {
			const typeMod = this.clampIntRange(pokemon.runEffectiveness(this.dex.getActiveMove('stealthrock')), -6, 6);
			this.damage(pokemon.maxhp * (2 ** typeMod) / 4, pokemon);
		},
	},
	forestfield: {
		name: "Forest Field",
		seed: 'telluricseed',
		mimicry: 'Bug',
		introMessage: "The field is abound with trees.",
		naturePower: 'woodhammer',
		secretPower: { chance: 30, status: 'slp' },
		damageMods: {
			2: ['cut'],
			0.5: ['surf', 'muddywater'],
			1.5: [
				'gravapple', 'attackorder', 'electroweb', 'slash', 'airslash', 'galestrike', 'furycutter', 'aircutter',
				'psychocut', 'breakingswipe', 'branchpoke',
			],
		},
		moveMessages: {
			"The forest softened the attack...": ['surf', 'muddywater'],
			"They're coming out of the woodwork!": ['attackorder'],
			"Gossamer and arbor strengthened the attack!": ['electroweb'],
			"The apple did not fall far from the tree!": ['gravapple'],
			"Straight from the tree!": ['branchpoke'],
			"A tree slammed down!": [
				'cut', 'slash', 'airslash', 'galestrike', 'furycutter', 'aircutter', 'psychocut', 'breakingswipe',
			],
		},
		typeMods: {
			Grass: ['cut', 'slash', 'airslash', 'galestrike', 'furycutter', 'aircutter', 'psychocut', 'breakingswipe'],
		},
		typeBoosts: { 1.5: ['Bug', 'Grass'] },
		typeMessages: {
			"The attack spread throughout the forest!": ['Bug'],
			"The forestry strengthened the attack!": ['Grass'],
		},
		typeConditions: { special: ['Bug'] },
		fieldChange: { swampfield: ['surf', 'muddywater'] },
		changeMessage: { "The forest became marshy!": ['surf', 'muddywater'] },
		changeCounter: { swampfield: 3 },
		counterIncreases: { 1: ['surf'], 2: ['muddywater'] },
		counterMessages: { "The ground became waterlogged...": ['surf', 'muddywater'] },
		statusShields: ['silktrap'],
		onModifyDef(def, target) {
			if (target.hasAbility('grasspelt') && !this.field.isTerrain('grassyterrain')) return this.chainModify(1.5);
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hp > source.maxhp / 3 && ((source.hasAbility('overgrow') && move.type === 'Grass') ||
				(source.hasAbility('swarm') && move.type === 'Bug'))) {
				return this.chainModify(1.5);
			}
		},
		onModifySpA(spa, source, target, move) {
			if (source.hp > source.maxhp / 3 && ((source.hasAbility('overgrow') && move.type === 'Grass') ||
				(source.hasAbility('swarm') && move.type === 'Bug'))) {
				return this.chainModify(1.5);
			}
		},
		onSetStatus(status, target, source, effect) {
			if (!target.hasAbility('leafguard') || this.activeMove?.ignoreAbility ||
				['sunnyday', 'desolateland'].includes(target.effectiveWeather())) {
				return;
			}
			if ((effect as Move)?.status) this.add('-immune', target, '[from] ability: Leaf Guard');
			return false;
		},
		onTryAddVolatile(status, target) {
			if (status.id === 'yawn' && target.hasAbility('leafguard') && !this.activeMove?.ignoreAbility) {
				this.add('-immune', target, '[from] ability: Leaf Guard');
				return null;
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'stickyweb' && boost.spe) boost.spe = -2;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'growth')) move.boosts = { atk: 2, spa: 2 };
			if (this.dex.countsAs('Moves', move.id, 'defendorder')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'healorder')) move.heal = [33, 50];
			if (this.dex.countsAs('Moves', move.id, 'naturesmadness')) {
				move.damageCallback = function (pokemon, target) {
					return this.clampIntRange(Math.floor(target.getUndynamaxedHP() * 0.75), 1);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'junglehealing')) {
				move.onHit = function (pokemon) {
					const success = !!this.heal(this.modify(pokemon.maxhp, 0.33));
					return pokemon.cureStatus() || success;
				};
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'forestscurse') && this.lastSuccessfulMoveThisTurn === move.id &&
				target?.hp && !target.volatiles['curse']) {
				target.addVolatile('curse', source, move);
				this.add('-message', `${source.name} put a curse on ${target.name}!`);
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('effectspore') && this.checkMoveMakesContact(move, source, target) && !source.status &&
				source.runStatusImmunity('powder') && this.randomChance(3, 7)) {
				const roll = this.random(30);
				source.setStatus(roll < 11 ? 'slp' : roll < 21 ? 'par' : 'psn', target, target.getAbility());
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'recoil' && this.activeMove && this.dex.countsAs('Moves', this.activeMove.id, 'chloroblast')) {
				return Math.round(target.maxhp / 4);
			}
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'infestation')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'ingrain') return damage * 2;
			if (effect?.id === 'strengthsap') return Math.round(damage * 1.3);
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('sapsipper') && pokemon.hp < pokemon.maxhp) {
				this.add('-message', `${pokemon.name} drank tree sap to recover!`);
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onTerrainChange() {
			if (!this.field.isTerrain('grassyterrain') || this.effectState.terrain === this.field.terrainState) return;
			this.effectState.terrain = this.field.terrainState;
			if (this.field.terrainState.duration === 5) this.field.terrainState.duration = 8;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('spikyshield');
		},
	},
	factoryfield: {
		name: "Factory Field",
		seed: 'syntheticseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Steel',
		introMessage: "Machines whir in the background.",
		naturePower: 'geargrind',
		secretPower: { chance: 30, boosts: { atk: -1 } },
		damageMods: {
			2: ['flashcannon', 'gyroball', 'magnetbomb', 'geargrind', 'doubleironbash'],
			1.5: ['steamroller', 'technoblast', 'ultramegadeath', 'spinout'],
		},
		moveMessages: {
			"ATTACK SEQUENCE UPDATE.": ['steamroller', 'technoblast', 'ultramegadeath', 'spinout'],
			"ATTACK SEQUENCE INITIATE.": ['flashcannon', 'gyroball', 'magnetbomb', 'geargrind', 'doubleironbash'],
		},
		typeBoosts: { 1.2: ['Electric'] },
		typeMessages: { "The attack took energy from the field!": ['Electric'] },
		fieldChange: {
			shortcircuitfield: [
				'aurawheel', 'iondeluge', 'gigavolthavoc', 'earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage',
				'selfdestruct', 'explosion', 'lightthatburnsthesky', 'discharge', 'overdrive',
			],
		},
		changeMessage: {
			"The field was broken!": [
				'earthquake', 'bulldoze', 'magnitude', 'fissure', 'tectonicrage', 'selfdestruct', 'explosion',
			],
			"All the light was consumed!": ['lightthatburnsthesky'],
			"The field shorted out!": ['aurawheel', 'iondeluge', 'gigavolthavoc', 'discharge', 'overdrive'],
		},
		gulpMissile: 'cramorantgorging',
		onEntry(pokemon) {
			if (pokemon.hasAbility('lightmetal')) {
				this.add('-message', `${pokemon.name}'s light body makes it nimble!`);
				this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('heavymetal')) {
				this.add('-message', `${pokemon.name}'s heavy body is sturdy and unmoving!`);
				this.boost({ def: 1, spe: -1 }, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (!['motordrive', 'download'].includes(effect?.id)) return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onBasePowerPriority: 30,
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'galvanize') this.chainModify(5, 4);
			const modified = this.modify(basePower, this.event.modifier);
			if (source.hasAbility('technician') && modified > 60 && modified <= 80) this.chainModify(1.5);
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('steelworker') && move.type === 'Steel') return this.chainModify(4, 3);
		},
		onModifySpA(spa, source, target, move) {
			if (source.hasAbility('steelworker') && move.type === 'Steel') return this.chainModify(4, 3);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'autotomize')) move.boosts = { spe: 3 };
			if (this.dex.countsAs('Moves', move.id, 'irondefense')) move.boosts = { def: 3 };
			if (this.dex.countsAs('Moves', move.id, 'metalsound')) move.boosts = { spd: -3 };
			if (this.dex.countsAs('Moves', move.id, 'shiftgear')) move.boosts = { atk: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'gearup')) {
				move.onHitSide = function (side, source) {
					const targets = side.allies().filter(target => target.hasAbility(['plus', 'minus']) &&
						(!target.volatiles['maxguard'] || this.runEvent('TryHit', target, source, move)));
					if (!targets.length) return false;
					let didSomething = false;
					for (const target of targets) {
						didSomething = this.boost({ atk: 2, spa: 2 }, target, source, move, false, true) || didSomething;
					}
					return didSomething;
				};
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'steelbeam' && target === source) return Math.round(target.maxhp / 4);
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'magnetrise') && this.lastSuccessfulMoveThisTurn === move.id &&
				source.volatiles['magnetrise']) {
				source.volatiles['magnetrise'].duration = 8;
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('laserfocus');
		},
	},
	shortcircuitfield: {
		name: "Short-Circuit Field",
		seed: 'syntheticseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Electric',
		introMessage: "Bzzt!",
		naturePower: 'discharge',
		secretPower: { chance: 30, status: 'par' },
		damageMods: {
			1.667: ['steelbeam'],
			1.5: [
				'dazzlinggleam', 'surf', 'muddywater', 'magnetbomb', 'gyroball', 'flashcannon', 'geargrind',
				'hydrovortex', 'ultramegadeath', 'luminacrash',
			],
			1.3: [
				'darkpulse', 'nightdaze', 'nightslash', 'shadowball', 'shadowpunch', 'shadowclaw', 'shadowsneak',
				'shadowforce', 'shadowbone', 'phantomforce',
			],
			0.5: ['lightthatburnsthesky'],
		},
		accuracyMods: { 80: ['zapcannon'] },
		moveMessages: {
			"CHARGING UP!": ['ultramegadeath'],
			"Blinding!": ['dazzlinggleam', 'flashcannon', 'luminacrash'],
			"The attack picked up electricity!": [
				'surf', 'muddywater', 'magnetbomb', 'gyroball', 'geargrind', 'hydrovortex',
			],
			"The darkness strengthened the attack!": [
				'darkpulse', 'nightdaze', 'nightslash', 'shadowball', 'shadowpunch', 'shadowclaw', 'shadowsneak',
				'shadowforce', 'shadowbone', 'phantomforce',
			],
			"{2} couldn't consume much light...": ['lightthatburnsthesky'],
		},
		typeMods: {
			Electric: ['surf', 'muddywater', 'magnetbomb', 'gyroball', 'flashcannon', 'geargrind', 'steelbeam'],
		},
		fieldChange: {
			factoryfield: [
				'aurawheel', 'paraboliccharge', 'wildcharge', 'chargebeam', 'iondeluge', 'gigavolthavoc', 'discharge',
				'overdrive', 'tidyup',
			],
		},
		changeMessage: {
			"SYSTEM ONLINE.": [
				'aurawheel', 'paraboliccharge', 'wildcharge', 'chargebeam', 'iondeluge', 'gigavolthavoc', 'discharge',
				'overdrive', 'tidyup',
			],
		},
		changeCounter: { factoryfield: 2 },
		counterIncreases: {
			1: ['tidyup'],
			2: ['aurawheel', 'paraboliccharge', 'wildcharge', 'chargebeam', 'iondeluge', 'gigavolthavoc', 'discharge', 'overdrive'],
		},
		counterMessages: { "Some junk was cleaned up!": ['tidyup'] },
		gulpMissile: 'cramorantgorging',
		onFieldStart() {
			this.formatData.roll ||= 0;
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('surgesurfer') && !this.field.isTerrain('electricterrain')) return this.chainModify(2);
		},
		onModifySpA(spa, pokemon) {
			if (pokemon.hasAbility(['plus', 'minus']) && !pokemon.allies().some(ally => ally.hasAbility(['plus', 'minus']))) {
				return this.chainModify(1.5);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'galvanize') this.chainModify(5, 3);
			if (move.type !== 'Electric') return;
			if (source.isGrounded() && !source.isSemiInvulnerable() && this.field.isTerrain('electricterrain')) {
				this.chainModify([4096, 5325]);
			}
			const roll = this.field.isTerrain('electricterrain') ? 4 : this.formatData.roll % CIRCUIT_ROLLS.length;
			this.formatData.roll = (this.formatData.roll + 1) % CIRCUIT_ROLLS.length;
			this.add('-message', ["Bzzt.", "Bzzapp!", "Bzt...", "Bzap!", "BZZZAPP!"][roll]);
			return this.chainModify(CIRCUIT_ROLLS[roll]);
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Steel' && this.activePokemon?.hasAbility('steelworker') && !this.dex.countsAs('Moves', move.id, [
				'magnetbomb', 'gyroball', 'flashcannon', 'geargrind', 'steelbeam',
			])) return typeMod + this.dex.getEffectiveness('Electric', type);
		},
		onChangeBoost(boost, target, source, effect) {
			if (!['lightningrod', 'motordrive'].includes(effect?.id)) return;
			const roll = this.field.isTerrain('electricterrain') ? 4 : this.formatData.roll % CIRCUIT_ROLLS.length;
			this.formatData.roll = (this.formatData.roll + 1) % CIRCUIT_ROLLS.length;
			const stat = effect.id === 'lightningrod' ? 'spa' : 'spe';
			boost[stat] = [1, 2, 0, 1, 3][roll];
			if (!boost[stat]) delete boost[stat];
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id !== 'voltabsorb') return;
			const roll = this.field.isTerrain('electricterrain') ? 4 : this.formatData.roll % CIRCUIT_ROLLS.length;
			this.formatData.roll = (this.formatData.roll + 1) % CIRCUIT_ROLLS.length;
			return target.baseMaxhp * CIRCUIT_ROLLS[roll] / 4;
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'steelbeam' && target === source) return target.maxhp;
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('static') && this.checkMoveMakesContact(move, source, target) && this.randomChance(3, 7)) {
				source.trySetStatus('par', target, target.getAbility());
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'flash')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'metalsound')) move.boosts = { spd: -3 };
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['shadowforce', 'phantomforce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'magnetrise') && this.lastSuccessfulMoveThisTurn === move.id &&
				source.volatiles['magnetrise']) {
				source.volatiles['magnetrise'].duration = 8;
			}
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility('voltabsorb') && pokemon.hp < pokemon.maxhp) {
					this.add('-message', `${pokemon.name} absorbed stray electricity!`);
					this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, this.effect);
				}
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('magnetrise');
		},
	},
	wasteland: {
		name: "Wasteland",
		seed: 'telluricseed',
		seedBoosts: { atk: 1, spa: 1 },
		mimicry: 'Poison',
		introMessage: "The waste is watching...",
		naturePower: 'gunkshot',
		secretPower: {
			chance: 30,
			onHit(target, source) {
				const effect = this.sample(['par', 'psn', 'brn', 'frz']);
				if (effect === 'confusion') target.addVolatile(effect, source);
				else target.trySetStatus(effect, source);
			},
		},
		damageMods: {
			2: ['spitup'],
			1.5: ['vinewhip', 'powerwhip', 'mudslap', 'mudbomb', 'mudshot'],
			0.25: ['earthquake', 'magnitude', 'bulldoze'],
			1.2: ['octazooka', 'sludge', 'gunkshot', 'sludgewave', 'sludgebomb'],
		},
		moveMessages: {
			"The waste did it for the vine!": ['vinewhip', 'powerwhip'],
			"The waste was added to the attack!": ['mudslap', 'mudbomb', 'mudshot'],
			"Wibble-wibble wobble-wobb...": ['earthquake', 'magnitude', 'bulldoze'],
			"BLEAAARGGGGH!": ['spitup'],
			"The waste joined the attack!": ['octazooka', 'sludge', 'gunkshot', 'sludgewave', 'sludgebomb'],
		},
		typeMods: { Poison: ['mudbomb', 'mudslap', 'mudshot'] },
		fieldChange: { none: ['tidyup'] },
		changeMessage: { "All tidied up!": ['tidyup'] },
		changeCounter: { none: 3 },
		counterIncreases: { 1: ['tidyup'] },
		counterMessages: { "Some junk was tidied up!": ['tidyup'] },
		onModifyCritRatio(critRatio, source, target) {
			if (source.hasAbility('merciless') && source.isGrounded()) return 5;
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('toxicboost') && !['psn', 'tox'].includes(source.status) && source.isGrounded() &&
				move.category === 'Physical') {
				this.chainModify(1.5);
			}
			if (this.dex.countsAs('Moves', move.id, ['venoshock', 'barbbarrage']) && !['psn', 'tox'].includes(target.status)) {
				this.chainModify(2);
			}
		},
		onModifyMovePriority: -2,
		onModifyMove(move, pokemon) {
			if (pokemon.hasAbility('stench') &&
				!this.dex.moves.get(move.id).secondaries?.some(secondary => secondary.volatileStatus === 'flinch')) {
				for (const secondary of move.secondaries || []) {
					if (secondary.volatileStatus === 'flinch') secondary.chance = 20;
				}
			}
			if (this.dex.countsAs('Moves', move.id, 'venomdrench')) {
				move.onHit = function (target, source) {
					return !!this.boost({ atk: -1, spa: -1, spe: -1 }, target, source, move);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'direclaw') && move.secondaries) move.secondaries[0].chance = 100;
			if (this.dex.countsAs('Moves', move.id, ['gunkshot', 'sludgebomb', 'sludgewave', 'sludge', 'octazooka']) &&
				move.secondaries) {
				move.secondaries = [{
					chance: move.secondaries[0].chance,
					onHit(target, source) {
						if (target.hasAbility(['poisonheal', 'toxicboost', 'immunity']) ||
							(target.hasType(['Poison', 'Steel']) && !source.hasAbility('corrosion'))) {
							target.trySetStatus('psn', source);
						} else {
							target.trySetStatus(this.sample(['brn', 'frz', 'par', 'psn']), source);
						}
					},
				}];
			}
			if (this.dex.countsAs('Moves', move.id, 'swallow')) {
				move.onHit = function (user) {
					const layers = user.volatiles['stockpile']?.layers || 1;
					const success = !!this.heal(this.modify(user.maxhp, [0.5, 1, 1][layers - 1]));
					if (layers === 3) user.cureStatus();
					if (!success) this.add('-fail', user, 'heal');
					user.removeVolatile('stockpile');
					return success || this.NOT_FAIL;
				};
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (source.hasAbility('corrosion') && target.hp && this.randomChance(1, 10)) {
				target.trySetStatus(this.sample(['brn', 'psn', 'par', 'frz']), source, source.getAbility());
			}
			if (!this.checkMoveMakesContact(move, source, target) || !source.hp) return;
			if (target.hasAbility('gooey')) source.trySetStatus('psn', target, target.getAbility());
			if (target.hasAbility('poisonpoint') && this.randomChance(3, 7)) {
				source.trySetStatus('psn', target, target.getAbility());
			}
			if (target.hasAbility('effectspore') && !source.status && source.runStatusImmunity('powder') &&
				this.randomChance(3, 7)) {
				const roll = this.random(30);
				source.setStatus(roll < 11 ? 'slp' : roll < 21 ? 'par' : 'psn', target, target.getAbility());
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (['drain', 'leechseed', 'strengthsap'].includes(effect?.id) && source?.hasAbility('liquidooze')) return damage * 2;
		},
		onDamage(damage, target, source, effect) {
			if (['spikes', 'stealthrock'].includes(effect?.id)) return false;
			if (effect?.id === 'leechseed') return damage * 2;
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			const active = this.getAllActive().filter(pokemon => !pokemon.isSemiInvulnerable());
			if (this.sides.some(side => side.sideConditions['stealthrock'])) {
				this.add('-message', "The waste swallowed up the pointed stones!");
				this.add('-message', "...Rocks spewed out from the ground below!");
				for (const pokemon of active) {
					if (!pokemon.side.sideConditions['stealthrock'] || pokemon.hasAbility('magicguard') ||
						!this.dex.getImmunity('Rock', pokemon)) {
						continue;
					}
					this.damage(Math.floor(pokemon.baseMaxhp / 4 * 2 ** this.dex.getEffectiveness('Rock', pokemon)), pokemon);
				}
				for (const side of this.sides) side.removeSideCondition('stealthrock');
			}
			if (this.sides.some(side => side.sideConditions['spikes'])) {
				this.add('-message', "The waste swallowed up the spikes!");
				this.add('-message', "...Stalagmites burst up from the ground!");
				for (const pokemon of active) {
					const layers = pokemon.side.sideConditions['spikes']?.layers;
					if (!layers || !pokemon.hp || !pokemon.isGrounded() || pokemon.hasAbility('magicguard')) continue;
					this.damage(Math.floor(layers * pokemon.baseMaxhp / 3), pokemon);
				}
				for (const side of this.sides) side.removeSideCondition('spikes');
			}
			if (this.sides.some(side => side.sideConditions['toxicspikes'])) {
				this.add('-message', "The waste swallowed up the poison spikes!");
				this.add('-message', "...Poison needles shot up from the ground!");
				for (const pokemon of active) {
					const layers = pokemon.side.sideConditions['toxicspikes']?.layers;
					if (!layers || !pokemon.hp || !pokemon.isGrounded() || pokemon.hasAbility('magicguard') ||
						pokemon.hasType(['Poison', 'Steel'])) {
						continue;
					}
					this.damage(Math.floor(layers * pokemon.baseMaxhp / 8), pokemon);
					if (pokemon.hp) pokemon.trySetStatus(layers > 1 ? 'tox' : 'psn', pokemon);
				}
				for (const side of this.sides) side.removeSideCondition('toxicspikes');
			}
			if (this.sides.some(side => side.sideConditions['stickyweb'])) {
				this.add('-message', "The waste swallowed up the sticky web!");
				this.add('-message', "...Sticky string shot out of the ground!");
				for (const pokemon of active) {
					if (pokemon.side.sideConditions['stickyweb'] && pokemon.hp) this.boost({ spe: -4 }, pokemon);
				}
				for (const side of this.sides) side.removeSideCondition('stickyweb');
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('poisonheal') && !['psn', 'tox'].includes(pokemon.status) && pokemon.isGrounded()) {
				this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onSetStatus(status, target, source, effect) {
			if (effect?.id === 'toxicspikes') return false;
		},
		onTryBoost(boost, target, source, effect) {
			if (effect?.id === 'stickyweb') delete boost.spe;
		},
		onSeed(pokemon) {
			for (const side of this.sides) side.addSideCondition('stealthrock', pokemon);
		},
	},
	beach: {
		name: "Beach",
		seed: 'telluricseed',
		mimicry: 'Ground',
		introMessage: "Focus and relax to the sound of crashing waves...",
		naturePower: 'meditate',
		secretPower: { chance: 30, boosts: { accuracy: -1 } },
		damageMods: {
			2: ['mudslap', 'mudshot', 'mudbomb', 'mudbarrage', 'sandtomb'],
			1.5: [
				'hiddenpower', 'brine', 'smellingsalts', 'crabhammer', 'razorshell', 'shellsidearm', 'shelltrap',
				'scorchingsands', 'sandsearstorm', 'strength', 'landswrath', 'thousandwaves', 'surf', 'muddywater',
				'wavecrash', 'clangoroussoulblaze',
			],
			1.3: ['storedpower', 'zenheadbutt', 'focusblast', 'aurasphere', 'focuspunch'],
			1.2: ['psychic'],
		},
		accuracyMods: { 90: ['focusblast'] },
		moveMessages: {
			"...And with pure focus!": ['hiddenpower', 'strength', 'clangoroussoulblaze'],
			"The sand strengthened the attack!": [
				'landswrath', 'thousandwaves', 'sandtomb', 'scorchingsands', 'sandsearstorm',
			],
			"Surf's up!": ['surf', 'muddywater', 'wavecrash'],
			"A shining shell on the beach!": ['razorshell', 'shellsidearm', 'shelltrap'],
			"The salty sea strengthened the attack!": ['brine', 'smellingsalts'],
			"Time for crab!": ['crabhammer'],
			"Sand mixed into the attack!": ['mudslap', 'mudshot', 'mudbomb', 'mudbarrage'],
			"...And with full focus...!": ['storedpower', 'zenheadbutt', 'focusblast', 'focuspunch', 'aurasphere'],
			"...And with focus...!": ['psychic'],
		},
		typeMods: { Psychic: ['strength'] },
		onWeatherChange() {
			if (this.field.isWeather('sandstorm') && this.field.weatherState.duration === 5) this.field.weatherState.duration = 8;
		},
		onTryAddVolatile(status, target) {
			if (status.id === 'confusion' && (target.hasType('Fighting') || target.hasAbility('innerfocus'))) return null;
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('sandrush') && !this.field.isWeather('sandstorm')) return this.chainModify(2);
		},
		onModifyAccuracy(accuracy, target) {
			if (typeof accuracy === 'number' && target.hasAbility('sandveil') && !this.suppressingAbility(target) &&
				!this.field.isWeather('sandstorm')) {
				return this.chainModify([3277, 4096]);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('sandforce') && !this.field.isWeather('sandstorm') &&
				['Rock', 'Ground', 'Steel'].includes(move.type)) {
				return this.chainModify([5325, 4096]);
			}
		},
		onModifyCritRatio(critRatio, source) {
			if (source.volatiles['focusenergy']) return critRatio + 1;
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, 'strength')) move.type = 'Fighting';
		},
		onModifyMove(move, pokemon, target) {
			if (pokemon.hasAbility(['owntempo', 'innerfocus', 'purepower', 'sandveil', 'stalwart', 'steadfast']) &&
				!target?.hasAbility(['unnerve', 'asoneglastrier', 'asonespectrier'])) {
				move.ignoreEvasion = true;
				move.ignoreAccuracy = true;
			}
			if (this.dex.countsAs('Moves', move.id, 'calmmind')) move.boosts = { spa: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, ['kinesis', 'sandattack'])) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'meditate')) move.boosts = { atk: 3 };
			if (this.dex.countsAs('Moves', move.id, 'shoreup')) {
				move.onHit = function (source) {
					if (!this.heal(source.maxhp)) {
						this.add('-fail', source, 'heal');
						return this.NOT_FAIL;
					}
				};
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('sandspit') && source.hp) this.boost({ accuracy: -1 }, source, target, target.getAbility());
			if (target.hasAbility('watercompaction') && move.type === 'Water' && target.hp) {
				this.boost({ spd: 2 }, target, target, target.getAbility());
			}
		},
		onAfterMoveSecondarySelf(source, target, move) {
			if (source.hasItem('shellbell') && move.totalDamage && !source.forceSwitchFlag) {
				this.heal(move.totalDamage / 8, source, source, source.getItem());
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'psychup') && this.lastSuccessfulMoveThisTurn === move.id) source.cureStatus();
			if (!move.flags['wind'] && !this.dex.countsAs('Moves', move.id, ['airslash', 'firespin', 'leaftornado'])) return;
			this.add('-message', "The sand was stirred up from the ground!");
			for (const pokemon of this.getAllActive()) {
				if (!pokemon.isSemiInvulnerable() && !pokemon.volatiles['commanding']) this.boost({ accuracy: -1 }, pokemon);
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			const trap = pokemon.volatiles['partiallytrapped'];
			if (trap && this.dex.countsAs('Moves', trap.sourceEffect.id, 'sandtomb')) this.boost({ accuracy: -1 }, pokemon);
		},
		onSuppressAbility(suppressed, pokemon) {
			if (pokemon.ability === 'zenmode' && pokemon.baseSpecies.name === 'Darmanitan') return true;
		},
		onUpdate(pokemon) {
			if (pokemon.baseSpecies.name !== 'Darmanitan' || pokemon.transformed) return;
			const zen = pokemon.ability === 'zenmode' && !pokemon.volatiles['gastroacid'];
			if (zen !== (pokemon.species.forme === 'Zen')) pokemon.formeChange(zen ? 'Darmanitan-Zen' : 'Darmanitan');
		},
		onSeed(pokemon) {
			pokemon.addVolatile('focusenergy');
		},
	},
	watersurface: {
		name: "Water Surface",
		seed: 'elementalseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Water',
		introMessage: "The water's surface is calm.",
		naturePower: 'whirlpool',
		secretPower: { chance: 30, boosts: { spe: -1 } },
		damageMods: {
			0: ['spikes', 'toxicspikes'],
			1.2: [
				'surf', 'muddywater', 'whirlpool', 'dive', 'sludgewave', 'octazooka', 'originpulse', 'hydrovortex',
				'tripledive',
			],
		},
		moveMessages: {
			"The attack rode the current!": [
				'surf', 'muddywater', 'whirlpool', 'dive', 'originpulse', 'hydrovortex', 'tripledive',
			],
			"Poison spread through the water!": ['sludgewave'],
			"...The spikes sank into the water and vanished!": ['spikes', 'toxicspikes'],
		},
		typeBoosts: { 0: ['Ground'], 1.5: ['Water', 'Electric'], 0.5: ['Fire'] },
		typeMessages: {
			"The water conducted the attack!": ['Electric'],
			"The water strengthened the attack!": ['Water'],
			"The water deluged the attack...": ['Fire'],
			"...But there was no solid ground to attack from!": ['Ground'],
		},
		typeConditions: { targetGrounded: ['Fire', 'Electric'] },
		fieldChange: {
			underwater: ['gravity', 'dive', 'anchorshot', 'gravapple', 'tripledive'],
			icyfield: ['blizzard', 'glaciate', 'subzeroslammer'],
			murkwatersurface: ['sludgewave', 'aciddownpour'],
		},
		changeMessage: {
			"The battle sank into the depths!": ['gravity', 'gravapple'],
			"The battle was pulled underwater!": ['dive', 'anchorshot', 'tripledive'],
			"The water froze over!": ['blizzard', 'glaciate', 'subzeroslammer'],
			"The water was polluted!": ['sludgewave', 'aciddownpour'],
		},
		changeCounter: { murkwatersurface: 2 },
		counterIncreases: { 1: ['sludgewave'], 2: ['aciddownpour'] },
		counterMessages: { "Poison spread through the water!": ['sludgewave'] },
		keepBackup: ['blizzard', 'glaciate', 'subzeroslammer'],
		gulpMissile: 'cramorantgulping',
		onFieldStart() {
			for (const side of this.sides) {
				side.removeSideCondition('spikes');
				side.removeSideCondition('toxicspikes');
			}
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('schooling') && pokemon.species.id === 'wishiwashi' && !pokemon.transformed &&
				pokemon.isGrounded()) {
				pokemon.formeChange('Wishiwashi-School', pokemon.getAbility());
			}
		},
		onModifySpe(spe, pokemon) {
			if (!pokemon.isGrounded()) return;
			if (pokemon.hasAbility('swiftswim')) {
				if (!['raindance', 'primordialsea'].includes(pokemon.effectiveWeather())) return this.chainModify(2);
			} else if (pokemon.hasAbility('surgesurfer')) {
				if (!this.field.isTerrain('electricterrain')) return this.chainModify(2);
			} else if (!pokemon.hasType('Water')) {
				return this.chainModify(0.75);
			}
		},
		onModifyAtk(atk, attacker, defender, move) {
			if (attacker.hasAbility('torrent') && move.type === 'Water' && attacker.hp > attacker.maxhp / 3 &&
				attacker.isGrounded()) {
				return this.chainModify(1.5);
			}
		},
		onModifySpA(atk, attacker, defender, move) {
			if (attacker.hasAbility('torrent') && move.type === 'Water' && attacker.hp > attacker.maxhp / 3 &&
				attacker.isGrounded()) {
				return this.chainModify(1.5);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('propellertail') && move.priority >= 1) return this.chainModify(1.5);
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, 'shoreup')) move.type = 'Water';
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'wavecrash')) move.recoil = [1, 4];
			if (this.dex.countsAs('Moves', move.id, 'ceaselessedge')) {
				move.onAfterHit = undefined;
				move.onAfterSubDamage = undefined;
			}
			if (this.dex.countsAs('Moves', move.id, 'takeheart')) {
				move.onHit = function (pokemon) {
					const success = !!this.boost({ spa: 2, spd: 2 });
					return pokemon.cureStatus() || success;
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'splash')) {
				move.onTryHit = undefined;
				move.onHit = function (target, source) {
					let success = false;
					for (const pokemon of [...source.foes(), ...source.allies()]) {
						success = !!this.boost({ accuracy: -1 }, pokemon, source, move) || success;
					}
					if (!success) this.add('-nothing');
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'dive') || move.type === 'Ground') {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'aquaring') return damage * 2;
			if (target.hp >= target.maxhp) return;
			if (this.dex.countsAs('Moves', effect?.id, 'shoreup') && target.hasAbility('watercompaction')) {
				this.boost({ def: 2 }, target, target, target.getAbility());
			}
			if (this.dex.countsAs('Moves', effect?.id, 'lifedew') && target === source) {
				target.addVolatile('aquaring', source, effect);
			}
		},
		onDamage(damage, target, source, effect) {
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'whirlpool')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			for (const side of this.sides) {
				side.removeSideCondition('spikes');
				side.removeSideCondition('toxicspikes');
			}
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility(['waterabsorb', 'dryskin']) && pokemon.isGrounded() && pokemon.hp < pokemon.maxhp) {
					this.add('-message', `${pokemon.name} absorbed some of the water!`);
					this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				}
				if (pokemon.volatiles['tarshot']) {
					delete pokemon.volatiles['tarshot'];
					this.add('-message', `The tar washed off ${pokemon.name} in the water!`);
				}
				if (pokemon.hasAbility('watercompaction') && pokemon.isGrounded()) {
					this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
				}
				if (pokemon.hasAbility('steamengine') && pokemon.activeTurns) {
					this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
				}
				if (pokemon.status && (pokemon.hasAbility('waterveil') || (pokemon.hasAbility('hydration') &&
					pokemon.isGrounded() && !['raindance', 'primordialsea'].includes(pokemon.effectiveWeather())))) {
					this.add('-activate', pokemon, `ability: ${pokemon.getAbility().name}`);
					pokemon.cureStatus();
				}
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('schooling') && pokemon.species.id === 'wishiwashi' && !pokemon.transformed &&
				pokemon.isGrounded()) {
				pokemon.formeChange('Wishiwashi-School', pokemon.getAbility());
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('aquaring');
		},
	},
	underwater: {
		name: "Underwater",
		seed: 'elementalseed',
		seedBoosts: { spe: 1 },
		mimicry: 'Water',
		introMessage: "Blub blub...",
		naturePower: 'waterpulse',
		secretPower: { chance: 30, boosts: { atk: -1 } },
		damageMods: {
			0: ['tarshot', 'spicyextract'],
			2: ['anchorshot', 'dragondarts'],
			1.5: ['waterpulse', 'jetpunch'],
		},
		moveMessages: {
			"Jet-streamed!": ['waterpulse', 'jetpunch'],
			"From the depths!": ['anchorshot', 'dragondarts'],
			"The tar washed off instantly!": ['tarshot'],
			"The extract washed away!": ['spicyextract'],
		},
		typeMods: { Water: ['dragondarts', 'gravapple'] },
		typeAddOns: { Water: ['Ground'] },
		typeBoosts: { 0: ['Fire'], 2: ['Electric'], 1.5: ['Water'] },
		typeMessages: {
			"The water strengthened the attack!": ['Water'],
			"The water super-conducted the attack!": ['Electric'],
			"...But the attack was doused instantly!": ['Fire'],
		},
		fieldChange: {
			watersurface: ['dive', 'skydrop', 'fly', 'bounce', 'shoreup', 'tripledive'],
			murkwatersurface: ['sludgewave', 'aciddownpour'],
		},
		changeMessage: {
			"The battle resurfaced!": ['dive', 'skydrop', 'fly', 'bounce', 'shoreup', 'tripledive'],
			"The grime sank beneath the battlers!": ['sludgewave', 'aciddownpour'],
		},
		changeCounter: { murkwatersurface: 2 },
		counterIncreases: { 1: ['sludgewave'], 2: ['aciddownpour'] },
		counterMessages: { "Poison spread through the water!": ['sludgewave'] },
		fixedMessage: "The terrain disappeared in the water!",
		gulpMissile: 'cramorantgulping',
		onFieldStart() {
			if (!this.field.weather) return;
			this.add('-message', "You're too deep to notice the weather!");
			this.field.clearWeather();
		},
		onSetWeather() {
			this.add('-message', "You're too deep to notice the weather!");
			return false;
		},
		onFieldEnd() {
			if (!this.activeMove || !this.dex.countsAs('Moves', this.activeMove.id, ['sludgewave', 'aciddownpour'])) return;
			this.add('-message', "The water was polluted!");
			for (const pokemon of this.getAllActive()) {
				if (pokemon.isSemiInvulnerable() || pokemon.hasType(['Poison', 'Steel'])) continue;
				this.directDamage(pokemon.maxhp, pokemon);
			}
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('schooling') && pokemon.species.id === 'wishiwashi' && !pokemon.transformed) {
				pokemon.formeChange('Wishiwashi-School', pokemon.getAbility());
			}
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('swiftswim')) return this.chainModify(2);
			if (!pokemon.hasType('Water') && !pokemon.hasAbility(['eelevate', 'steelworker'])) return this.chainModify(0.5);
		},
		onModifyAtk(atk, attacker, defender, move) {
			if (attacker.hasAbility('torrent') && move.type === 'Water' && attacker.hp > attacker.maxhp / 3) {
				this.chainModify(1.5);
			}
			if (!attacker.hasType('Water') && !['Water', 'Ground'].includes(move.type) &&
				!this.dex.countsAs('Moves', move.id, ['dragondarts', 'gravapple']) &&
				!attacker.hasAbility(['eelevate', 'steelworker', 'swiftswim'])) {
				this.chainModify(0.5);
			}
		},
		onModifySpA(atk, attacker, defender, move) {
			if (attacker.hasAbility('torrent') && move.type === 'Water' && attacker.hp > attacker.maxhp / 3) {
				return this.chainModify(1.5);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('propellertail') && move.priority >= 1) return this.chainModify(1.5);
		},
		onAccuracy(accuracy, target, source, move) {
			if (move.type === 'Electric') return true;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (type !== 'Water') return;
			if (move.type === 'Water') return 0;
			if (move.type === 'Ground' || this.dex.countsAs('Moves', move.id, ['dragondarts', 'gravapple'])) return typeMod + 1;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id !== 'octolock') return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'wavecrash')) move.recoil = [1, 4];
			if (this.dex.countsAs('Moves', move.id, 'takeheart')) {
				move.onHit = function (pokemon) {
					const success = !!this.boost({ spa: 2, spd: 2 });
					return pokemon.cureStatus() || success;
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'dive')) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onHit(target, source, move) {
			if (this.dex.countsAs('Moves', move.id, 'whirlpool')) target.addVolatile('confusion', source, move);
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'aquaring') return damage * 2;
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'gulpmissile') return damage * 2 ** this.dex.getEffectiveness('Water', target);
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'whirlpool')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility(['waterabsorb', 'dryskin']) && pokemon.hp < pokemon.maxhp) {
					this.add('-message', `${pokemon.name} absorbed some of the water!`);
					this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				}
				if (pokemon.volatiles['tarshot']) {
					delete pokemon.volatiles['tarshot'];
					this.add('-message', `The tar washed off ${pokemon.name} in the water!`);
				}
				const effectiveness = this.dex.getEffectiveness('Water', pokemon);
				if (effectiveness > 0 && !pokemon.hasType('Water') &&
					!pokemon.hasAbility(['waterabsorb', 'dryskin', 'stormdrain', 'swiftswim', 'magicguard'])) {
					this.add('-message', `${pokemon.name} struggled in the water!`);
					this.damage(pokemon.baseMaxhp / 8 * 2 ** effectiveness *
						(pokemon.hasAbility(['flamebody', 'magmaarmor']) ? 2 : 1), pokemon);
				}
				if (!pokemon.hp) continue;
				if (pokemon.hasAbility('watercompaction')) this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
				if (pokemon.hasAbility('steamengine') && pokemon.activeTurns) {
					this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
				}
				if (pokemon.status && pokemon.hasAbility(['waterveil', 'hydration'])) {
					this.add('-activate', pokemon, `ability: ${pokemon.getAbility().name}`);
					pokemon.cureStatus();
				}
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('schooling') && pokemon.species.id === 'wishiwashi' && !pokemon.transformed) {
				pokemon.formeChange('Wishiwashi-School', pokemon.getAbility());
			}
		},
		onSeed(pokemon) {
			if (pokemon.setType('Water')) this.add('-start', pokemon, 'typechange', 'Water');
		},
	},
	glitchfield: {
		name: "Glitch Field",
		seed: 'syntheticseed',
		seedBoosts: { def: 1, spd: 1 },
		mimicry: '???',
		introMessage: "1n!taliz3 .b//////attl3",
		naturePower: 'metronome',
		secretPower: { chance: 30, boosts: { spe: -1 } },
		damageMods: { 0: ['roar', 'whirlwind'] },
		accuracyMods: { 90: ['blizzard'] },
		moveMessages: { "ERROR! MOVE NOT FOUND!": ['roar', 'whirlwind'] },
		typeBoosts: { 1.2: ['Psychic'] },
		typeMessages: { ".0P pl$ nerf!-//": ['Psychic'] },
		onEntry(pokemon) {
			if (pokemon.getTypes().join() !== '???' && (pokemon.hasAbility('quarkdrive') ||
				(pokemon.hasAbility('rkssystem') && pokemon.baseSpecies.baseSpecies === 'Silvally'))) {
				pokemon.setType('???', true);
				this.add('-start', pokemon, 'typechange', '???', `[from] ability: ${pokemon.getAbility().name}`);
				this.add('-message', `${pokemon.name} was corrupted by the rogue data!`);
			}
			if (pokemon.hasAbility('download') && pokemon.foes().length) {
				this.add('-message', `${pokemon.name} is glitching out!`);
				let totaldef = 0;
				let totalspd = 0;
				for (const target of pokemon.foes()) {
					totaldef += target.getStat('def', false, true);
					totalspd += target.getStat('spd', false, true);
				}
				this.boost(totaldef && totaldef >= totalspd ? { atk: 1 } : { spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onDisableMove(pokemon) {
			if (!pokemon.volatiles['rage']) return;
			for (const moveSlot of pokemon.moveSlots) {
				if (!this.dex.countsAs('Moves', moveSlot.id, 'rage')) pokemon.disableMove(moveSlot.id);
			}
		},
		onNegateImmunity(pokemon, type) {
			if (type === 'Dragon') return false;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Dragon' || (move.type === 'Ice' && type === 'Fire')) return 0;
			if ((move.type === 'Bug' && type === 'Poison') || (move.type === 'Poison' && type === 'Bug')) return 1;
			if (['Dark', 'Ghost'].includes(move.type) && type === 'Steel') return -1;
		},
		onTryHit(target, source, move) {
			if (target === source || move.category === 'Status') return;
			if (move.type === 'Ghost' && target.hasType('Psychic')) {
				this.add('-immune', target);
				return null;
			}
			if (target.baseSpecies.baseSpecies !== 'Genesect') return;
			if (move.type === 'Electric' && target.hasItem('shockdrive')) {
				if (!this.boost({ spe: 1 }, target, target, target.getItem())) this.add('-immune', target);
				return null;
			}
			if (move.type === 'Fire' && target.hasItem('burndrive')) {
				if (!target.addVolatile('flashfire')) this.add('-immune', target);
				return null;
			}
			if ((move.type === 'Water' && target.hasItem('dousedrive')) || (move.type === 'Ice' && target.hasItem('chilldrive'))) {
				if (!this.heal(target.baseMaxhp / 4, target, target, target.getItem())) this.add('-immune', target);
				return null;
			}
		},
		onModifyCritRatio(critRatio, source, target) {
			if (source.getStat('spe') > target.getStat('spe')) return critRatio + 1;
		},
		onModifyDef(def, target, source, move) {
			if (move && this.dex.countsAs('Moves', move.id, ['explosion', 'selfdestruct', 'mistyexplosion'])) {
				return this.chainModify(0.5);
			}
		},
		onModifySpD(spd, target, source, move) {
			if (move && this.dex.countsAs('Moves', move.id, ['explosion', 'selfdestruct', 'mistyexplosion'])) {
				return this.chainModify(0.5);
			}
		},
		onModifyTypePriority: -2,
		onModifyType(move) {
			if (move.type === 'Fairy') move.type = move.typeChangerBoosted ? 'Normal' : '???';
		},
		onModifyMove(move, pokemon, target) {
			move.pranksterBoosted = false;
			if (move.category !== 'Status') {
				move.category = [
					'Fire', 'Water', 'Grass', 'Electric', 'Ice', 'Psychic', 'Dragon', 'Dark', 'Shadow',
				].includes(move.type) ? 'Special' : 'Physical';
				if (move.category === 'Special') {
					const user = move.overrideOffensivePokemon === 'target' ? target : pokemon;
					if (!move.overrideOffensiveStat && user && user.getStat('spd', false, true) > user.getStat('spa', false, true)) {
						move.overrideOffensiveStat = 'spd';
					}
					if (!move.overrideDefensiveStat && target && target.getStat('spa', false, true) > target.getStat('spd', false, true)) {
						move.overrideDefensiveStat = 'spa';
					}
				}
			}
			if (this.dex.countsAs('Moves', move.id, 'metronome')) {
				move.onHit = function (source) {
					const moves = this.dex.moves.all().filter(randomMove => (!randomMove.isNonstandard ||
						randomMove.isNonstandard === 'Unobtainable') && randomMove.flags['metronome'] && randomMove.basePower >= 70);
					if (!moves.length) return false;
					moves.sort((a, b) => a.num - b.num);
					this.actions.useMove(this.sample(moves).id, source);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'rest') && move.sourceEffect === 'sleeptalk') {
				move.onTry = function (source) {
					if (source.hp === source.maxhp) {
						this.add('-fail', source, 'heal');
						return null;
					}
				};
				move.onHit = function (source) {
					source.statusState.time = 3;
					source.statusState.startTime = 3;
					this.heal(source.maxhp);
				};
			}
		},
		onAfterMove(source, target, move) {
			if (source.hp && target && !target.hp) source.removeVolatile('mustrecharge');
		},
		onSeed(pokemon) {
			if (pokemon.setType('???')) this.add('-start', pokemon, 'typechange', '???');
		},
	},
	murkwatersurface: {
		name: "Murkwater Surface",
		seed: 'elementalseed',
		seedBoosts: { spe: 1 },
		mimicry: 'Poison',
		introMessage: "The water is tainted...",
		naturePower: 'sludgewave',
		secretPower: { chance: 30, status: 'psn' },
		damageMods: {
			0: ['spikes', 'toxicspikes'],
			1.5: [
				'mudbomb', 'mudslap', 'mudshot', 'mudbarrage', 'smackdown', 'acid', 'acidspray', 'brine',
				'thousandwaves', 'appleacid',
			],
		},
		moveMessages: {
			"The toxic water strengthened the attack!": [
				'mudbomb', 'mudbarrage', 'mudslap', 'mudshot', 'smackdown', 'acid', 'acidspray', 'thousandwaves',
				'appleacid',
			],
			"Stinging!": ['brine'],
			"...The spikes sank into the water and vanished!": ['spikes', 'toxicspikes'],
		},
		typeMods: {
			Poison: ['mudbomb', 'mudslap', 'mudshot', 'mudbarrage', 'smackdown', 'thousandwaves', 'appleacid'],
			Water: ['sludgewave'],
		},
		typeAddOns: { Poison: ['Water'] },
		typeBoosts: { 0: ['Ground'], 1.5: ['Water', 'Poison'], 1.3: ['Electric'] },
		typeMessages: {
			"The toxic water strengthened the attack!": ['Water', 'Poison'],
			"The toxic water conducted the attack!": ['Electric'],
			"...But there was no solid ground to attack from!": ['Ground'],
		},
		typeConditions: { targetGrounded: ['Electric'] },
		fieldChange: {
			watersurface: ['whirlpool', 'purify', 'tidyup'],
			icyfield: ['blizzard', 'glaciate', 'subzeroslammer'],
		},
		changeMessage: {
			"The maelstrom flushed out the poison!": ['whirlpool'],
			"The attack cleared the waters!": ['purify'],
			"The toxic water froze over!": ['blizzard', 'glaciate', 'subzeroslammer'],
		},
		changeCounter: { watersurface: 2 },
		counterIncreases: { 1: ['tidyup'], 2: ['whirlpool', 'purify'] },
		counterMessages: { "Some sludge was tidied up!": ['tidyup'] },
		keepBackup: ['whirlpool', 'purify', 'blizzard', 'glaciate', 'subzeroslammer'],
		onFieldStart() {
			for (const side of this.sides) {
				side.removeSideCondition('spikes');
				side.removeSideCondition('toxicspikes');
			}
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('schooling') && pokemon.species.id === 'wishiwashi' && !pokemon.transformed &&
				pokemon.isGrounded()) {
				pokemon.formeChange('Wishiwashi-School', pokemon.getAbility());
			}
		},
		onModifySpe(spe, pokemon) {
			if (!pokemon.isGrounded()) return;
			if (pokemon.hasAbility('swiftswim')) {
				if (!['raindance', 'primordialsea'].includes(pokemon.effectiveWeather())) return this.chainModify(2);
			} else if (pokemon.hasAbility('surgesurfer')) {
				if (!this.field.isTerrain('electricterrain')) return this.chainModify(2);
			} else if (!pokemon.hasType('Water')) {
				return this.chainModify(0.75);
			}
		},
		onModifyCritRatio(critRatio, source, target) {
			if (source.hasAbility('merciless') && source.isGrounded()) return 5;
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('toxicboost') && !['psn', 'tox'].includes(source.status) && source.isGrounded() &&
				move.category === 'Physical') {
				this.chainModify(1.5);
			}
			if (this.dex.countsAs('Moves', move.id, ['venoshock', 'barbbarrage']) && !['psn', 'tox'].includes(target.status)) {
				this.chainModify(2);
			}
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, [
				'mudslap', 'mudbomb', 'mudbarrage', 'mudshot', 'thousandwaves', 'shoreup',
			])) move.type = 'Water';
		},
		onModifyMovePriority: -3,
		onModifyMove(move, pokemon) {
			if (pokemon.hasAbility('stench')) {
				for (const secondary of move.secondaries || []) {
					if (secondary.volatileStatus === 'flinch' && secondary.chance === 10) secondary.chance = 20;
				}
			}
			if (this.dex.countsAs('Moves', move.id, 'acidarmor')) move.boosts = { def: 3 };
			if (this.dex.countsAs('Moves', move.id, 'tarshot')) move.status = 'psn' as ID;
			if (this.dex.countsAs('Moves', move.id, 'ceaselessedge')) {
				move.onAfterHit = undefined;
				move.onAfterSubDamage = undefined;
			}
			if (this.dex.countsAs('Moves', move.id, 'venomdrench')) {
				move.onHit = function (target, source) {
					return !!this.boost({ atk: -1, spa: -1, spe: -1 }, target, source, move);
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (move.type === 'Ground') {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('gooey') && source.hp && this.checkMoveMakesContact(move, source, target)) {
				this.boost({ spe: -1 }, source, target, target.getAbility(), true);
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (['drain', 'leechseed', 'strengthsap'].includes(effect?.id) && source?.hasAbility('liquidooze')) return damage * 2;
			if (target.hp >= target.maxhp) return;
			if (this.dex.countsAs('Moves', effect?.id, 'shoreup') && target.hasAbility('watercompaction')) {
				this.boost({ def: 2 }, target, target, target.getAbility());
			}
			if (this.dex.countsAs('Moves', effect?.id, 'lifedew')) target.trySetStatus('psn', source, effect);
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			for (const side of this.sides) {
				side.removeSideCondition('spikes');
				side.removeSideCondition('toxicspikes');
			}
			let hurt = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasType('Poison') && pokemon.hasAbility(['dryskin', 'waterabsorb']) && pokemon.isGrounded() &&
					pokemon.hp < pokemon.maxhp) {
					this.add('-message', `${pokemon.name} is healed by the poisoned water!`);
					this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
				}
				if (!pokemon.hasType(['Steel', 'Poison']) && !pokemon.hasAbility([
					'poisonheal', 'magicguard', 'wonderguard', 'toxicboost', 'immunity', 'pastelveil', 'surgesurfer',
				])) {
					const amount = pokemon.baseMaxhp * 2 ** this.dex.getEffectiveness('Poison', pokemon) *
						(pokemon.hasAbility(['flamebody', 'magmaarmor', 'dryskin', 'waterabsorb']) ? 2 : 1);
					if (pokemon.volatiles['dive']) {
						this.add('-message', `${pokemon.name} suffocated underneath the toxic water!`);
						this.damage(amount / 2, pokemon);
					} else if (pokemon.isGrounded()) {
						if (!hurt) this.add('-message', "The Pokémon are hurt by the toxic water!");
						hurt = true;
						this.damage(amount / 8, pokemon);
					}
				}
				if (!pokemon.hp || !pokemon.isGrounded()) continue;
				if (pokemon.hasAbility('watercompaction')) this.boost({ def: 2 }, pokemon, pokemon, pokemon.getAbility());
				if (pokemon.hasAbility('poisonheal') && !['psn', 'tox'].includes(pokemon.status)) {
					this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
				}
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('schooling') && pokemon.species.id === 'wishiwashi' && !pokemon.transformed &&
				pokemon.isGrounded()) {
				pokemon.formeChange('Wishiwashi-School', pokemon.getAbility());
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('aquaring');
			pokemon.trySetStatus('psn', pokemon);
		},
	},
	blessedfield: {
		name: "Blessed Field",
		seed: 'magicalseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Normal',
		introMessage: "The field is blessed!",
		naturePower: 'judgment',
		secretPower: { chance: 30, boosts: { spa: -1 } },
		damageMods: {
			1.3: [
				'psystrike', 'aeroblast', 'originpulse', 'doomdesire', 'doomdummy', 'mistball', 'crushgrip',
				'lusterpurge', 'secretsword', 'psychoboost', 'relicsong', 'spacialrend', 'hyperspacehole', 'roaroftime',
				'landswrath', 'precipiceblades', 'oblivionwing', 'dragonascent', 'moongeistbeam', 'sunsteelstrike',
				'prismaticlaser', 'fleurcannon', 'diamondstorm', 'genesissupernova', 'searingsunrazesmash',
				'menacingmoonrazemaelstrom', 'vcreate', 'doubleironbash', 'behemothblade', 'behemothbash',
				'thundercage', 'dragonenergy', 'freezingglare', 'thunderouskick', 'glaciallance', 'astralbarrage',
				'springtidestorm', 'wildboltstorm', 'bleakwindstorm', 'sandsearstorm', 'collisioncourse',
				'electrodrift', 'ivycudgel', 'terastarstorm', 'multipulse',
			],
			1.5: [
				'mysticalfire', 'magicalleaf', 'ancientpower', 'judgment', 'sacredfire', 'extremespeed', 'sacredsword',
				'return', 'mysticalpower',
			],
			0.5: ['eeriespell', 'bitterblade'],
		},
		moveMessages: {
			"Legendary power accelerated the attack!": [
				'psystrike', 'aeroblast', 'sacredfire', 'originpulse', 'doomdummy', 'judgment', 'mistball', 'crushgrip',
				'lusterpurge', 'secretsword', 'psychoboost', 'relicsong', 'spacialrend', 'hyperspacehole', 'roaroftime',
				'landswrath', 'precipiceblades', 'dragonascent', 'moongeistbeam', 'sunsteelstrike', 'prismaticlaser',
				'oblivionwing', 'fleurcannon', 'diamondstorm', 'genesissupernova', 'searingsunrazesmash',
				'menacingmoonrazemaelstrom', 'vcreate', 'doubleironbash', 'behemothblade', 'behemothbash',
				'thundercage', 'dragonenergy', 'freezingglare', 'thunderouskick', 'glaciallance', 'astralbarrage',
				'springtidestorm', 'wildboltstorm', 'bleakwindstorm', 'sandsearstorm', 'collisioncourse',
				'electrodrift', 'ivycudgel', 'terastarstorm', 'multipulse',
			],
			"The holy energy resonated with the attack!": [
				'mysticalfire', 'magicalleaf', 'ancientpower', 'sacredsword', 'return', 'mysticalpower',
			],
			"Godspeed!": ['extremespeed'],
			"The attack was cleansed...": ['eeriespell', 'bitterblade'],
		},
		typeBoosts: { 1.5: ['Fairy', 'Normal'], 1.2: ['Psychic', 'Dragon'], 0.5: ['Ghost', 'Dark'] },
		typeMessages: {
			"The holy energy resonated with the attack!": ['Fairy', 'Normal'],
			"The legendary energy resonated with the attack!": ['Psychic', 'Dragon'],
			"The attack was cleansed...": ['Ghost', 'Dark'],
		},
		typeConditions: { special: ['Fairy', 'Normal', 'Dark'] },
		fieldChange: {
			none: ['lightthatburnsthesky'],
			hauntedfield: ['curse', 'phantomforce', 'spectralscream', 'shadowforce', 'ominouswind', 'trickortreat'],
		},
		changeMessage: {
			"Evil spirits gathered!": [
				'curse', 'phantomforce', 'spectralscream', 'shadowforce', 'ominouswind', 'trickortreat',
			],
			"The holy light was consumed!": ['lightthatburnsthesky'],
		},
		keepBackup: ['curse', 'phantomforce', 'spectralscream', 'shadowforce', 'ominouswind', 'trickortreat'],
		onEntry(pokemon) {
			if (pokemon.hasAbility('rkssystem') && pokemon.baseSpecies.baseSpecies === 'Silvally' &&
				pokemon.getTypes().join() !== 'Dark') {
				pokemon.setType('Dark', true);
				this.add('-start', pokemon, 'typechange', 'Dark', '[from] ability: RKS System');
				this.add('-message', "A false god holds no power here...");
			}
		},
		onNegateImmunity(pokemon, type) {
			if (type === 'Normal' && pokemon.hasType('Ghost')) return false;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Normal' && ['Ghost', 'Dark'].includes(type)) return 1;
			if (type === 'Ghost' && this.dex.countsAs('Moves', move.id, 'spiritbreak')) return 1;
		},
		onTryHit(target, source, move) {
			if (target !== source && target.isAlly(source) && move.category !== 'Status') {
				this.add('-message', `${target.name} avoids attacks by its ally Pokémon!`);
				return null;
			}
		},
		onTryAddVolatile(status, target, source, effect) {
			if (['perishbody', 'cursedbody'].includes(effect?.id)) return null;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'justified' && boost.atk) boost.atk *= 2;
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('purifyingsalt')) this.chainModify(1.5);
			if (!source.hasAbility('tabletsofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('tabletsofruin'))) {
				this.chainModify(7, 6);
			}
		},
		onModifySpA(spa, source) {
			if (source.hasAbility('purifyingsalt')) this.chainModify(1.5);
			if (!source.hasAbility('vesselofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('vesselofruin'))) {
				this.chainModify(7, 6);
			}
		},
		onModifyDef(def, target) {
			if (!target.hasAbility('swordofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('swordofruin'))) {
				this.chainModify(7, 6);
			}
		},
		onModifySpD(spd, target) {
			if (!target.hasAbility('beadsofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('beadsofruin'))) {
				this.chainModify(7, 6);
			}
		},
		onBasePower(basePower, source) {
			if (source.allies().some(ally => ally.hasAbility('powerspot'))) this.chainModify(15, 13);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'cosmicpower')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'takeheart')) {
				move.onHit = function (pokemon) {
					const success = !!this.boost({ spa: 2, spd: 2 });
					return pokemon.cureStatus() || success;
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'naturesmadness')) {
				move.damageCallback = function (pokemon, target) {
					return this.clampIntRange(Math.floor(target.getUndynamaxedHP() * 0.66), 1);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'lifedew')) move.heal = [1, 2];
			if (this.dex.countsAs('Moves', move.id, ['junglehealing', 'lunarblessing'])) {
				move.onHit = function (pokemon) {
					const success = !!this.heal(this.modify(pokemon.maxhp, 0.33));
					return pokemon.cureStatus() || success;
				};
			}
		},
		onHit(target, source, move) {
			const wish = source.side.slotConditions[source.position]?.['wish'];
			if (this.dex.countsAs('Moves', move.id, 'wish') && wish?.startingTurn === this.getOverflowedTurnCount()) {
				wish.hp = source.maxhp * 0.75;
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'miracleeye') && this.lastSuccessfulMoveThisTurn === move.id && source.hp) {
				this.boost({ spa: 2 }, source, source, move);
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'saltcure') return target.baseMaxhp / (target.hasType(['Water', 'Steel']) ? 4 : 8);
		},
		onResidualOrder: 11,
		onResidual(pokemon) {
			if (!pokemon.volatiles['curse']) return;
			delete pokemon.volatiles['curse'];
			this.add('-end', pokemon, 'Curse', '[silent]');
			this.add('-message', `${pokemon.name}'s curse was lifted!`);
		},
		onRevive(pokemon) {
			pokemon.sethp(Math.floor(pokemon.maxhp * 3 / 4));
		},
		onSeed(pokemon) {
			pokemon.addVolatile('magiccoat');
		},
	},
	deepearth: {
		name: "Deep Earth",
		seed: 'telluricseed',
		seedBoosts: { def: 1 },
		mimicry: 'Ground',
		introMessage: "The Core is pulling you in...",
		naturePower: 'gravity',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			2: [
				'landswrath', 'precipiceblades', 'magnetbomb', 'tectonicrage', 'crushgrip', 'smackdown', 'coreenforcer',
			],
			1.5: [
				'heavyslam', 'heatcrash', 'bodyslam', 'stomp', 'dragonrush', 'steamroller', 'gravapple', 'ancientpower',
				'fling', 'grassknot', 'lowkick', 'spacialrend', 'stormthrow', 'circlethrow', 'vitalthrow', 'bodypress',
				'submission', 'icehammer', 'hammerarm', 'crabhammer', 'iciclecrash', 'thousandarrows', 'thousandwaves',
			],
		},
		moveMessages: {
			"The attack came crashing down!": [
				'heavyslam', 'heatcrash', 'bodyslam', 'stomp', 'dragonrush', 'steamroller', 'gravapple', 'bodypress',
				'iciclecrash', 'fling',
			],
			"Enjoy the trip!": ['grassknot', 'lowkick'],
			"{2} threw their whole weight into it!": ['icehammer', 'hammerarm', 'crabhammer'],
			"Slammed into the ground!": ['stormthrow', 'circlethrow', 'vitalthrow', 'submission', 'smackdown'],
			"CRUSHED!": ['crushgrip'],
			"The magnetic field is strengthened!": ['magnetbomb'],
			"The power of the earth is utterly overwhelming!": [
				'thousandarrows', 'thousandwaves', 'landswrath', 'precipiceblades', 'tectonicrage',
			],
			"The power of ages gone by...": ['ancientpower'],
			"The power of the Core obliterates all!": ['coreenforcer'],
			"The intense gravity is ruptured!": ['spacialrend'],
		},
		typeBoosts: { 1.3: ['Rock', 'Psychic'], 1.5: ['Ground'] },
		typeMessages: {
			"The Core's magical forces are immense!": ['Psychic'],
			"The earth empowered the attack!": ['Rock', 'Ground'],
		},
		typeConditions: { nonGroundTarget: ['Ground'] },
		onFieldStart(field, source) {
			if (source?.side) this.field.addPseudoWeather('gravity', source);
			if (this.field.pseudoWeather['gravity']) this.field.pseudoWeather['gravity'].duration = 0;
		},
		onSwitchIn(pokemon) {
			if (this.field.addPseudoWeather('gravity', pokemon)) this.field.pseudoWeather['gravity'].duration = 0;
		},
		onFieldEnd() {
			if (this.field.pseudoWeather['gravity']?.duration === 0) this.field.removePseudoWeather('gravity');
		},
		onAirborne(relayVar, pokemon) {
			if (pokemon.volatiles['ingrain'] || pokemon.volatiles['smackdown']) return;
			if (this.activeMove?.ignoreAbility && this.activePokemon !== pokemon) return;
			if (pokemon.hasAbility(['magnetpull', 'contrary', 'unaware', 'oblivious'])) return true;
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('lightmetal')) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('heavymetal')) {
				this.add('-message', `${pokemon.name}'s weight makes it harder to be moved!`);
				this.boost({ def: 1, spe: -1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('slowstart')) {
				if (pokemon.abilityState.counter) this.add('-end', pokemon, 'Slow Start', '[silent]');
				delete pokemon.abilityState.counter;
				this.add('-message', "Slow but powerful!");
				this.boost({ atk: 1, def: 1, spd: 1, spe: -6, evasion: -6 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('magnetpull')) this.add('-message', `The strong magnetism causes ${pokemon.name} to float!`);
			if (pokemon.hasAbility(['unaware', 'oblivious'])) {
				this.add('-message', `${pokemon.name} fails to notice the intense gravity...`);
			}
			if (pokemon.hasAbility('contrary')) this.add('-message', "Gravity's just a theory, after all...");
			if (pokemon.hasItem('ironball')) this.boost({ spe: -2 }, pokemon, pokemon, pokemon.getItem());
			if (pokemon.hasItem('magnet')) {
				this.add('-message', `${pokemon.name}'s Magnet is affected by the magnetic field!`);
				this.boost({ spe: -1, spa: 1 }, pokemon, pokemon, pokemon.getItem());
			}
		},
		onModifyWeight(weighthg, pokemon) {
			return weighthg * (this.activeMove && this.activePokemon === pokemon &&
				this.dex.countsAs('Moves', this.activeMove.id, ['heavyslam', 'heatcrash']) ? 4 : 2);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasItem('floatstone')) return this.chainModify(1.2);
			if (pokemon.hasItem('ironball')) return this.chainModify(2);
		},
		onModifyPriority(priority, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'coreenforcer')) return priority - 1;
		},
		onDeductPP(target, source) {
			if (target.hasAbility('pressure') && !target.isAlly(source)) return 2;
		},
		onDisableMovePriority: -1,
		onDisableMove(pokemon) {
			for (const moveSlot of pokemon.moveSlots) {
				if (this.dex.countsAs('Moves', moveSlot.id, 'magnetrise') && moveSlot.disabledSource === 'Gravity') {
					moveSlot.disabled = false;
				}
			}
		},
		onBeforeMovePriority: 7,
		onBeforeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'magnetrise')) move.flags = { ...move.flags, gravity: undefined };
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.effectType !== 'Move' || !this.dex.countsAs('Moves', effect.id, ['rototiller', 'magneticflux'])) return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onBasePower(basePower, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'topsyturvy') && target.volatiles['minimize']) this.chainModify(2);
			if (source.allies().some(ally => ally.hasAbility('powerspot'))) this.chainModify(15, 13);
			if (!move.priority) return;
			const message = move.priority > 0 ? "The intense pull slowed the attack..." : "Slow and heavy!";
			if (!move.fieldMessages?.includes(message)) {
				(move.fieldMessages ||= []).push(message);
				this.add('-message', message);
			}
			this.chainModify(move.priority > 0 ? 0.7 : 1.3);
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, 'topsyturvy')) move.type = 'Ground';
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Ground' && type === 'Ground') return -1;
		},
		onModifyMovePriority: 1,
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'autotomize')) move.boosts = { spe: 3 };
			if (this.dex.countsAs('Moves', move.id, 'eerieimpulse')) move.boosts = { spa: -3 };
			if (this.dex.countsAs('Moves', move.id, ['crushgrip', 'wringout', 'hardpress', 'gyroball'])) {
				move.basePower = this.dex.countsAs('Moves', move.id, 'gyroball') ? 150 :
					this.dex.countsAs('Moves', move.id, 'hardpress') ? 100 : 120;
				move.basePowerCallback = undefined;
			}
			if (this.dex.countsAs('Moves', move.id, 'seismictoss')) {
				move.damageCallback = function (pokemon) {
					return Math.floor(pokemon.level * 1.5);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'psywave')) {
				move.damageCallback = function (pokemon) {
					return this.random(100, 201) * pokemon.level / 100;
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'magnetrise')) {
				move.flags = { ...move.flags, gravity: undefined };
				move.onTry = undefined;
				move.volatileStatus = undefined;
				move.boosts = { spe: 2 };
			}
			if (this.dex.countsAs('Moves', move.id, 'gravity')) {
				move.category = 'Physical';
				move.target = 'allAdjacentFoes';
				move.pseudoWeather = undefined;
				move.ignoreImmunity = false;
				move.flags = { ...move.flags, protect: 1 };
				move.damageCallback = function (pokemon, target) {
					return Math.floor(target.hp / 2);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'topsyturvy')) {
				move.category = 'Physical';
				move.target = 'allAdjacent';
				move.ignoreImmunity = false;
				move.flags = { ...move.flags, reflectable: undefined };
				move.basePowerCallback = function (pokemon, target) {
					const weighthg = target.getWeight();
					return weighthg >= 2000 ? 120 : weighthg >= 1000 ? 100 : weighthg >= 500 ? 80 : weighthg >= 250 ? 60 :
						weighthg >= 100 ? 40 : 20;
				};
			}
		},
		onPrepareHit(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'seismictoss')) this.add('-message', "Slammed into the ground!");
			if (this.dex.countsAs('Moves', move.id, 'psywave')) this.add('-message', "The Core's magical forces are immense!");
			if (this.dex.countsAs('Moves', move.id, 'magnetrise')) {
				this.add('-message', `${source.name} uses electromagnetism to move faster!`);
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'geomancy')) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onFieldResidualOrder: 28,
		onFieldResidual() {
			for (const pokemon of this.getAllActive()) pokemon.m.forme = pokemon.species.id;
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (!pokemon.hasAbility('powerconstruct') || pokemon.m.forme === pokemon.species.id) return;
			this.add('-message', `The Core's energy empowered ${pokemon.name}!`);
			this.boost({ atk: 1, def: 1, spa: 1, spd: 1, spe: 1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onAccuracy(accuracy, target, source, move) {
			if (this.dex.countsAs('Moves', move.id, 'topsyturvy') && target.volatiles['minimize']) return true;
		},
		onSeed(pokemon) {
			pokemon.weighthg *= 2;
		},
	},
	fairytalefield: {
		name: "Fairy Tale Field",
		seed: 'magicalseed',
		mimicry: 'Fairy',
		introMessage: "Once upon a time...",
		naturePower: 'secretsword',
		secretPower: { chance: 30, status: 'slp' },
		damageMods: {
			2: ['drainingkiss', 'mistball'],
			1.5: [
				'smartstrike', 'magicalleaf', 'mysticalfire', 'ancientpower', 'relicsong', 'sparklingaria',
				'moongeistbeam', 'fleurcannon', 'behemothbash', 'oceanicoperetta', 'menacingmoonrazemaelstrom',
				'eeriespell', 'armorcannon',
			],
		},
		moveMessages: {
			"The blade cuts true!": ['smartstrike'],
			"The magical energy strengthened the attack!": [
				'magicalleaf', 'mysticalfire', 'ancientpower', 'relicsong', 'sparklingaria', 'moongeistbeam',
				'fleurcannon', 'mistball', 'oceanicoperetta', 'menacingmoonrazemaelstrom', 'eeriespell', 'armorcannon',
			],
			"True love never hurt so badly!": ['drainingkiss'],
			"The shield strikes true!": ['behemothbash'],
		},
		typeMods: { Fairy: ['magicpowder'] },
		typeAddOns: { Dragon: ['Fire'] },
		typeBoosts: { 2: ['Dragon'], 1.5: ['Steel', 'Fairy'] },
		typeMessages: {
			"For ever after!": ['Fairy'],
			"For justice!": ['Steel'],
			"The foul beast's attack gained strength!": ['Dragon'],
		},
		flagBoosts: { 1.5: ['slicing'] },
		flagMessages: { "The blade cuts true!": ['slicing'] },
		statusShields: ['kingsshield'],
		onEntry(pokemon) {
			if (pokemon.hasAbility(['armortail', 'battlearmor', 'shellarmor', 'stancechange'])) {
				this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['magicguard', 'magicbounce', 'mirrorarmor', 'pastelveil'])) {
				this.boost({ spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('powerofalchemy')) this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('magician')) this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (this.effectState[`healingwish${pokemon.side.id}${pokemon.position}`]) {
				delete this.effectState[`healingwish${pokemon.side.id}${pokemon.position}`];
				pokemon.side.removeSlotCondition(pokemon, 'healingwish');
				this.boost({ atk: 1, spa: 1 }, pokemon, pokemon);
				this.add('-message', `The healing wish came true for ${pokemon.name}!`);
			}
		},
		onSwitchInPriority: -3,
		onSwitchIn(pokemon) {
			if (pokemon.hasAbility('intrepidsword')) {
				if (!pokemon.m.entryBoost) this.boost({ atk: 1, spa: 1 }, pokemon, pokemon, pokemon.getAbility());
				this.add('-message', `The fairy king's sword empowered ${pokemon.name}!`);
			}
			if (pokemon.hasAbility('dauntlessshield')) {
				if (!pokemon.m.entryBoost) this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
				this.add('-message', `The fighting master's shield protects ${pokemon.name}!`);
			}
			delete pokemon.m.entryBoost;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'kingsshield' && boost.atk) boost.spa = boost.atk;
			if (effect?.id === 'soulheart') boost.spd = 1;
			if (effect?.id === 'intrepidsword' && !boost.spa) {
				boost.spa = 1;
				target.m.entryBoost = true;
			}
			if (effect?.id === 'dauntlessshield' && !boost.spd) {
				boost.spd = 1;
				target.m.entryBoost = true;
			}
		},
		onModifySpecies(species, target, source, effect) {
			if (effect?.id === 'stancechange') target!.m.stance = species.forme === 'Blade' ? 1 : -1;
		},
		onModifyDef(def, target) {
			if (target.hasAbility('marvelscale') && !target.status) this.chainModify(1.5);
		},
		onAccuracy(accuracy, target, source, move) {
			if (source.hasAbility('fairyaura')) return true;
		},
		onInvulnerabilityPriority: 1,
		onInvulnerability(target, source, move) {
			if (source.hasAbility('fairyaura')) return 0;
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('queenlymajesty')) this.chainModify(1.5);
			if (move.type !== 'Steel') return;
			for (const ally of source.alliesAndSelf()) {
				if (ally.hasAbility('steelyspirit')) this.chainModify(4, 3);
			}
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, ['sacredsword', 'cut', 'slash', 'secretsword'])) move.type = 'Steel';
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Steel' && type === 'Dragon') return 1;
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect?.id === 'hospitality') return target.baseMaxhp / 3;
		},
		onModifyMove(move, pokemon) {
			if (pokemon.m.stance) {
				this.boost({ atk: pokemon.m.stance, def: -pokemon.m.stance }, pokemon, pokemon);
				delete pokemon.m.stance;
			}
			if (this.dex.countsAs('Moves', move.id, ['swordsdance', 'acidarmor'])) {
				move.boosts = this.dex.countsAs('Moves', move.id, 'acidarmor') ? { def: 3 } : { atk: 3 };
			}
			if (this.dex.countsAs('Moves', move.id, 'nobleroar')) move.boosts = { atk: -2, spa: -2 };
			if (this.dex.countsAs('Moves', move.id, 'strangesteam')) {
				move.secondaries = [{ chance: 100, volatileStatus: 'confusion' }];
			}
			if (this.dex.countsAs('Moves', move.id, 'floralhealing')) {
				move.onHit = function (target, source) {
					if (!this.heal(target.baseMaxhp)) {
						this.add('-fail', target, 'heal');
						return this.NOT_FAIL;
					}
					if (!target.isAlly(source)) target.staleness = 'external';
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'magicpowder')) {
				move.onHit = function (target) {
					if ([...target.getTypes()].sort().join() === 'Fairy,Psychic' || !target.setType(['Psychic', 'Fairy'])) return false;
					this.add('-start', target, 'typechange', 'Psychic/Fairy');
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'flowershield')) {
				move.onHitField = function (t, source) {
					let success = false;
					for (const target of this.getAllActive()) {
						if (target !== source && !target.hasType('Grass')) continue;
						if (target.volatiles['maxguard'] && !this.runEvent('TryHit', target, source, move)) continue;
						success = !!this.boost(target === source ? { def: 1, spd: 1 } : { def: 1 }, target, source, move) || success;
					}
					return success;
				};
			}
		},
		onHit(target, source, move) {
			if (this.dex.countsAs('Moves', move.id, ['sweetkiss', 'drainingkiss']) && target.status === 'slp') target.cureStatus();
			const wish = source.side.slotConditions[source.position]?.['wish'];
			if (this.dex.countsAs('Moves', move.id, 'wish') && wish?.startingTurn === this.getOverflowedTurnCount()) {
				wish.hp = source.maxhp * 0.75;
			}
		},
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn !== move.id) return;
			if (this.dex.countsAs('Moves', move.id, 'healingwish')) {
				this.effectState[`healingwish${source.side.id}${source.position}`] = true;
			}
			if (this.dex.countsAs('Moves', move.id, 'miracleeye') && source.hp) this.boost({ spa: 2 }, source, source, move);
			if (this.dex.countsAs('Moves', move.id, 'forestscurse') && target?.hp && !target.volatiles['curse']) {
				target.addVolatile('curse', source, move);
				this.add('-message', `${source.name} put a curse on ${target.name}!`);
			}
			if (this.dex.countsAs('Moves', move.id, 'craftyshield') && source.hp) {
				this.add('-message', `${source.name} boosted its defenses with the shield!`);
				this.boost({ def: 1, spd: 1 }, source, source, move);
			}
		},
		onSeed(pokemon) {
			pokemon.addVolatile('kingsshield');
		},
	},
	dragonsden: {
		name: "Dragon's Den",
		seed: 'elementalseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Dragon',
		introMessage: "If you wish to slay a dragon...",
		naturePower: 'dragonpulse',
		secretPower: { chance: 30, status: 'brn' },
		damageMods: {
			0: ['hail', 'snowscape'],
			2: ['smackdown', 'thousandarrows', 'dragonascent', 'mistball', 'lusterpurge'],
			1.5: [
				'megakick', 'magmastorm', 'lavaplume', 'stompingtantrum', 'earthpower', 'diamondstorm', 'matrixshot',
				'shelltrap', 'powergem', 'magmadrift', 'rockclimb', 'strength', 'payday', 'makeitrain', 'terastarstorm',
			],
		},
		accuracyMods: { 100: ['dragonrush'] },
		moveMessages: {
			"Trial of the Dragon!!!": ['stompingtantrum', 'megakick'],
			"Unrivaled power!": ['strength', 'rockclimb'],
			"The lava strengthened the attack!": ['magmastorm', 'lavaplume', 'earthpower', 'shelltrap', 'magmadrift'],
			"{1} was knocked into the lava!": ['smackdown', 'thousandarrows'],
			"The draconic energy boosted the attack!": ['dragonascent', 'mistball', 'lusterpurge'],
			"Sparkling treasure!": ['payday', 'powergem', 'diamondstorm', 'matrixshot', 'makeitrain', 'terastarstorm'],
			"The hail is melting in the heat...": ['hail'],
			"The snow is melting in the heat...": ['snowscape'],
		},
		typeMods: { Fire: ['smackdown', 'thousandarrows', 'strength', 'rockclimb'] },
		typeBoosts: { 1.5: ['Dragon', 'Fire'], 0.5: ['Ice', 'Water'] },
		typeMessages: {
			"The lava's heat boosted the flame!": ['Fire'],
			"The draconic energy boosted the attack!": ['Dragon'],
			"The lava's heat softened the attack...": ['Ice', 'Water'],
		},
		fieldChange: {
			cave: ['glaciate', 'subzeroslammer', 'oceanicoperetta', 'hydrovortex'],
			fairytalefield: ['mistball'],
		},
		changeMessage: {
			"The lava was frozen solid!": ['glaciate', 'subzeroslammer'],
			"The lava solidified!": ['oceanicoperetta', 'hydrovortex'],
			"The mist-ical energy altered the surroundings!": ['mistball'],
		},
		onFieldStart() {
			if (!['hail', 'snowscape'].includes(this.field.weather)) return;
			this.add('-message', this.field.weather === 'hail' ? "The hail melted away!" : "The snow melted away!");
			this.field.clearWeather();
		},
		onSetWeather(target, source, weather) {
			if (!['hail', 'snowscape'].includes(weather.id)) return;
			this.add('-message', weather.id === 'hail' ? "The hail melted away." : "The snow melted away.");
			return false;
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('magmaarmor')) this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('shellarmor')) this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onSetStatus(status, target, source, effect) {
			if (!target.hasItem('amuletcoin')) return;
			if ((effect as Move)?.status) {
				this.add('-message', `The Amulet Coin prevents ${target.name} from being inflicted with status on Dragon's Den!`);
			}
			return false;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'berserk' && boost.spa) boost.spa = 2;
		},
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'dragonize') this.chainModify(1.25);
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('dragonsmaw') && move.type === 'Dragon') this.chainModify(4, 3);
		},
		onModifySpA(atk, source, target, move) {
			if (source.hasAbility('dragonsmaw') && move.type === 'Dragon') this.chainModify(4, 3);
		},
		onModifyDef(def, target) {
			if (target.hasType('Dragon')) this.chainModify(1.3);
			if (target.hasAbility('marvelscale') && !target.status) this.chainModify(1.5);
		},
		onModifySpD(spd, target) {
			if (target.hasType('Dragon')) this.chainModify(1.3);
		},
		onModifyCritRatio(critRatio, source) {
			if (source.volatiles['dragoncheer']) return critRatio + 1;
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, ['strength', 'rockclimb'])) move.type = 'Rock';
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.id === 'stealthrock') return this.dex.getEffectiveness('Fire', type);
			if (typeMod > 0 && target && !this.suppressingAbility(target) &&
				((type === 'Dragon' && target.hasAbility('multiscale')) || (type === 'Steel' && target.hasAbility('goodasgold')))) {
				return 0;
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'coil')) move.boosts = { atk: 2, def: 2, accuracy: 2 };
			if (this.dex.countsAs('Moves', move.id, 'dragondance')) move.boosts = { atk: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'nobleroar')) move.boosts = { atk: -2, spa: -2 };
			if (this.dex.countsAs('Moves', move.id, 'scaleshot')) move.selfBoost = { boosts: { spe: 1 } };
			if (this.dex.countsAs('Moves', move.id, 'clangoroussoul')) {
				move.boosts = { atk: 2, def: 2, spa: 2, spd: 2, spe: 2 };
				move.onTry = function (source) {
					if (source.hp <= Math.floor(source.maxhp / 2) || source.maxhp === 1) return false;
				};
				move.onHit = function (pokemon) {
					this.directDamage(Math.floor(pokemon.maxhp / 2));
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'ficklebeam')) {
				move.onBasePower = function (basePower, pokemon) {
					if (this.randomChance(5, 10)) {
						this.attrLastMove('[anim] Fickle Beam All Out');
						this.add('-activate', pokemon, 'move: Fickle Beam');
						return this.chainModify(2);
					}
				};
			}
		},
		onTryHit(target, source, move) {
			if (move.type === 'Fire' && target !== source && target.hasAbility('magmaarmor') && !this.suppressingAbility(target)) {
				this.add('-immune', target, '[from] ability: Magma Armor');
				return null;
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['fly', 'bounce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onDamage(damage, target, source, effect) {
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'magmastorm')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onResidualOrder: 5,
		onResidualSubOrder: 2,
		onResidual(pokemon) {
			if (!pokemon.hasAbility('shedskin') || !pokemon.status) return;
			this.add('-activate', pokemon, 'ability: Shed Skin');
			pokemon.cureStatus();
			this.add('-message', `${pokemon.name}'s scaled sheen glimmers brightly!`);
			this.heal(pokemon.baseMaxhp / 4, pokemon, pokemon, pokemon.getAbility());
			this.boost({ spe: 1, spa: 1, def: -1, spd: -1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onSeed(pokemon) {
			pokemon.addVolatile('flashfire');
		},
	},
	flowergarden1: {
		name: "Flower Garden 1",
		seed: 'syntheticseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Grass',
		introMessage: "Seeds line the field.",
		naturePower: 'growth',
		secretPower: { chance: 30, self: { boosts: { evasion: 1 } } },
		fieldChange: {
			flowergarden2: [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
		},
		changeMessage: {
			"The garden grew a little!": [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
		},
		keepBackup: [
			'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain', 'watersport',
			'bloomdoom',
		],
		...FLOWER_GARDEN,
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	flowergarden2: {
		name: "Flower Garden 2",
		seed: 'syntheticseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Grass',
		introMessage: "Seeds line the field.",
		naturePower: 'growth',
		secretPower: { chance: 30, self: { boosts: { evasion: 1 } } },
		damageMods: { 1.5: ['cut'] },
		moveMessages: { "{1} was cut down to size!": ['cut'] },
		typeBoosts: { 1.1: ['Grass'] },
		typeMessages: { "The garden's power boosted the attack!": ['Grass'] },
		fieldChange: {
			flowergarden3: [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
			flowergarden1: ['cut', 'xscissor', 'aciddownpour', 'breakingswipe'],
		},
		changeMessage: {
			"The garden was cut down a bit!": ['cut', 'xscissor', 'breakingswipe'],
			"The garden grew a little!": [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
			"The acid melted the bloom!": ['aciddownpour'],
		},
		...FLOWER_GARDEN,
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	flowergarden3: {
		name: "Flower Garden 3",
		seed: 'syntheticseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Grass',
		introMessage: "Seeds line the field.",
		naturePower: 'growth',
		secretPower: { chance: 30, self: { boosts: { def: 1, spd: 1, evasion: 1 } } },
		damageMods: {
			1.5: ['cut'],
			1.2: ['petalblizzard', 'petaldance', 'fleurcannon', 'springtidestorm', 'flowertrick'],
		},
		accuracyMods: { 85: ['sleeppowder', 'stunspore', 'poisonpowder'] },
		moveMessages: {
			"{1} was cut down to size!": ['cut'],
			"The fresh scent of flowers boosted the attack!": [
				'petalblizzard', 'petaldance', 'fleurcannon', 'springtidestorm', 'flowertrick',
			],
		},
		typeBoosts: { 1.5: ['Fire', 'Bug'], 1.3: ['Grass'] },
		typeMessages: {
			"The budding flowers boosted the attack!": ['Grass'],
			"The attack infested the garden!": ['Bug'],
			"The nearby flowers caught flame!": ['Fire'],
		},
		fieldChange: {
			flowergarden4: [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
			flowergarden2: ['cut', 'xscissor', 'breakingswipe'],
			flowergarden1: [
				'aciddownpour', 'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge',
				'mindblown', 'infernooverdrive', 'burningjealousy',
			],
		},
		changeMessage: {
			"The garden caught fire!": [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'infernooverdrive', 'burningjealousy',
			],
			"The garden was cut down a bit!": ['cut', 'xscissor', 'breakingswipe'],
			"The garden grew a little!": [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
			"The acid melted the bloom!": ['aciddownpour'],
		},
		...FLOWER_GARDEN,
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	flowergarden4: {
		name: "Flower Garden 4",
		seed: 'syntheticseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Grass',
		introMessage: "Seeds line the field.",
		naturePower: 'growth',
		secretPower: { chance: 30, self: { boosts: { def: 1, spd: 1, evasion: 1 } } },
		damageMods: { 1.5: ['cut', 'petalblizzard', 'petaldance', 'fleurcannon', 'springtidestorm', 'flowertrick'] },
		accuracyMods: { 85: ['sleeppowder', 'stunspore', 'poisonpowder'] },
		moveMessages: {
			"{1} was cut down to size!": ['cut'],
			"The vibrant scent of flowers boosted the attack!": [
				'petalblizzard', 'petaldance', 'fleurcannon', 'springtidestorm', 'flowertrick',
			],
		},
		typeBoosts: { 2: ['Bug'], 1.5: ['Fire', 'Grass'] },
		typeMessages: {
			"The blooming flowers boosted the attack!": ['Grass'],
			"The attack infested the flowers!": ['Bug'],
			"The nearby flowers caught flame!": ['Fire'],
		},
		fieldChange: {
			flowergarden5: [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
			flowergarden3: ['cut', 'xscissor', 'breakingswipe'],
			flowergarden1: ['aciddownpour'],
			flowergarden2: [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'infernooverdrive', 'burningjealousy',
			],
		},
		changeMessage: {
			"The garden caught fire!": [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'infernooverdrive', 'burningjealousy',
			],
			"The garden was cut down a bit!": ['cut', 'xscissor', 'breakingswipe'],
			"The garden grew a little!": [
				'growth', 'flowershield', 'raindance', 'sunnyday', 'rototiller', 'ingrain', 'grassyterrain',
				'watersport', 'bloomdoom',
			],
			"The acid melted the bloom!": ['aciddownpour'],
		},
		...FLOWER_GARDEN,
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	flowergarden5: {
		name: "Flower Garden 5",
		seed: 'syntheticseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Grass',
		introMessage: "Seeds line the field.",
		naturePower: 'petalblizzard',
		secretPower: { chance: 30, self: { boosts: { def: 2, spd: 2, evasion: 2 } } },
		damageMods: { 1.5: ['cut', 'petalblizzard', 'petaldance', 'fleurcannon', 'springtidestorm', 'flowertrick'] },
		accuracyMods: { 85: ['sleeppowder', 'stunspore', 'poisonpowder'] },
		moveMessages: {
			"{1} was cut down to size!": ['cut'],
			"The vibrant scent of flowers boosted the attack!": [
				'petalblizzard', 'petaldance', 'fleurcannon', 'springtidestorm', 'flowertrick',
			],
		},
		typeBoosts: { 2: ['Grass', 'Bug'], 1.5: ['Fire'] },
		typeMessages: {
			"The thriving flowers boosted the attack!": ['Grass'],
			"The attack infested the flowers!": ['Bug'],
			"The nearby flowers caught flame!": ['Fire'],
		},
		fieldChange: {
			flowergarden4: ['cut', 'xscissor', 'breakingswipe'],
			flowergarden1: ['aciddownpour'],
			flowergarden3: [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'infernooverdrive', 'burningjealousy',
			],
		},
		changeMessage: {
			"The garden caught fire!": [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'infernooverdrive', 'burningjealousy',
			],
			"The garden was cut down a bit!": ['cut', 'xscissor', 'breakingswipe'],
			"The acid melted the bloom!": ['aciddownpour'],
		},
		...FLOWER_GARDEN,
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	starlightarena: {
		name: "Starlight Arena",
		seed: 'magicalseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Dark',
		introMessage: "Starlight fills the battlefield.",
		naturePower: 'moonblast',
		secretPower: { chance: 30, boosts: { spd: -1 } },
		damageMods: {
			2: [
				'dracometeor', 'meteormash', 'cometpunch', 'spacialrend', 'swift', 'hyperspacehole', 'hyperspacefury',
				'moongeistbeam', 'sunsteelstrike', 'meteorassault', 'blackholeeclipse', 'searingsunrazesmash',
				'menacingmoonrazemaelstrom', 'lightthatburnsthesky', 'meteorbeam', 'tachyoncutter', 'terastarstorm',
			],
			4: ['doomdesire', 'doomdummy'],
			1.5: [
				'aurorabeam', 'signalbeam', 'flashcannon', 'lusterpurge', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam',
				'technoblast', 'solarbeam', 'photongeyser', 'moonblast', 'prismaticlaser', 'nightslash', 'nightdaze',
				'luminacrash', 'bloodmoon',
			],
		},
		moveMessages: {
			"Starlight surged through the attack!": [
				'aurorabeam', 'signalbeam', 'flashcannon', 'lusterpurge', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam',
				'technoblast', 'solarbeam', 'photongeyser', 'prismaticlaser', 'lightthatburnsthesky', 'luminacrash',
			],
			"Lunar energy surged through the attack!": ['moonblast', 'nightslash', 'nightdaze', 'bloodmoon'],
			"The astral energy boosted the attack!": [
				'dracometeor', 'meteormash', 'cometpunch', 'spacialrend', 'swift', 'hyperspacefury', 'moongeistbeam',
				'sunsteelstrike', 'meteorassault', 'blackholeeclipse', 'searingsunrazesmash',
				'menacingmoonrazemaelstrom', 'meteorbeam', 'terastarstorm', 'tachyoncutter',
			],
			"The astral vortex accelerated the attack!": ['hyperspacehole'],
			"A star came crashing down!": ['doomdummy'],
		},
		typeMods: { Fire: ['doomdummy'], Fairy: ['solarbeam', 'solarblade'] },
		typeAddOns: { Fairy: ['Dark'] },
		typeBoosts: { 1.5: ['Dark', 'Psychic'], 1.3: ['Fairy'] },
		typeMessages: {
			"Starlight supercharged the attack!": ['Fairy'],
			"The night sky boosted the attack!": ['Dark'],
			"The astral energy boosted the attack!": ['Psychic'],
		},
		fieldChange: { none: ['lightthatburnsthesky'] },
		changeMessage: { "The cosmic light was consumed!": ['lightthatburnsthesky'] },
		weatherBlocksBoosts: true,
		onEntry(pokemon) {
			if (pokemon.hasAbility('illuminate')) {
				this.add('-message', `${pokemon.name} flared up with starlight!`);
				this.boost({ spa: 2 }, pokemon, pokemon, pokemon.getAbility());
				for (const ally of pokemon.adjacentAllies()) {
					if (!ally.hasAbility('mirrorarmor')) continue;
					ally.addVolatile('spotlight');
					this.add('-message', `${pokemon.name}'s dazzling shine put a spotlight on its partner!`);
				}
			}
			for (const [id, boosts] of [['healingwish', { atk: 1, spa: 1 }], ['lunardance', { atk: 1, spa: 1 }]] as const) {
				if (!this.effectState[`${id}${pokemon.side.id}${pokemon.position}`]) continue;
				delete this.effectState[`${id}${pokemon.side.id}${pokemon.position}`];
				pokemon.side.removeSlotCondition(pokemon, id);
				this.boost(boosts, pokemon, pokemon);
				this.add('-message', id === 'healingwish' ? `The healing wish came true for ${pokemon.name}!` :
					`${pokemon.name} became cloaked in mystical moonlight!`);
			}
		},
		onPseudoWeatherChange(target, source, status) {
			if (['trickroom', 'magicroom', 'wonderroom'].includes(status.id) && this.field.pseudoWeather[status.id]) {
				this.field.pseudoWeather[status.id].duration = 8;
			}
		},
		onTryMove(source, target, move) {
			if (move.priority <= 0.1 || move.target === 'foeSide' || move.ignoreAbility ||
				(move.target === 'all' && !['perishsong', 'flowershield', 'rototiller'].includes(move.id))) {
				return;
			}
			const holder = source.foes().find(foe => foe.hasAbility('mirrorarmor'));
			if (!holder) return;
			this.attrLastMove('[still]');
			this.add('cant', holder, 'ability: Mirror Armor', move, `[of] ${source}`);
			return false;
		},
		onModifyDef(def, target) {
			if (target.hasAbility('marvelscale') && !target.status) this.chainModify(1.5);
		},
		onModifyAtk(atk, source) {
			for (const ally of source.alliesAndSelf()) {
				if (ally.hasAbility('victorystar')) this.chainModify(1.5);
			}
		},
		onModifySpA(spa, source) {
			for (const ally of source.alliesAndSelf()) {
				if (ally.hasAbility('victorystar')) this.chainModify(1.5);
			}
		},
		onModifyDamage(damage, source, target, move) {
			if (target.hasAbility('shadowshield') && target.getMoveHitData(move).typeMod > 0) return this.chainModify(0.75);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'cosmicpower')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'flash')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, 'meteorassault')) delete move.self;
			if (this.dex.countsAs('Moves', move.id, 'moonlight')) {
				move.onHit = function (pokemon) {
					if (!this.heal(this.modify(pokemon.maxhp, 0.75))) {
						this.add('-fail', pokemon, 'heal');
						return this.NOT_FAIL;
					}
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'lunarblessing')) {
				move.onHit = function (pokemon) {
					const success = !!this.heal(this.modify(pokemon.maxhp, 0.33));
					return pokemon.cureStatus() || success;
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['geomancy', 'meteorbeam'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onHit(target, source, move) {
			const wish = source.side.slotConditions[source.position]?.['wish'];
			if (this.dex.countsAs('Moves', move.id, 'wish') && wish?.startingTurn === this.getOverflowedTurnCount()) {
				wish.hp = source.maxhp * 0.75;
			}
		},
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn !== move.id) return;
			for (const id of ['healingwish', 'lunardance']) {
				if (this.dex.countsAs('Moves', move.id, id)) this.effectState[`${id}${source.side.id}${source.position}`] = true;
			}
		},
		onSeed(pokemon) {
			if (pokemon.side.addSlotCondition(pokemon, 'wish', pokemon) && !this.turn) this.log.pop();
			pokemon.side.slotConditions[pokemon.position]['wish'].hp = Math.floor((pokemon.maxhp + 1) * 0.75);
			pokemon.side.slotConditions[pokemon.position]['wish'].startingTurn = Math.max(this.turn - 1, 0);
		},
	},
	newworld: {
		name: "New World",
		seed: 'magicalseed',
		seedBoosts: { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
		mimicry: 'Dark',
		returnMessage: "The world broke apart again!",
		introMessage: "From darkness, from stardust, From memories of eons past and visions yet to come...",
		naturePower: 'spacialrend',
		secretPower: { chance: 30, boosts: { atk: -1, def: -1, spa: -1, spd: -1, spe: -1 } },
		damageMods: {
			0: ['fissure'],
			2: [
				'vacuumwave', 'dracometeor', 'meteormash', 'moonblast', 'cometpunch', 'swift', 'hyperspacehole',
				'spacialrend', 'hyperspacefury', 'ancientpower', 'futuresight', 'futuredummy', 'blackholeeclipse',
				'lightthatburnsthesky', 'eternabeam', 'meteorbeam', 'bloodmoon', 'terastarstorm', 'tachyoncutter',
			],
			4: ['doomdesire', 'doomdummy'],
			1.5: [
				'aurorabeam', 'signalbeam', 'flashcannon', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam', 'photongeyser',
				'psystrike', 'aeroblast', 'sacredfire', 'mistball', 'lusterpurge', 'originpulse', 'precipiceblades',
				'dragonascent', 'psychoboost', 'roaroftime', 'magmastorm', 'crushgrip', 'judgment', 'seedflare',
				'shadowforce', 'searingshot', 'vcreate', 'secretsword', 'sacredsword', 'relicsong', 'fusionbolt',
				'fusionflare', 'iceburn', 'freezeshock', 'boltstrike', 'blueflare', 'glaciate', 'technoblast',
				'oblivionwing', 'landswrath', 'thousandarrows', 'thousandwaves', 'diamondstorm', 'steameruption',
				'coreenforcer', 'fleurcannon', 'prismaticlaser', 'sunsteelstrike', 'spectralthief', 'moongeistbeam',
				'multiattack', 'mindblown', 'plasmafists', 'earthpower', 'powergem', 'eruption', 'continentalcrush',
				'genesissupernova', 'soulstealing7starstrike', 'searingsunrazesmash', 'menacingmoonrazemaelstrom',
				'doubleironbash', 'dynamaxcannon', 'behemothblade', 'behemothbash', 'wickedblow', 'surgingstrikes',
				'thundercage', 'dragonenergy', 'freezingglare', 'fierywrath', 'thunderouskick', 'glaciallance',
				'astralbarrage', 'springtidestorm', 'wildboltstorm', 'bleakwindstorm', 'sandsearstorm', 'mysticalpower',
				'luminacrash', 'collisioncourse', 'electrodrift', 'hydrosteam', 'thunderclap', 'psyblade',
				'mightycleave', 'ivycudgel', 'malignantchain',
			],
			0.25: ['earthquake', 'magnitude', 'bulldoze'],
		},
		accuracyMods: { 100: ['darkvoid'] },
		moveMessages: {
			"The light shone through the infinite darkness!": [
				'aurorabeam', 'signalbeam', 'flashcannon', 'dazzlinggleam', 'mirrorshot', 'mirrorbeam', 'photongeyser',
				'lightthatburnsthesky',
			],
			"The ethereal energy strengthened the attack!": [
				'psystrike', 'aeroblast', 'sacredfire', 'mistball', 'lusterpurge', 'originpulse', 'precipiceblades',
				'dragonascent', 'psychoboost', 'roaroftime', 'magmastorm', 'crushgrip', 'judgment', 'seedflare',
				'shadowforce', 'searingshot', 'vcreate', 'secretsword', 'sacredsword', 'relicsong', 'fusionbolt',
				'fusionflare', 'iceburn', 'freezeshock', 'boltstrike', 'blueflare', 'glaciate', 'technoblast',
				'oblivionwing', 'landswrath', 'thousandarrows', 'thousandwaves', 'diamondstorm', 'steameruption',
				'coreenforcer', 'fleurcannon', 'prismaticlaser', 'sunsteelstrike', 'spectralthief', 'moongeistbeam',
				'multiattack', 'mindblown', 'plasmafists', 'genesissupernova', 'soulstealing7starstrike',
				'searingsunrazesmash', 'menacingmoonrazemaelstrom', 'doubleironbash', 'dynamaxcannon', 'behemothblade',
				'behemothbash', 'wickedblow', 'surgingstrikes', 'thundercage', 'dragonenergy', 'freezingglare',
				'fierywrath', 'thunderouskick', 'glaciallance', 'astralbarrage', 'springtidestorm', 'wildboltstorm',
				'bleakwindstorm', 'sandsearstorm', 'mysticalpower', 'luminacrash', 'collisioncourse', 'electrodrift',
				'hydrosteam', 'thunderclap', 'psyblade', 'mightycleave', 'ivycudgel',
			],
			"The germinal matter amassed in the attack!": ['earthpower', 'powergem', 'eruption', 'continentalcrush'],
			"The astral energy boosted the attack!": [
				'vacuumwave', 'dracometeor', 'meteormash', 'moonblast', 'cometpunch', 'swift', 'hyperspacehole',
				'spacialrend', 'hyperspacefury', 'ancientpower', 'futuredummy', 'eternabeam', 'meteorbeam', 'bloodmoon',
				'terastarstorm', 'tachyoncutter',
			],
			"A star came crashing down on {1}!": ['doomdummy'],
			"{1} was swallowed up by the void!": ['blackholeeclipse'],
			"The unformed land diffused the attack...": ['earthquake', 'magnitude', 'bulldoze', 'fissure'],
		},
		typeMods: { Fire: ['doomdummy'] },
		typeBoosts: { 1.5: ['Dark'] },
		typeMessages: { "Infinity boosted the attack!": ['Dark'] },
		fieldChange: { starlightarena: ['geomancy', 'terastarstorm'] },
		changeMessage: {
			"The world was regenerated!": ['geomancy'],
			"Starlight amassed into a solid surface!": ['terastarstorm'],
		},
		keepBackup: ['terastarstorm'],
		statusShields: ['burningbulwark'],
		fixedMessage: "The terrain had no solid ground to attach...",
		onFieldStart() {
			if (!this.field.weather) return;
			this.add('-message', "The weather disappeared into space!");
			this.field.clearWeather();
		},
		onSetWeather() {
			this.add('-message', "The weather drifted off into space...");
			return false;
		},
		onFieldEnd() {
			for (const pokemon of this.getAllActive()) {
				for (const id of ['protosynthesis', 'quarkdrive']) {
					if (pokemon.volatiles[id]?.newWorld) pokemon.removeVolatile(id);
				}
			}
		},
		onPseudoWeatherChange(target, source, status) {
			if (['trickroom', 'magicroom', 'wonderroom'].includes(status.id) && this.field.pseudoWeather[status.id]) {
				this.field.pseudoWeather[status.id].duration = 8;
			}
			if (status.id !== 'gravity' || !this.field.pseudoWeather['gravity']) return;
			this.add('-message', "The world's matter reformed!");
			this.field.pseudoWeather['rejuvenationfields'].temp = this.field.pseudoWeather['gravity'].duration;
			this.field.addPseudoWeather('starlightarena', source);
		},
		onEntry(pokemon) {
			for (const id of ['protosynthesis', 'quarkdrive']) {
				if (!pokemon.hasAbility(id) || pokemon.volatiles[id]) continue;
				pokemon.addVolatile(id);
				if (pokemon.volatiles[id]) Object.assign(pokemon.volatiles[id], { fromBooster: true, newWorld: true });
			}
		},
		onMimicry() {
			return this.sample(this.dex.types.names().filter(type => type !== 'Stellar'));
		},
		onResidual(pokemon) {
			this.runEvent('TerrainChange', pokemon);
			if (!pokemon.hasAbility(['multitype', 'rkssystem'])) return;
			const type = this.sample(this.dex.types.names().filter(name => name !== 'Stellar'));
			if (pokemon.getTypes().join() !== type && pokemon.setType(type)) this.add('-start', pokemon, 'typechange', type);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.isGrounded()) return this.chainModify(0.75);
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('orichalcumpulse') && !['sunnyday', 'desolateland'].includes(source.effectiveWeather())) {
				this.chainModify([5461, 4096]);
			}
			if (!source.hasAbility('tabletsofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('tabletsofruin'))) {
				this.chainModify(8, 9);
			}
		},
		onModifySpA(spa, source) {
			if (source.hasAbility('hadronengine') && !this.field.isTerrain('electricterrain')) this.chainModify([5461, 4096]);
			if (!source.hasAbility('vesselofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('vesselofruin'))) {
				this.chainModify(8, 9);
			}
		},
		onModifyDef(def, target) {
			if (!target.isGrounded()) this.chainModify(0.9);
			if (!target.hasAbility('swordofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('swordofruin'))) {
				this.chainModify(8, 9);
			}
		},
		onModifySpD(spd, target) {
			if (!target.isGrounded()) this.chainModify(0.9);
			if (!target.hasAbility('beadsofruin') && this.getAllActive().some(pokemon => pokemon.hasAbility('beadsofruin'))) {
				this.chainModify(8, 9);
			}
		},
		onBasePower(basePower, source) {
			for (const ally of source.alliesAndSelf()) {
				if (ally.hasAbility('victorystar')) this.chainModify(1.5);
			}
		},
		onModifyDamage(damage, source, target, move) {
			if (target.hasAbility('shadowshield') && target.getMoveHitData(move).typeMod > 0) return this.chainModify(0.75);
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, 'terrainpulse') && this.field.isTerrain('')) {
				move.type = this.sample(this.dex.types.names().filter(type => type !== 'Stellar'));
			}
		},
		onModifyMovePriority: -1,
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'cosmicpower')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'flash')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'camouflage')) {
				move.onHit = function (target) {
					const type = this.sample(this.dex.types.names().filter(name => name !== 'Stellar'));
					if (target.getTypes().join() === type || !target.setType(type)) return false;
					this.add('-start', target, 'typechange', type);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'takeheart')) {
				move.onHit = function (pokemon) {
					const success = !!this.boost({ spa: 2, spd: 2 });
					return pokemon.cureStatus() || success;
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'moonlight')) {
				move.onHit = function (pokemon) {
					if (!this.heal(this.modify(pokemon.maxhp, 0.75))) {
						this.add('-fail', pokemon, 'heal');
						return this.NOT_FAIL;
					}
				};
			}
			if (this.dex.countsAs('Moves', move.id, ['junglehealing', 'lunarblessing'])) {
				move.onHit = function (pokemon) {
					const success = !!this.heal(this.modify(pokemon.maxhp, 0.33));
					return pokemon.cureStatus() || success;
				};
			}
			if (this.dex.countsAs('Moves', move.id, ['naturesmadness', 'ruination'])) {
				move.damageCallback = function (pokemon, target) {
					return this.clampIntRange(Math.floor(target.maxhp / 2), 1);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'guardianofalola')) {
				move.damageCallback = function (pokemon, target) {
					const hp75 = Math.floor(target.maxhp * 3 / 4);
					if (PROTECTS.some(id => target.volatiles[id]) || target.side.getSideCondition('matblock')) {
						this.add('-zbroken', target);
						return this.clampIntRange(Math.ceil(hp75 / 4 - 0.5), 1);
					}
					return this.clampIntRange(hp75, 1);
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'meteorbeam')) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn !== move.id) return;
			if (this.dex.countsAs('Moves', move.id, 'lunardance')) {
				this.effectState[`lunardance${source.side.id}${source.position}`] = true;
			}
			if (this.dex.countsAs('Moves', move.id, 'heartswap') && source.hp && target?.hp && !target.volatiles['substitute']) {
				const averagehp = Math.floor((target.hp + source.hp) / 2) || 1;
				target.sethp(Math.min(averagehp, target.maxhp));
				this.add('-sethp', target, target.getHealth, '[from] move: Heart Swap', '[silent]');
				source.sethp(Math.min(averagehp, source.maxhp));
				this.add('-sethp', source, source.getHealth, '[from] move: Heart Swap');
			}
		},
		onSwitchInPriority: -3,
		onSwitchIn(pokemon) {
			if (!this.effectState[`lunardance${pokemon.side.id}${pokemon.position}`]) return;
			delete this.effectState[`lunardance${pokemon.side.id}${pokemon.position}`];
			pokemon.side.removeSlotCondition(pokemon, 'lunardance');
			this.boost({ atk: 1, def: 1, spa: 1, spd: 1, spe: 1 }, pokemon, pokemon);
			this.add('-message', `${pokemon.name} became cloaked in mystical moonlight!`);
		},
		onSeed(pokemon) {
			pokemon.addVolatile('mustrecharge');
		},
	},
	inversefield: {
		name: "Inverse Field",
		seed: 'magicalseed',
		mimicry: 'Normal',
		introMessage: "!trats elttaB",
		naturePower: 'trickroom',
		secretPower: { chance: 30, volatileStatus: 'confusion' },
		onNegateImmunity: false,
		onEffectivenessPriority: 1,
		onEffectiveness(typeMod, target, type, move) {
			if (move && this.dex.countsAs('Moves', move.id, 'freezedry') && type === 'Water') return;
			if (move && this.dex.getImmunity(move, type) === false) return 1;
			return -typeMod;
		},
		onSeed(pokemon) {
			if (pokemon.setType('Normal')) this.add('-start', pokemon, 'typechange', 'Normal');
			if (!pokemon.getAbility().flags['cantsuppress']) pokemon.setAbility('normalize');
		},
	},
	psychicterrainfield: {
		name: "Psychic Terrain Field",
		seed: 'magicalseed',
		seedBoosts: { spa: 2 },
		mimicry: 'Psychic',
		introMessage: "The field became mysterious!",
		naturePower: 'psychic',
		secretPower: { chance: 30, volatileStatus: 'confusion' },
		damageMods: {
			1.5: [
				'secretpower', 'hiddenpower', 'hex', 'magicalleaf', 'mysticalfire', 'moonblast', 'aurasphere',
				'focusblast', 'mindblown',
			],
		},
		accuracyMods: { 90: ['hypnosis'] },
		moveMessages: {
			"The psychic energy strengthened the attack!": [
				'secretpower', 'hiddenpower', 'hex', 'magicalleaf', 'mysticalfire', 'moonblast', 'aurasphere',
				'focusblast', 'mindblown',
			],
		},
		typeBoosts: { 1.5: ['Psychic'] },
		typeMessages: { "The Psychic Terrain strengthened the attack!": ['Psychic'] },
		typeConditions: { grounded: ['Psychic'] },
		terrain: 'psychicterrain',
		endMessage: "The psychic energy disappeared from the battlefield.",
		overlay: {
			damageMods: {
				1.5: [
					'secretpower', 'hiddenpower', 'hex', 'magicalleaf', 'mysticalfire', 'moonblast', 'aurasphere',
					'focusblast', 'mindblown',
				],
			},
			moveMessages: {
				"The psychic energy strengthened the attack!": [
					'secretpower', 'hiddenpower', 'hex', 'magicalleaf', 'mysticalfire', 'moonblast', 'aurasphere',
					'focusblast', 'mindblown',
				],
			},
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility(['anticipation', 'forewarn'])) this.boost({ spa: 2 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('mindseye')) this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
		},
		onPseudoWeatherChange(target, source, status) {
			if (['trickroom', 'magicroom', 'wonderroom', 'gravity'].includes(status.id) && this.field.pseudoWeather[status.id]) {
				this.field.pseudoWeather[status.id].duration = 8;
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.allies().some(ally => ally.hasAbility('powerspot'))) this.chainModify(15, 13);
			if (move.type === 'Psychic' && source.isGrounded() && !source.isSemiInvulnerable() &&
				this.field.isTerrain('psychicterrain')) {
				this.chainModify([4096, 5325]);
			}
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('telepathy')) return this.chainModify(2);
		},
		onModifyAccuracy(accuracy, target, source, move) {
			if (move.category === 'Status' && typeof accuracy === 'number' && target.hasAbility('magician') &&
				!move.ignoreAbility) {
				return 50;
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'calmmind')) move.boosts = { spa: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'cosmicpower')) move.boosts = { def: 2, spd: 2 };
			if (this.dex.countsAs('Moves', move.id, 'nastyplot')) move.boosts = { spa: 3 };
			if (this.dex.countsAs('Moves', move.id, 'meditate')) move.boosts = { atk: 2, spa: 2 };
			if (this.dex.countsAs('Moves', move.id, 'kinesis')) {
				move.boosts = { accuracy: -2 };
				move.self = { boosts: { atk: 2, spa: 2 } };
			}
			if (this.dex.countsAs('Moves', move.id, 'mysticalpower')) {
				move.secondaries = [{ chance: 100, self: { boosts: { spa: 2 } } }];
			}
			if (this.dex.countsAs('Moves', move.id, 'esperwing')) {
				move.secondaries = [{ chance: 100, self: { boosts: { spe: 2 } } }];
			}
			if (this.dex.countsAs('Moves', move.id, 'psyshieldbash')) {
				move.secondaries = [{ chance: 100, self: { boosts: { def: 1, spd: 1 } } }];
			}
		},
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn !== move.id || !source.hp) return;
			if (this.dex.countsAs('Moves', move.id, ['mindreader', 'miracleeye', 'psychup'])) {
				this.boost({ spa: 2 }, source, source, move);
			}
			if (this.dex.countsAs('Moves', move.id, 'telekinesis') && target?.hp) {
				this.boost({ def: -2, spd: -2 }, target, source, move);
			}
		},
		onSuppressAbility(suppressed, pokemon) {
			if (pokemon.ability === 'zenmode' && pokemon.baseSpecies.name === 'Darmanitan') return true;
		},
		onUpdate(pokemon) {
			if (pokemon.baseSpecies.name !== 'Darmanitan' || pokemon.transformed) return;
			const zen = pokemon.ability === 'zenmode' && !pokemon.volatiles['gastroacid'];
			if (zen !== (pokemon.species.forme === 'Zen')) pokemon.formeChange(zen ? 'Darmanitan-Zen' : 'Darmanitan');
		},
		onSeed(pokemon) {
			pokemon.addVolatile('confusion');
		},
	},
	dimensionalfield: {
		name: "Dimensional Field",
		seed: 'magicalseed',
		seedBoosts: { def: 1 },
		mimicry: 'Dark',
		introMessage: "Darkness radiates.",
		naturePower: 'darkpulse',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			0: ['teatime', 'luckychant'],
			2: ['blackholeeclipse'],
			1.5: [
				'hyperspacefury', 'hyperspacehole', 'spacialrend', 'roaroftime', 'eternabeam', 'dynamaxcannon',
				'shadowforce', 'bitterblade', 'outrage', 'thrash', 'stompingtantrum', 'lashout', 'freezingglare',
				'fierywrath', 'ragingfury', 'bittermalice', 'temperflare', 'thunderouskick',
			],
			1.2: ['darkpulse', 'nightdaze'],
		},
		accuracyMods: { 0: ['darkvoid', 'darkpulse', 'nightdaze'] },
		moveMessages: {
			"The attack has been corrupted!": [
				'hyperspacefury', 'hyperspacehole', 'spacialrend', 'roaroftime', 'eternabeam', 'dynamaxcannon',
				'shadowforce', 'darkpulse', 'nightdaze',
			],
			"The rage continues!": [
				'outrage', 'thrash', 'stompingtantrum', 'lashout', 'freezingglare', 'fierywrath', 'ragingfury',
				'thunderouskick', 'bitterblade', 'bittermalice',
			],
			"But it failed.": ['teatime', 'luckychant'],
		},
		typeBoosts: { 1.5: ['Dark', 'Shadow'], 1.3: ['Ghost'], 0.5: ['Fairy'] },
		typeMessages: {
			"The darkness is here!": ['Dark'],
			"The shadow is strengthened!": ['Shadow'],
			"The evil aura powered up the attack!": ['Ghost'],
			"The evil aura depleted the attack!": ['Fairy'],
		},
		fieldChange: {
			frozendimensionalfield: ['blizzard', 'sheercold', 'iceburn', 'freezeshock', 'glaciate', 'coldtruth'],
			infernalfield: ['precipiceblades'],
			none: ['purify', 'seedflare'],
		},
		changeMessage: {
			"The dimension froze up!": ['blizzard', 'sheercold', 'iceburn', 'freezeshock', 'glaciate', 'coldtruth'],
			"The field went up in flames!": ['precipiceblades'],
			"The dimension was purified!": ['purify', 'seedflare'],
		},
		changeCounter: { frozendimensionalfield: 2 },
		counterIncreases: { 1: ['blizzard', 'sheercold', 'coldtruth'], 2: ['iceburn', 'freezeshock', 'glaciate'] },
		counterMessages: { "A frightening chill goes down your spine...": ['blizzard', 'sheercold', 'coldtruth'] },
		statusShields: ['obstruct'],
		onEntry(pokemon) {
			if (pokemon.hasAbility('rattled')) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('berserk')) this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('angershell')) {
				this.boost({ atk: 1, spa: 1, spe: 1, def: -1, spd: -1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['justified', 'angerpoint'])) this.boost({ atk: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('pressure')) {
				this.add('-message', `${pokemon.name} is exerting its pressure!`);
				for (const foe of pokemon.foes()) this.boost({ def: -1, spd: -1 }, foe, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['unnerve', 'asoneglastrier', 'asonespectrier'])) {
				for (const foe of pokemon.foes()) this.boost({ spe: -1 }, foe, pokemon, pokemon.getAbility());
			}
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, 'rage')) move.type = 'Dark';
		},
		onModifyPriority(priority, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'quash')) return priority + 1;
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['phantomforce', 'shadowforce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
			if (this.dex.countsAs('Moves', move.id, ['dig', 'dive', 'fly', 'bounce', 'skydrop'])) {
				this.damage(pokemon.baseMaxhp / 4, pokemon, pokemon);
			}
		},
		onTrapPokemon(pokemon) {
			if (pokemon.volatiles['embargo']) pokemon.tryTrap();
			if (pokemon.hasType('Ghost') && !pokemon.hasAbility('shadowtag') &&
				pokemon.foes().some(foe => foe.hasAbility('shadowtag') && foe.isAdjacent(pokemon))) {
				pokemon.trapped = true;
			}
		},
		onEffectiveness(typeMod, target, type, move) {
			if (target?.hasItem('souldew') && ['Latias', 'Latios'].includes(target.baseSpecies.baseSpecies) &&
				['Ghost', 'Dark'].includes(move.type)) {
				return type === target.getTypes()[0] ? -1 : 0;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (this.dex.countsAs('Moves', move.id, ['ruination', 'oblivionwing'])) target.trySetStatus('ptr', source);
			if (target.hasAbility('perishbody') && this.checkMoveMakesContact(move, source, target) && source.hp &&
				!source.volatiles['trapped']) {
				source.addVolatile('trapped', target, target.getAbility(), 'trapper');
				this.add('-message', `${source.name} can no longer escape!`);
			}
		},
		onAfterMoveSecondarySelf(source, target, move) {
			if (source.hasAbility('darkaura') && move.totalDamage && source.hp) {
				this.heal(move.totalDamage / 4, source, source, source.getAbility());
				this.add('-message', `${source.name} restored a little HP using its Dark Aura!`);
			}
		},
		onPseudoWeatherChange(target, source, status) {
			if (['trickroom', 'magicroom', 'wonderroom', 'gravity'].includes(status.id) && this.field.pseudoWeather[status.id]) {
				this.field.pseudoWeather[status.id].duration = this.random(3, 9);
			}
		},
		onWeatherChange(target) {
			if (this.effectState.flooded && !this.field.isWeather('primordialsea')) {
				const rule = this.dex.conditions.get('rejuvenationfields');
				this.singleEvent('BreakField', rule, this.field.pseudoWeather[rule.id], target);
				return;
			}
			if (!this.field.weatherState.duration || this.effectState.weather === this.field.weatherState) return;
			this.effectState.weather = this.field.weatherState;
			this.field.weatherState.duration = this.random(3, 9);
		},
		onTerrainChange() {
			if (!this.field.terrainState.duration || this.effectState.terrain === this.field.terrainState) return;
			this.effectState.terrain = this.field.terrainState;
			this.field.terrainState.duration = this.random(3, 9);
		},
		onModifyDef(def, target) {
			if (target.hasType('Ghost')) return this.chainModify(1.5);
		},
		onModifySpD(spd, target) {
			if (target.hasType('Ghost')) return this.chainModify(1.5);
		},
		onModifyDamage(damage, source, target, move) {
			if (target.hasAbility('shadowshield') && target.hp < target.maxhp && !move.ignoreAbility) return this.chainModify(0.5);
		},
		onDeductPP(target, source) {
			if (target.hasAbility('pressure') && !target.isAlly(source)) return 2;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id !== 'beastboost') return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'rage')) {
				move.basePower = 60;
				move.self = { boosts: { atk: 1 } };
			}
			if (this.dex.countsAs('Moves', move.id, 'dragonrage')) move.damage = 140;
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.volatiles['healblock'] && !pokemon.hasAbility('magicguard')) {
				this.add('-message', `${pokemon.name}'s Heal Block is draining its health!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
			if ((pokemon.status === 'slp' || pokemon.hasAbility('comatose')) && !pokemon.hasAbility('magicguard')) {
				this.add('-message', `${pokemon.name}'s dream is corrupted by the dimension!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
			if (pokemon.hp && pokemon.hasAbility('download')) {
				const type = this.sample(this.dex.types.names().filter(name => name !== 'Stellar'));
				if (pokemon.setType(type)) this.add('-start', pokemon, 'typechange', type, '[from] ability: Download');
			}
		},
		onSeed(pokemon) {
			if (this.field.removePseudoWeather('trickroom')) return;
			this.field.addPseudoWeather('trickroom', pokemon);
			this.field.pseudoWeather['trickroom'].duration = 3 + this.random(6);
		},
	},
	frozendimensionalfield: {
		name: "Frozen Dimensional Field",
		seed: 'elementalseed',
		seedBoosts: { spe: 2 },
		mimicry: 'Ice',
		introMessage: "Hate and anger radiates.",
		naturePower: 'icebeam',
		secretPower: { chance: 30, status: 'frz' },
		damageMods: {
			0: [
				'magicroom', 'wonderroom', 'trickroom', 'gravity', 'courtchange', 'teatime', 'electricterrain',
				'grassyterrain', 'psychicterrain', 'mistyterrain',
			],
			1.5: [
				'ragingfury', 'thrash', 'outrage', 'stompingtantrum', 'rage', 'lashout', 'freezingglare', 'fierywrath',
				'roaroftime', 'blackholeeclipse', 'bitterblade', 'bittermalice',
			],
			1.2: [
				'surf', 'muddywater', 'waterpulse', 'hydropump', 'nightslash', 'darkpulse', 'hyperspacefury',
				'hyperspacehole',
			],
		},
		accuracyMods: { 100: ['darkvoid'] },
		moveMessages: {
			"The rage continues.": [
				'ragingfury', 'thrash', 'outrage', 'stompingtantrum', 'rage', 'lashout', 'freezingglare', 'fierywrath',
				'roaroftime',
			],
			"The ice warped the attack.": [
				'surf', 'muddywater', 'waterpulse', 'hydropump', 'nightslash', 'darkpulse', 'hyperspacefury',
				'hyperspacehole', 'bitterblade', 'bittermalice',
			],
			"The frozen dimension remains unchanged.": [
				'magicroom', 'wonderroom', 'trickroom', 'gravity', 'courtchange', 'electricterrain', 'grassyterrain',
				'psychicterrain', 'mistyterrain',
			],
			"But it failed.": ['teatime'],
		},
		typeMods: {
			Ice: [
				'surf', 'muddywater', 'waterpulse', 'hydropump', 'nightslash', 'darkpulse', 'bitterblade',
				'bittermalice',
			],
		},
		typeBoosts: { 1.5: ['Dark', 'Ice'], 1.3: ['Ghost'] },
		typeMessages: {
			"The darkness is here!": ['Dark'],
			"The dimension mutated the ice!": ['Ice'],
			"The evil aura powered up the attack!": ['Ghost'],
		},
		fieldChange: {
			dimensionalfield: [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'incinerate', 'infernooverdrive', 'burningjealousy', 'ragingfury',
			],
			icyfield: ['purify'],
		},
		changeMessage: {
			"The dimension thawed away!": [
				'heatwave', 'eruption', 'searingshot', 'flameburst', 'lavaplume', 'firepledge', 'mindblown',
				'incinerate', 'infernooverdrive', 'burningjealousy', 'ragingfury',
			],
			"The dimension was purified!": ['purify'],
		},
		changeCounter: { dimensionalfield: 2 },
		counterIncreases: {
			1: [
				'heatwave', 'searingshot', 'flameburst', 'firepledge', 'mindblown', 'incinerate', 'burningjealousy',
				'ragingfury',
			],
			2: ['infernooverdrive', 'eruption', 'lavaplume'],
		},
		counterMessages: {
			"The corrupted ice is starting to thaw...": [
				'heatwave', 'searingshot', 'flameburst', 'firepledge', 'mindblown', 'incinerate', 'burningjealousy',
				'ragingfury',
			],
		},
		fixedMessage: "The frozen dimension remains unchanged.",
		onFieldStart(field, source) {
			if (this.field.isWeather('snowscape')) this.field.setWeather('hail', source);
		},
		onSetWeather(target, source, weather) {
			if (weather.id !== 'snowscape') return;
			this.field.setWeather('hail', source);
			return false;
		},
		onWeatherChange() {
			if (this.field.isWeather('hail') && this.field.weatherState.duration === 5) this.field.weatherState.duration = 8;
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility('rattled')) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('berserk')) this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('angershell')) {
				this.boost({ atk: 1, spa: 1, spe: 1, def: -1, spd: -1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['justified', 'angerpoint'])) this.boost({ atk: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('pressure')) {
				this.add('-message', `${pokemon.name} is exerting its pressure!`);
				for (const foe of pokemon.foes()) this.boost({ def: -1, spd: -1 }, foe, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['unnerve', 'asoneglastrier', 'asonespectrier'])) {
				for (const foe of pokemon.foes()) this.boost({ spe: -1 }, foe, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('hungerswitch') && pokemon.species.id === 'morpeko') {
				pokemon.formeChange('Morpeko-Hangry', pokemon.getAbility());
			}
		},
		onModifyType(move) {
			if (this.dex.countsAs('Moves', move.id, 'rage')) move.type = 'Dark';
		},
		onModifyPriority(priority, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'quash')) return priority + 1;
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['freezeshock', 'iceburn', 'phantomforce', 'shadowforce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onTrapPokemon(pokemon) {
			if (pokemon.volatiles['embargo']) pokemon.tryTrap();
		},
		onEffectiveness(typeMod, target, type, move) {
			if (target?.hasItem('souldew') && ['Latias', 'Latios'].includes(target.baseSpecies.baseSpecies) &&
				['Ghost', 'Dark'].includes(move.type)) {
				return type === target.getTypes()[0] ? -1 : 0;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (this.dex.countsAs('Moves', move.id, ['ruination', 'oblivionwing'])) target.trySetStatus('ptr', source);
			if (target.hasAbility('perishbody') && this.checkMoveMakesContact(move, source, target) && source.hp &&
				!source.volatiles['trapped']) {
				source.addVolatile('trapped', target, target.getAbility(), 'trapper');
				this.add('-message', `${source.name} can no longer escape!`);
			}
		},
		onAfterMoveSecondarySelf(source, target, move) {
			if (source.hasAbility('darkaura') && move.totalDamage && source.hp) {
				this.heal(move.totalDamage / 4, source, source, source.getAbility());
				this.add('-message', `${source.name} restored a little HP using its Dark Aura!`);
			}
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.hasAbility('slushrush') && !this.field.isWeather(['hail', 'snowscape'])) return this.chainModify(2);
		},
		onModifyAccuracy(accuracy, target) {
			if (typeof accuracy === 'number' && target.hasAbility('snowcloak') && !this.suppressingAbility(target) &&
				!this.field.isWeather(['hail', 'snowscape'])) {
				return this.chainModify([3277, 4096]);
			}
		},
		onModifyDef(def, target) {
			if (target.hasType('Ghost')) this.chainModify(1.5);
			if (target.hasType('Ice')) this.chainModify(1.2);
			if (target.hasType('Fire')) this.chainModify(0.8);
		},
		onModifySpD(spd, target) {
			if (target.hasType('Ghost')) this.chainModify(1.5);
			if (target.hasType('Ice')) this.chainModify(1.2);
			if (target.hasType('Fire')) this.chainModify(0.8);
		},
		onModifyAtk(atk, source, target, move) {
			if (move.type !== 'Fire') return;
			if (source.hasAbility('blaze') && source.hp <= source.maxhp / 3) this.chainModify(2, 3);
			if (source.volatiles['flashfire']) this.chainModify(2, 3);
			if (target.hasItem('nevermeltice')) this.chainModify(0.66);
		},
		onModifySpA(spa, source, target, move) {
			if (source.hasAbility('solarpower') && ['sunnyday', 'desolateland'].includes(source.effectiveWeather())) {
				this.chainModify(2, 3);
			}
			if (move.type !== 'Fire') return;
			if (source.hasAbility('blaze') && source.hp <= source.maxhp / 3) this.chainModify(2, 3);
			if (source.volatiles['flashfire']) this.chainModify(2, 3);
			if (target.hasItem('nevermeltice')) this.chainModify(0.66);
		},
		onBasePower(basePower, source, target, move) {
			if (move.typeChangerBoosted?.id === 'refrigerate') this.chainModify(1.25);
			if (source.hasAbility('flareboost') && source.status === 'brn' && move.category === 'Special') this.chainModify(2, 3);
		},
		onSetStatus(status, target, source, effect) {
			if (effect?.id === 'flamebody') return false;
		},
		onChangeBoost(boost, target, source, effect) {
			if (!['beastboost', 'chillingneigh', 'asoneglastrier'].includes(effect?.id)) return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onDamagePriority: 1,
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'hail') return target.baseMaxhp / 8;
			if (effect?.id === 'solarpower') return false;
			if (effect?.effectType === 'Move' && effect.category === 'Special' && target.hasAbility('iceface') &&
				target.species.id === 'eiscue' && !this.activeMove?.ignoreAbility) {
				this.add('-activate', target, 'ability: Ice Face');
				target.abilityState.busted = true;
				return 0;
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'rage')) {
				move.basePower = 60;
				move.self = { boosts: { atk: 1 } };
			}
			if (this.dex.countsAs('Moves', move.id, 'dragonrage')) move.damage = 140;
			if (this.dex.countsAs('Moves', move.id, 'auroraveil')) move.onTry = undefined;
			if (this.dex.countsAs('Moves', move.id, 'snarl')) move.secondaries = [{ chance: 100, boosts: { spa: -2 } }];
			if (this.dex.countsAs('Moves', move.id, 'powertrip')) {
				move.basePowerCallback = function (pokemon) {
					return 40 * (pokemon.positiveBoosts() + 1);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'partingshot')) {
				move.onHit = function (target, source) {
					if (!this.boost({ atk: -1, spa: -1, spe: -1 }, target, source) && !target.hasAbility('mirrorarmor')) {
						delete move.selfSwitch;
					}
				};
			}
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			for (const id of ['trickroom', 'gravity', 'wonderroom', 'magicroom']) {
				if (this.field.pseudoWeather[id]?.duration) this.field.pseudoWeather[id].duration++;
			}
			if (this.field.terrainState.duration) this.field.terrainState.duration++;
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('icebody')) this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.volatiles['healblock'] && !pokemon.hasAbility('magicguard')) {
				this.add('-message', `${pokemon.name}'s Heal Block is draining its health!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
			if (pokemon.hasAbility('hungerswitch') && pokemon.species.id === 'morpeko') {
				pokemon.formeChange('Morpeko-Hangry', pokemon.getAbility());
			}
		},
		onSuppressAbility(suppressed, pokemon) {
			if (['magmaarmor', 'flashfire'].includes(pokemon.ability)) return true;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('torment');
		},
	},
	hauntedfield: {
		name: "Haunted Field",
		seed: 'magicalseed',
		seedBoosts: { def: 1, spd: 1 },
		mimicry: 'Ghost',
		introMessage: "The field is haunted!",
		naturePower: 'phantomforce',
		secretPower: { chance: 30, volatileStatus: 'curse' },
		damageMods: {
			1.5: [
				'flameburst', 'inferno', 'flamecharge', 'firespin', 'burningjealousy', 'torchsong', 'bitterblade',
				'boneclub', 'bonerush', 'bonemerang', 'astonish',
			],
			1.2: ['shadowbone'],
		},
		accuracyMods: { 90: ['willowisp', 'hypnosis'] },
		moveMessages: {
			"Will-o'-wisps joined the attack!": [
				'flameburst', 'inferno', 'flamecharge', 'firespin', 'burningjealousy', 'bitterblade',
			],
			"A dirge for the dead...": ['torchsong'],
			"Spooky scary skeletons!": ['boneclub', 'bonerush', 'bonemerang', 'shadowbone'],
			"Boo!": ['astonish'],
		},
		typeMods: { Ghost: ['flameburst', 'inferno', 'flamecharge', 'firespin'] },
		typeBoosts: { 1.5: ['Ghost'] },
		typeMessages: { "The evil aura powered up the attack!": ['Ghost'] },
		fieldChange: {
			blessedfield: ['judgment', 'originpulse', 'sacredfire', 'purify'],
			none: ['flash', 'dazzlinggleam'],
		},
		changeMessage: {
			"The evil spirits have been exorcised!": ['judgment', 'originpulse', 'purify', 'sacredfire'],
			"The evil spirits have been forced back!": ['flash', 'dazzlinggleam'],
		},
		keepBackup: ['flash', 'dazzlinggleam'],
		onEntry(pokemon) {
			if (pokemon.hasAbility('rattled')) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (!pokemon.hasAbility('shadowtag')) return;
			for (const foe of pokemon.foes()) {
				if (foe.item) this.add('-item', foe, foe.getItem().name, '[from] ability: Shadow Tag', `[of] ${pokemon}`);
			}
		},
		onNegateImmunity(pokemon, type) {
			if (type === 'Ghost' && pokemon.hasType('Normal')) return false;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (type === 'Ghost' && this.dex.countsAs('Moves', move.id, 'spiritbreak')) return 1;
		},
		onBasePower(basePower, source, target, move) {
			if (source.allies().some(ally => ally.hasAbility('powerspot'))) this.chainModify(15, 13);
			if (this.dex.countsAs('Moves', move.id, 'infernalparade') && !target.status && !target.hasAbility('comatose')) {
				this.chainModify(2);
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (!['grimneigh', 'asonespectrier'].includes(effect?.id)) return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onModifyMove(move, pokemon) {
			if (this.dex.countsAs('Moves', move.id, 'bittermalice')) {
				move.secondaries = [{ chance: 100, boosts: { atk: -1, spa: -1 } }];
			}
			if (this.dex.countsAs('Moves', move.id, 'scaryface')) move.boosts = { spe: -3 };
			if (this.dex.countsAs('Moves', move.id, 'lick')) move.secondaries = [{ chance: 100, status: 'par' }];
			if (this.dex.countsAs('Moves', move.id, 'ominouswind')) {
				move.secondaries = [{ chance: 20, self: { boosts: { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 } } }];
			}
			if (this.dex.countsAs('Moves', move.id, ['meanlook', 'firespin'])) move.target = 'allAdjacentFoes';
			if (this.dex.countsAs('Moves', move.id, 'destinybond')) move.onPrepareHit = undefined;
			if (this.dex.countsAs('Moves', move.id, 'curse') && pokemon.hasType('Ghost')) {
				move.onHit = function (target, source) {
					this.directDamage(source.maxhp / 4, source, source);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'spite')) {
				move.onHit = function (target) {
					const last = target.lastMove;
					if (!last || last.isZ) return false;
					const ppDeducted = target.deductPP(last.id, 6);
					if (!ppDeducted) return false;
					this.add('-activate', target, 'move: Spite', last.name, ppDeducted);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'nightshade')) {
				move.damageCallback = function (source) {
					return Math.floor(source.level * 1.5);
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['shadowforce', 'phantomforce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'magicpowder') && this.lastSuccessfulMoveThisTurn === move.id && target?.hp) {
				target.trySetStatus('slp', source, move);
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (!source.hp) return;
			if (target.hasAbility('perishbody') && this.checkMoveMakesContact(move, source, target) &&
				!source.volatiles['trapped']) {
				source.addVolatile('trapped', target, target.getAbility(), 'trapper');
				this.add('-message', `${source.name} can no longer escape!`);
			}
			if (target.hasAbility('cursedbody') && !target.hp && !source.volatiles['disable'] && !move.flags['futuremove'] &&
				move.id !== 'struggle') {
				source.addVolatile('disable', target);
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'nightmare') return target.baseMaxhp / 3;
			const trap = target.volatiles['partiallytrapped'];
			if (effect?.id === 'partiallytrapped' && this.dex.countsAs('Moves', trap.sourceEffect.id, 'firespin')) {
				return target.baseMaxhp / (trap.boundDivisor === 8 ? 6 : 4);
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('wanderingspirit')) this.boost({ spe: -1 }, pokemon, pokemon, pokemon.getAbility());
			if ((pokemon.status === 'slp' || pokemon.hasAbility('comatose')) && !pokemon.hasType('Ghost') &&
				!pokemon.hasAbility('magicguard')) {
				this.add('-message', `${pokemon.name}'s dream is corrupted by the evil spirits!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
		},
		onSeed(pokemon) {
			pokemon.trySetStatus('brn', pokemon);
		},
	},
	corruptedcave: {
		name: "Corrupted Cave",
		seed: 'syntheticseed',
		seedBoosts: { def: 2 },
		mimicry: 'Poison',
		introMessage: "Corruption seeps from every crevice!",
		naturePower: 'gunkshot',
		secretPower: { chance: 30, status: 'psn' },
		damageMods: { 1.5: ['seedflare', 'appleacid'] },
		moveMessages: { "The move absorbed the filth!": ['seedflare'], "Chemicals got mixed in!": ['appleacid'] },
		typeMods: {
			Poison: ['rockslide', 'smackdown', 'stoneedge', 'rocktomb', 'diamondstorm'],
			Rock: ['sludgewave', 'gunkshot'],
		},
		typeBoosts: { 1.5: ['Poison'], 1.2: ['Rock', 'Grass'], 0.5: ['Fairy', 'Flying'] },
		typeMessages: {
			"The chemicals strengthened the attack.": ['Poison'],
			"The corruption morphed the attack!": ['Rock', 'Grass'],
			"The corruption weakened the attack.": ['Fairy'],
			"The cave choked out the air!": ['Flying'],
		},
		typeConditions: { noncontact: ['Flying'] },
		fieldChange: {
			cave: ['solarbeam', 'solarblade', 'purify', 'seedflare'],
			volcanicfield: ['heatwave', 'eruption', 'lavaplume', 'blastburn', 'infernooverdrive'],
		},
		changeMessage: {
			"The cave was purified!": ['solarbeam', 'solarblade', 'purify', 'seedflare'],
			"The cave's corruption combusted!": ['heatwave', 'eruption', 'lavaplume', 'blastburn', 'infernooverdrive'],
		},
		onFieldEnd() {
			const move = this.activeMove;
			if (!move || !this.dex.countsAs('Moves', move.id, [
				'heatwave', 'eruption', 'lavaplume', 'blastburn', 'infernooverdrive',
			])) return;
			const damp = this.getAllActive().find(pokemon => pokemon.hasAbility('damp'));
			if (damp) {
				this.add('-ability', damp, 'Damp');
				this.add('-message', "The dampness prevents a complete explosion!");
				return;
			}
			for (const pokemon of this.getAllActive()) {
				const side = pokemon.side.sideConditions;
				if (pokemon.isSemiInvulnerable() || pokemon.hasAbility('flashfire') || side['wideguard'] || side['matblock'] ||
					(side['quickguard'] && move.priority > 0) || pokemon.volatiles['commanding'] ||
					PROTECTS.some(id => pokemon.volatiles[id])) {
					continue;
				}
				this.directDamage(Math.floor(pokemon.maxhp / 2), pokemon);
			}
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('corrosion')) this.chainModify(1.5);
		},
		onModifySpA(atk, source) {
			if (source.hasAbility('corrosion')) this.chainModify(1.5);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'toxicthread')) move.status = 'tox' as ID;
			if (this.dex.countsAs('Moves', move.id, 'tarshot')) move.status = 'psn' as ID;
		},
		onDamagingHit(damage, target, source, move) {
			if (!this.checkMoveMakesContact(move, source, target)) return;
			if (source.hasAbility('poisontouch') && !target.hasAbility('shielddust') && !target.hasItem('covertcloak') &&
				this.randomChance(3, 7)) {
				target.trySetStatus('psn', source, source.getAbility());
			}
			if (target.hasAbility('poisonpoint') && this.randomChance(3, 7)) {
				source.trySetStatus('psn', target, target.getAbility());
			}
			if (target.hasAbility('effectspore') && !source.status && source.runStatusImmunity('powder') &&
				this.randomChance(3, 7)) {
				const roll = this.random(30);
				source.setStatus(roll < 11 ? 'slp' : roll < 21 ? 'par' : 'psn', target, target.getAbility());
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (effect.id === 'ingrain' && !target.hasType(['Steel', 'Poison'])) {
				if (!target.hasAbility('magicguard')) {
					this.add('-message', `${target.name} absorbed foul nutrients with its roots!`);
					this.damage(target.baseMaxhp / 16, target, target);
				}
				return false;
			}
			if (effect.id === 'blacksludge') return target.baseMaxhp / 8;
			if (['drain', 'leechseed', 'strengthsap'].includes(effect.id) && source?.hasAbility('liquidooze')) return damage * 2;
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'blacksludge') return target.baseMaxhp / 4;
			if (effect?.id !== 'stealthrock') return;
			if (!this.dex.getImmunity('Poison', target)) return false;
			return target.maxhp * 2 ** this.dex.getEffectiveness('Poison', target) / 8;
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			let poisoned = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility('dryskin') && !pokemon.hasType('Steel')) {
					if (!pokemon.hasType('Poison')) {
						this.add('-message', `${pokemon.name} absorbed the poison!`);
						this.damage(pokemon.baseMaxhp / 8, pokemon, pokemon);
					} else if (pokemon.hp < pokemon.maxhp) {
						this.add('-message', `${pokemon.name} was healed by the poison!`);
						this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon);
					}
				}
				if (pokemon.hasAbility(['grasspelt', 'leafguard', 'flowerveil'])) {
					this.add('-message', `${pokemon.name}'s foliage caused harm!`);
					this.damage(pokemon.baseMaxhp / 8, pokemon, pokemon);
				}
				if (!pokemon.hp) continue;
				if (pokemon.isGrounded() && !pokemon.hasType('Poison') && !pokemon.status && pokemon.runStatusImmunity('psn') &&
					!pokemon.hasAbility(['wonderskin', 'immunity', 'pastelveil'])) {
					if (!poisoned) this.add('-message', "The Pokémon were poisoned!");
					poisoned = true;
					if (pokemon.setStatus('psn', pokemon)) this.singleEvent('Residual', pokemon.getStatus(), pokemon.statusState, pokemon);
				}
				if (pokemon.hasAbility('poisonheal') && !['psn', 'tox'].includes(pokemon.status)) {
					this.heal(pokemon.baseMaxhp / 8, pokemon, pokemon, pokemon.getAbility());
				}
			}
		},
		onSeed(pokemon) {
			pokemon.trySetStatus('psn', pokemon);
		},
	},
	bewitchedwoods: {
		name: "Bewitched Woods",
		seed: 'magicalseed',
		seedBoosts: { spd: 1 },
		mimicry: 'Fairy',
		introMessage: "Everlasting glow and glamour!",
		naturePower: 'dazzlinggleam',
		secretPower: {
			chance: 30,
			onHit(target, source) {
				const effect = this.sample(['par', 'psn', 'slp']);
				if (effect === 'confusion') target.addVolatile(effect, source);
				else target.trySetStatus(effect, source);
			},
		},
		damageMods: {
			1.5: ['hex', 'mysticalfire', 'spiritbreak'],
			1.4: [
				'icebeam', 'hyperbeam', 'signalbeam', 'aurorabeam', 'chargebeam', 'psybeam', 'flashcannon',
				'mirrorbeam', 'magicalleaf', 'bubblebeam',
			],
			1.2: ['darkpulse', 'nightdaze', 'moonblast', 'vorpalblade'],
		},
		accuracyMods: { 85: ['sleeppowder', 'poisonpowder', 'stunspore', 'grasswhistle'] },
		moveMessages: {
			"Magic aura amplified the attack!": [
				'hex', 'mysticalfire', 'spiritbreak', 'icebeam', 'hyperbeam', 'signalbeam', 'aurorabeam', 'chargebeam',
				'psybeam', 'flashcannon', 'mirrorbeam', 'magicalleaf', 'bubblebeam',
			],
			"The forest is cursed with nightfall!": ['darkpulse', 'nightdaze', 'moonblast'],
		},
		typeBoosts: { 1.5: ['Fairy', 'Grass'], 1.3: ['Dark'] },
		typeMessages: {
			"The fairy aura amplified the attack's power!": ['Fairy'],
			"Flourish!": ['Grass'],
			"The dark aura amplified the attack's power!": ['Dark'],
		},
		fieldChange: { forestfield: ['purify'] },
		changeMessage: { "The evil spirits have been exorcised!": ['purify'] },
		onEntry(pokemon) {
			if (!pokemon.hasAbility('curiousmedicine')) return;
			for (const active of this.getAllActive()) active.clearBoosts();
			this.add('-clearallboost');
			this.add('-message', "All stat changes on the field were eliminated!");
		},
		onEffectiveness(typeMod, target, type, move) {
			if ((type === 'Grass' && move.type === 'Poison') || (type === 'Dark' && move.type === 'Fairy') ||
				(type === 'Fairy' && move.type === 'Dark')) {
				return 0;
			}
			if (type === 'Steel' && move.type === 'Fairy') return 1;
			if (type === 'Fairy' && typeMod > 0 && target && !move.ignoreAbility &&
				target.alliesAndSelf().some(ally => ally.hasAbility('pastelveil'))) {
				return 0;
			}
		},
		onModifyAtk(atk, pokemon) {
			if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather()) && pokemon.alliesAndSelf()
				.some(ally => ally.hasAbility('flowergift') && ally.baseSpecies.baseSpecies === 'Cherrim')) {
				return this.chainModify(1.5);
			}
		},
		onModifySpD(spd, pokemon) {
			if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather()) && pokemon.alliesAndSelf()
				.some(ally => ally.hasAbility('flowergift') && ally.baseSpecies.baseSpecies === 'Cherrim')) {
				return this.chainModify(1.5);
			}
		},
		onBasePower(basePower, source) {
			if (source.allies().some(ally => ally.hasAbility('powerspot'))) this.chainModify(15, 13);
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id !== 'cottondown') return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onTryBoost(boost, target, source, effect) {
			if ((source && target === source) || target.hasType('Grass') ||
				!target.alliesAndSelf().some(ally => ally.hasAbility('flowerveil')) || this.activeMove?.ignoreAbility) {
				return;
			}
			let showMsg = false;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! < 0) {
					delete boost[i];
					showMsg = true;
				}
			}
			if (showMsg && !(effect as ActiveMove).secondaries) this.add('-block', target, 'ability: Flower Veil');
		},
		onSetStatus(status, target, source, effect) {
			if (target.hasType('Grass') || !source || target === source || !effect || effect.id === 'yawn' ||
				!target.alliesAndSelf().some(ally => ally.hasAbility('flowerveil')) || this.activeMove?.ignoreAbility) {
				return;
			}
			if (effect.effectType === 'Move' && !effect.secondaries) this.add('-block', target, 'ability: Flower Veil');
			return null;
		},
		onTryAddVolatile(status, target) {
			if (status.id === 'yawn' && !target.hasType('Grass') && !this.activeMove?.ignoreAbility &&
				target.alliesAndSelf().some(ally => ally.hasAbility('flowerveil'))) {
				this.add('-block', target, 'ability: Flower Veil');
				return null;
			}
		},
		onModifyMove(move) {
			move.pranksterBoosted = false;
			if (this.dex.countsAs('Moves', move.id, 'strengthsap')) {
				move.onHit = function (target, source) {
					if (target.boosts.atk === -6) return false;
					const atk = target.getStat('atk', false, true);
					const success = this.boost({ atk: -1, spa: -1 }, target, source, null, false, true);
					return !!(this.heal(atk, source, target) || success);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'nightshade')) {
				move.damageCallback = function (source) {
					return Math.floor(source.level * 1.5);
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'moonlight')) {
				move.onHit = function (pokemon) {
					if (!this.heal(this.modify(pokemon.maxhp, 0.75))) {
						this.add('-fail', pokemon, 'heal');
						return this.NOT_FAIL;
					}
				};
			}
		},
		onAfterMove(source, target, move) {
			if (this.lastSuccessfulMoveThisTurn !== move.id || !target?.hp) return;
			if (this.dex.countsAs('Moves', move.id, 'magicpowder')) target.trySetStatus('slp', source, move);
			if (this.dex.countsAs('Moves', move.id, 'forestscurse') && !target.volatiles['curse']) {
				target.addVolatile('curse', source, move);
				this.add('-message', `${source.name} put a curse on ${target.name}!`);
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hasAbility('effectspore') && this.checkMoveMakesContact(move, source, target) && !source.status &&
				source.runStatusImmunity('powder') && this.randomChance(3, 7)) {
				const roll = this.random(30);
				source.setStatus(roll < 11 ? 'slp' : roll < 21 ? 'par' : 'psn', target, target.getAbility());
			}
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			let healed = false;
			for (const pokemon of this.getAllActive()) {
				if (!pokemon.isGrounded() || !pokemon.hasType('Grass') || pokemon.hp >= pokemon.maxhp) continue;
				if (!healed) this.add('-message', "The woods healed the Grass-type Pokémon on the battlefield.");
				healed = true;
				this.heal(pokemon.baseMaxhp / 16, pokemon);
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('naturalcure') && pokemon.status) pokemon.cureStatus();
			if ((pokemon.status === 'slp' || pokemon.hasAbility('comatose')) && !pokemon.hasAbility('magicguard')) {
				this.add('-message', `${pokemon.name}'s dream is corrupted by the evil in the woods!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
		},
		onTerrainChange() {
			if (!this.field.isTerrain('grassyterrain') || this.effectState.terrain === this.field.terrainState) return;
			this.effectState.terrain = this.field.terrainState;
			if (this.field.terrainState.duration === 5) this.field.terrainState.duration = 8;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('ingrain');
		},
	},
	colosseum: {
		name: "Colosseum",
		seed: 'syntheticseed',
		seedBoosts: { atk: 1 },
		mimicry: 'Steel',
		introMessage: "All eyes are on the combatants!",
		naturePower: 'beatup',
		secretPower: { chance: 30, self: { boosts: { atk: 1 } } },
		damageMods: {
			2: ['beatup', 'fellstinger', 'payday', 'reversal', 'pursuit'],
			1.5: [
				'sacredsword', 'secretsword', 'submission', 'meteorassault', 'smartstrike', 'smackdown', 'brutalswing',
				'electroweb', 'clangoroussoulblaze', 'vinewhip', 'psychocut', 'nightslash', 'bonemerang',
				'firstimpression', 'bonerush', 'boneclub', 'leafblade', 'payback', 'punishment', 'meteormash',
				'bulletpunch', 'clangingscales', 'steamroller',
			],
			1.2: [
				'stormthrow', 'woodhammer', 'dragonhammer', 'powerwhip', 'spiritshackle', 'drillrun', 'drillpeck',
				'icehammer', 'iciclespear', 'anchorshot', 'crabhammer', 'shadowbone', 'firelash', 'suckerpunch',
				'throatchop',
			],
		},
		moveMessages: {
			"The fighters rallied together!": ['beatup'],
			"The coup de grâce!": ['fellstinger'],
			"The audience hurled coins down!": ['payday'],
			"There is no escape!": ['pursuit'],
			"For Honor!": [
				'reversal', 'sacredsword', 'secretsword', 'submission', 'meteorassault', 'smartstrike', 'smackdown',
				'brutalswing', 'stormthrow',
			],
			"For Glory!": [
				'electroweb', 'vinewhip', 'psychocut', 'nightslash', 'bonemerang', 'firstimpression', 'bonerush',
				'boneclub', 'leafblade', 'payback', 'punishment', 'meteormash', 'bulletpunch', 'clangingscales',
				'steamroller', 'woodhammer', 'dragonhammer', 'powerwhip', 'spiritshackle', 'drillrun', 'drillpeck',
				'icehammer', 'iciclespear', 'anchorshot', 'crabhammer', 'shadowbone', 'firelash', 'suckerpunch',
				'throatchop',
			],
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility(['battlearmor', 'shellarmor'])) this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility(['mirrorarmor', 'magicguard'])) this.boost({ spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility(['noguard', 'justified'])) {
				this.boost({ atk: 1, spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onSwitchInPriority: -3,
		onSwitchIn(pokemon) {
			if (pokemon.hasAbility('intrepidsword') && !pokemon.m.entryBoost) {
				this.boost({ atk: 1, spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('dauntlessshield') && !pokemon.m.entryBoost) {
				this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			delete pokemon.m.entryBoost;
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'kingsshield' && boost.atk) boost.spa = boost.atk;
			if (effect?.id === 'intrepidsword' && !boost.spa) {
				boost.spa = 1;
				target.m.entryBoost = true;
			}
			if (effect?.id === 'dauntlessshield' && !boost.spd) {
				boost.spd = 1;
				target.m.entryBoost = true;
			}
		},
		onAfterEachBoost(boost, target, source) {
			if (!source || target.isAlly(source) || !Object.values(boost).some(value => value < 0)) return;
			if (target.hasAbility('defiant')) this.boost({ def: 2 }, target, target, null, false, true);
			if (target.hasAbility('competitive')) this.boost({ spd: 2 }, target, target, null, false, true);
		},
		onDragOut(pokemon) {
			this.add('-message', `${pokemon.name} stands their ground in the arena!!`);
			return null;
		},
		onEmergencyExitPriority: 1,
		onEmergencyExit(originalHp, target) {
			if (!target.hp || target.hp > target.maxhp / 2 || originalHp <= target.maxhp / 2) return;
			if (target.hasAbility('wimpout')) this.add('-message', `${target.name} has nowhere to run!`);
			if (target.hasAbility('emergencyexit')) this.boost({ spe: 2 }, target, target, target.getAbility());
			return false;
		},
		onFaint(target, source, effect) {
			if (!source?.hp || effect?.effectType !== 'Move' || source === target) return;
			const stats = ['atk', 'def', 'spa', 'spd', 'spe'] as const;
			const best = stats.reduce((a, b) => target.storedStats[b] > target.storedStats[a] ? b : a);
			this.boost({ [best]: 1 }, source, source);
		},
		onFractionalPriorityPriority: -1.5,
		onFractionalPriority(priority, pokemon) {
			if (pokemon.hasAbility('quickdraw') && priority > 0) pokemon.m.snipe = this.turn;
		},
		onModifyCritRatio(critRatio, source, target) {
			if (source.m.snipe === this.turn) return 4;
			if (target.hasAbility(['rattled', 'wimpout']) && !target.side.sideConditions['luckychant']) return 5;
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('skilllink') && move.multihit) return this.chainModify(1.2);
		},
		onTryHit(target, source, move) {
			if (move.ohko && target.hasAbility('stalwart') && !move.ignoreAbility) {
				this.add('-immune', target, '[from] ability: Stalwart');
				return null;
			}
		},
		onDamagePriority: -30,
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'spikyshield') return target.baseMaxhp / 4;
			if (target.hasAbility('wonderguard') && effect?.effectType !== 'Move') return false;
			if (target.hasAbility('stalwart') && target.hp === target.maxhp && damage >= target.hp &&
				effect?.effectType === 'Move' && !this.activeMove?.ignoreAbility) {
				this.add('-ability', target, 'Stalwart');
				return target.hp - 1;
			}
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'howl')) move.boosts = { atk: 2 };
			if (this.dex.countsAs('Moves', move.id, 'swordsdance')) move.boosts = { atk: 3 };
			if (this.dex.countsAs('Moves', move.id, 'flatter')) move.boosts = { spa: 2 };
			if (this.dex.countsAs('Moves', move.id, 'swagger')) move.boosts = { atk: 3 };
			if (this.dex.countsAs('Moves', move.id, 'noretreat')) move.boosts = { atk: 2, def: 2, spa: 2, spd: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'roar')) move.self = { boosts: { atk: 2 } };
			if (this.dex.countsAs('Moves', move.id, 'firstimpression')) {
				move.flags = { ...move.flags };
				delete move.flags['protect'];
			}
		},
		onSwitchOrder() {
			return 200;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('taunt');
		},
	},
	infernalfield: {
		name: "Infernal Field",
		seed: 'elementalseed',
		seedBoosts: { atk: 1, spa: 1 },
		mimicry: 'Fire',
		introMessage: "The souls of the damned burn on...",
		naturePower: 'punishment',
		secretPower: { chance: 30, status: 'brn' },
		damageMods: {
			2: ['punishment', 'smog', 'dreameater'],
			1.5: [
				'blastburn', 'earthpower', 'infernooverdrive', 'precipiceblades', 'inferno', 'ragingfury',
				'infernalparade',
			],
		},
		accuracyMods: { 0: ['willowisp', 'darkvoid', 'inferno'] },
		moveMessages: {
			"Hellish suffering!": ['punishment', 'smog', 'dreameater'],
			"Infernal flames strengthened the attack": [
				'blastburn', 'earthpower', 'infernooverdrive', 'precipiceblades', 'inferno', 'ragingfury',
				'infernalparade',
			],
		},
		typeMods: { Dark: ['spiritbreak', 'aurasphere', 'frustration'] },
		typeAddOns: { Fire: ['Ground', 'Steel', 'Rock'] },
		typeBoosts: { 1.5: ['Fire', 'Dark'], 0.5: ['Fairy', 'Water'] },
		typeMessages: {
			"The infernal flames strengthened the attack!": ['Fire', 'Dark'],
			"The hellfire burnt out the attack!": ['Fairy', 'Water'],
		},
		typeConditions: { special: ['Fairy'] },
		fieldChange: { dimensionalfield: ['glaciate'], volcanictop: ['judgment', 'originpulse', 'purify'] },
		changeMessage: {
			"The hellish landscape was doused of its fire!": ['glaciate'],
			"The hellish landscape was purified!": ['judgment', 'originpulse', 'purify'],
		},
		onFieldStart() {
			if (!['hail', 'snowscape', 'raindance'].includes(this.field.weather)) return;
			this.add('-message', this.field.weather === 'hail' ? "The hail melted away!" :
				this.field.weather === 'raindance' ? "The rain evaporated!" : "The snow melted away!");
			this.field.clearWeather();
		},
		onFieldEnd() {
			for (const pokemon of this.getAllActive()) {
				if (pokemon.status !== 'slp' && !pokemon.hasAbility('comatose')) pokemon.removeVolatile('nightmare');
			}
		},
		onSetWeather(target, source, weather) {
			if (!['hail', 'snowscape', 'raindance'].includes(weather.id)) return;
			this.add('-message', weather.id === 'hail' ? "The hail melted away." :
				weather.id === 'raindance' ? "The rain evaporated." : "The snow melted away.");
			return false;
		},
		onEntry(pokemon) {
			if (pokemon.hasAbility(['magmaarmor', 'flamebody', 'desolateland'])) {
				this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
		},
		onSwitchIn(pokemon) {
			if (pokemon.species.id === 'eiscue' && pokemon.hasAbility('iceface')) {
				pokemon.formeChange('Eiscue-Noice', pokemon.getAbility(), true);
			}
		},
		onTrapPokemon(pokemon) {
			if (pokemon.status === 'slp' && pokemon.foes().some(foe => foe.hasAbility('baddreams'))) pokemon.tryTrap();
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.id === 'stealthrock') return this.dex.getEffectiveness('Fire', type);
			if (move.type === 'Fire' && type === 'Ghost') return 1;
			if (target?.hasItem('souldew') && ['Latias', 'Latios'].includes(target.baseSpecies.baseSpecies) &&
				['Ghost', 'Dark'].includes(move.type)) {
				return type === target.getTypes()[0] ? -1 : 0;
			}
		},
		onTryHit(target, source, move) {
			if (this.dex.countsAs('Moves', move.id, 'nightmare') && target.status !== 'slp' && !target.hasAbility('comatose') &&
				!target.volatiles['nightmare'] && !target.volatiles['substitute']) {
				target.volatiles['nightmare'] = this.initEffectState({ id: 'nightmare', target, source });
				this.add('-start', target, 'Nightmare');
				return null;
			}
			if (move.type === 'Fire' && target !== source && target.hasAbility('magmaarmor') && !this.suppressingAbility(target)) {
				this.add('-immune', target, '[from] ability: Magma Armor');
				return null;
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('flareboost') && source.status !== 'brn' && move.category === 'Special') this.chainModify(1.5);
			if (this.dex.countsAs('Moves', move.id, 'hex') && !target.status && !target.hasAbility('comatose')) {
				this.chainModify(2);
			}
		},
		onModifyAtk(atk, source, target, move) {
			if (source.hasAbility('blaze') && move.type === 'Fire' && source.hp > source.maxhp / 3) this.chainModify(1.5);
		},
		onModifySpA(atk, source, target, move) {
			if (source.hasAbility('blaze') && move.type === 'Fire' && source.hp > source.maxhp / 3) this.chainModify(1.5);
		},
		onModifyMove(move) {
			if (this.dex.countsAs('Moves', move.id, 'nastyplot')) move.boosts = { spa: 3 };
			if (this.dex.countsAs('Moves', move.id, 'infernalparade')) move.secondaries = [{ chance: 100, status: 'brn' }];
		},
		onDamagingHit(damage, target, source, move) {
			if (!target.hasAbility('perishbody') || !this.checkMoveMakesContact(move, source, target) || !source.hp) return;
			if (!source.volatiles['trapped']) {
				source.addVolatile('trapped', target, target.getAbility(), 'trapper');
				this.add('-message', `${source.name} can no longer escape!`);
			}
			for (const pokemon of [source, target]) {
				if (pokemon.volatiles['perishsong']?.duration === 4) pokemon.volatiles['perishsong'].duration = 2;
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'baddreams') return target.baseMaxhp / 4;
		},
		onFieldResidualOrder: 2,
		onFieldResidual() {
			let burned = false;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility('flashfire') && !pokemon.volatiles['flashfire']) pokemon.addVolatile('flashfire');
				if (!pokemon.isGrounded() || pokemon.hasType('Fire') || pokemon.volatiles['aquaring'] ||
					pokemon.volatiles['dig'] || pokemon.volatiles['dive'] ||
					pokemon.hasAbility([
						'flareboost', 'magmaarmor', 'flamebody', 'flashfire', 'waterveil', 'magicguard', 'heatproof', 'waterbubble',
					])) {
					continue;
				}
				if (pokemon.hasAbility('wellbakedbody')) {
					this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
					continue;
				}
				if (!burned) this.add('-message', "The Pokémon were burned by the field!");
				burned = true;
				const multiplier = 2 ** this.dex.getEffectiveness('Fire', pokemon) * (pokemon.volatiles['tarshot'] ? 2 : 1) *
					(pokemon.hasAbility(['leafguard', 'icebody', 'fluffy', 'grasspelt']) ? 2 : 1);
				this.damage(Math.floor(pokemon.baseMaxhp / 8 * multiplier), pokemon, null, this.effect);
				if (pokemon.hp && pokemon.hasAbility('thermalexchange')) {
					this.boost({ atk: 1 }, pokemon, pokemon, pokemon.getAbility());
				}
			}
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onResidual(pokemon) {
			if (pokemon.hasAbility('steamengine') && pokemon.activeTurns) this.boost({ spe: 1 }, pokemon, pokemon);
			if (pokemon.species.id === 'eiscue' && pokemon.hasAbility('iceface')) {
				pokemon.formeChange('Eiscue-Noice', pokemon.getAbility(), true);
			}
			if (pokemon.moveThisTurn === 'burnup') {
				pokemon.setType(pokemon.species.types);
				this.add('-start', pokemon, 'typechange', pokemon.getTypes().join('/'), '[silent]');
			}
			if (pokemon.hasAbility('magicguard')) return;
			if (pokemon.volatiles['healblock']) {
				this.add('-message', `${pokemon.name}'s Heal Block is draining its health!`);
				this.damage(pokemon.baseMaxhp / 16, pokemon);
			}
			if (pokemon.volatiles['torment']) {
				this.add('-message', `${pokemon.name} is hurt by Torment!`);
				this.damage(pokemon.baseMaxhp / 8, pokemon);
			}
		},
		onSuppressAbility(suppressed, pokemon) {
			if (pokemon.ability === 'pastelveil') return true;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('trapped', pokemon);
		},
	},
	concertvenue1: {
		name: "Concert Venue 1",
		seed: 'syntheticseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Normal',
		introMessage: "Let's get HYPED!",
		naturePower: 'hypervoice',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			1.5: [
				'acid', 'acidspray', 'drumbeating', 'fakeout', 'rollout', 'firstimpression', 'dragontail',
				'circlethrow', 'rage', 'thrash', 'frustration', 'outrage', 'stompingtantrum',
			],
		},
		accuracyMods: { 100: ['sing'] },
		moveMessages: {
			"Face melting!": ['acid', 'acidspray'],
			"Rock and roll!": ['rollout'],
			"An amazing drumsolo!": ['drumbeating'],
			"What an opening act!": ['firstimpression', 'fakeout'],
			"MOSHPIT!!!": ['dragontail', 'circlethrow'],
			"The outraged audience is rioting!": ['rage', 'thrash', 'frustration', 'outrage', 'stompingtantrum'],
		},
		flagBoosts: { 1.5: ['sound'] },
		flagMessages: { "Loud and clear!": ['sound'] },
		fieldChange: {
			concertvenue2: [
				'workup', 'rollout', 'firstimpression', 'drumbeating', 'revelationdance', 'fierydance', 'petaldance',
				'dragondance', 'quiverdance', 'aquabatics', 'swordsdance', 'featherdance', 'swagger', 'boomburst',
				'bugbuzz', 'chatter', 'dragoncheer', 'clangingscales', 'clangoroussoul', 'clangoroussoulblaze',
				'disarmingvoice', 'echoedvoice', 'growl', 'howl', 'hypervoice', 'metalsound', 'nobleroar', 'overdrive',
				'partingshot', 'relicsong', 'roar', 'round', 'screech', 'shadowpanic', 'sing', 'snarl', 'sparklingaria',
				'supersonic', 'uproar', 'feverpitch', 'spectralscream',
			],
			concertvenue3: ['laserfocus', 'luckychant', 'focusenergy', 'spotlight', 'followme'],
			concertvenue4: ['selfdestruct', 'explosion'],
		},
		changeMessage: {
			"The stunning dance makes the audience go wild!": [
				'revelationdance', 'fierydance', 'petaldance', 'dragondance', 'quiverdance', 'aquabatics',
				'swordsdance', 'featherdance',
			],
			"The song is getting the audience hyped!": [
				'boomburst', 'bugbuzz', 'chatter', 'clangingscales', 'clangoroussoul', 'clangoroussoulblaze',
				'disarmingvoice', 'echoedvoice', 'growl', 'howl', 'hypervoice', 'metalsound', 'nobleroar', 'overdrive',
				'partingshot', 'relicsong', 'roar', 'round', 'screech', 'shadowpanic', 'sing', 'snarl', 'sparklingaria',
				'supersonic', 'uproar', 'feverpitch', 'spectralscream', 'dragoncheer',
			],
			"The crowd is getting hyped!": ['drumbeating', 'firstimpression', 'workup', 'rollout', 'swagger'],
			"The audience's full attention is on the stage!": [
				'laserfocus', 'luckychant', 'focusenergy', 'spotlight', 'followme',
			],
			"The audience cheers for the explosive finish!!": ['selfdestruct', 'explosion'],
		},
		...CONCERT_VENUE,
		onDamageRoll() {
			return false;
		},
		onModifyDamage() {
			return this.chainModify(0.85);
		},
		onSeed(pokemon) {
			pokemon.addVolatile('helpinghand');
		},
	},
	concertvenue2: {
		name: "Concert Venue 2",
		seed: 'syntheticseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Normal',
		introMessage: "Let's get HYPED!",
		naturePower: 'hypervoice',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			1.5: [
				'acid', 'acidspray', 'drumbeating', 'fakeout', 'rollout', 'firstimpression', 'dragontail',
				'circlethrow', 'rage', 'thrash', 'frustration', 'outrage', 'stompingtantrum',
			],
		},
		accuracyMods: { 100: ['sing'] },
		moveMessages: {
			"Face melting!": ['acid', 'acidspray'],
			"Rock and roll!": ['rollout'],
			"An amazing drumsolo!": ['drumbeating'],
			"What an opening act!": ['firstimpression', 'fakeout'],
			"MOSHPIT!!!": ['dragontail', 'circlethrow'],
			"The outraged Audience is rioting!": ['rage', 'thrash', 'frustration', 'outrage', 'stompingtantrum'],
		},
		flagBoosts: { 1.5: ['sound'] },
		flagMessages: { "Loud and clear!": ['sound'] },
		fieldChange: {
			concertvenue3: [
				'workup', 'rollout', 'firstimpression', 'drumbeating', 'revelationdance', 'fierydance', 'petaldance',
				'dragondance', 'quiverdance', 'aquabatics', 'swordsdance', 'featherdance', 'swagger', 'boomburst',
				'bugbuzz', 'chatter', 'dragoncheer', 'clangingscales', 'clangoroussoul', 'clangoroussoulblaze',
				'disarmingvoice', 'echoedvoice', 'growl', 'howl', 'hypervoice', 'metalsound', 'nobleroar', 'overdrive',
				'partingshot', 'relicsong', 'roar', 'round', 'screech', 'shadowpanic', 'sing', 'snarl', 'sparklingaria',
				'supersonic', 'uproar', 'feverpitch', 'spectralscream',
			],
			concertvenue4: [
				'laserfocus', 'luckychant', 'focusenergy', 'spotlight', 'followme', 'selfdestruct', 'explosion',
			],
		},
		changeMessage: {
			"The stunning dance makes the audience go wild!": [
				'revelationdance', 'fierydance', 'petaldance', 'dragondance', 'quiverdance', 'aquabatics',
				'swordsdance', 'featherdance',
			],
			"The song is getting the audience hyped!": [
				'boomburst', 'bugbuzz', 'chatter', 'clangingscales', 'clangoroussoul', 'clangoroussoulblaze',
				'disarmingvoice', 'echoedvoice', 'growl', 'howl', 'hypervoice', 'metalsound', 'nobleroar', 'overdrive',
				'partingshot', 'relicsong', 'roar', 'round', 'screech', 'shadowpanic', 'sing', 'snarl', 'sparklingaria',
				'supersonic', 'uproar', 'feverpitch', 'spectralscream', 'dragoncheer',
			],
			"The crowd is getting hyped!": ['drumbeating', 'firstimpression', 'workup', 'rollout', 'swagger'],
			"The audience's full attention is on the stage!": [
				'laserfocus', 'luckychant', 'focusenergy', 'spotlight', 'followme',
			],
			"The audience cheers for the explosive finish!!": ['selfdestruct', 'explosion'],
		},
		...CONCERT_VENUE,
		onSeed(pokemon) {
			pokemon.addVolatile('helpinghand');
		},
	},
	concertvenue3: {
		name: "Concert Venue 3",
		seed: 'syntheticseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Normal',
		introMessage: "Let's get HYPED!",
		naturePower: 'hypervoice',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			1.5: [
				'acid', 'acidspray', 'drumbeating', 'fakeout', 'rollout', 'firstimpression', 'dragontail',
				'circlethrow',
			],
		},
		accuracyMods: { 100: ['sing'] },
		moveMessages: {
			"Face melting!": ['acid', 'acidspray'],
			"Rock and roll!": ['rollout'],
			"An amazing drumsolo!": ['drumbeating'],
			"What an opening act!": ['firstimpression', 'fakeout'],
			"MOSHPIT!!!": ['dragontail', 'circlethrow'],
		},
		flagBoosts: { 1.5: ['sound'] },
		flagMessages: { "Loud and clear!": ['sound'] },
		fieldChange: {
			concertvenue2: ['throatchop', 'embargo', 'quash', 'slackoff', 'yawn', 'playnice', 'babydolleyes', 'tickle'],
			concertvenue4: [
				'workup', 'rollout', 'firstimpression', 'drumbeating', 'revelationdance', 'fierydance', 'petaldance',
				'dragondance', 'quiverdance', 'aquabatics', 'swordsdance', 'featherdance', 'swagger', 'laserfocus',
				'luckychant', 'focusenergy', 'dragoncheer', 'spotlight', 'followme', 'boomburst', 'bugbuzz', 'chatter',
				'clangingscales', 'clangoroussoul', 'clangoroussoulblaze', 'disarmingvoice', 'echoedvoice', 'growl',
				'howl', 'hypervoice', 'metalsound', 'nobleroar', 'overdrive', 'partingshot', 'relicsong', 'roar',
				'round', 'screech', 'shadowpanic', 'sing', 'snarl', 'sparklingaria', 'supersonic', 'uproar',
				'feverpitch', 'spectralscream', 'selfdestruct', 'explosion',
			],
		},
		changeMessage: {
			"The leadsingers voice fails...": ['throatchop'],
			"The bar is closed and the crowd does NOT like it...": ['embargo'],
			"The crowd is booing, they want action!": ['quash', 'slackoff', 'yawn'],
			"The audience is not a fan of this friendly touchy-feely stuff...": ['playnice', 'babydolleyes', 'tickle'],
			"The stunning dance makes the audience go wild!": [
				'revelationdance', 'fierydance', 'petaldance', 'dragondance', 'quiverdance', 'aquabatics',
				'swordsdance', 'featherdance',
			],
			"The song is getting the audience hyped!": [
				'boomburst', 'bugbuzz', 'chatter', 'clangingscales', 'clangoroussoul', 'clangoroussoulblaze',
				'disarmingvoice', 'echoedvoice', 'growl', 'howl', 'hypervoice', 'metalsound', 'nobleroar', 'overdrive',
				'partingshot', 'relicsong', 'roar', 'round', 'screech', 'shadowpanic', 'sing', 'snarl', 'sparklingaria',
				'supersonic', 'uproar', 'feverpitch', 'spectralscream', 'dragoncheer',
			],
			"The crowd is getting hyped!": ['drumbeating', 'firstimpression', 'workup', 'rollout', 'swagger'],
			"The audience's full attention is on the stage!": [
				'laserfocus', 'luckychant', 'focusenergy', 'spotlight', 'followme',
			],
			"The audience cheers for the explosive finish!!": ['selfdestruct', 'explosion'],
		},
		...CONCERT_VENUE,
		onSeed(pokemon) {
			pokemon.addVolatile('helpinghand');
		},
	},
	concertvenue4: {
		name: "Concert Venue 4",
		seed: 'syntheticseed',
		seedBoosts: { spa: 1 },
		mimicry: 'Normal',
		introMessage: "Let's get HYPED!",
		naturePower: 'hypervoice',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		damageMods: {
			1.5: [
				'acid', 'acidspray', 'drumbeating', 'fakeout', 'rollout', 'firstimpression', 'dragontail',
				'circlethrow',
			],
		},
		accuracyMods: { 100: ['sing'] },
		moveMessages: {
			"Face melting!": ['acid', 'acidspray'],
			"Rock and roll!": ['rollout'],
			"An amazing drumsolo!": ['drumbeating'],
			"What an opening act!": ['firstimpression', 'fakeout'],
			"MOSHPIT!!!": ['dragontail', 'circlethrow'],
		},
		flagBoosts: { 1.5: ['sound'] },
		flagMessages: { "Loud and clear!": ['sound'] },
		fieldChange: {
			concertvenue3: ['throatchop', 'embargo', 'quash', 'slackoff', 'yawn', 'playnice', 'babydolleyes', 'tickle'],
		},
		changeMessage: {
			"The leadsingers voice fails...": ['throatchop'],
			"The bar is closed and the crowd does NOT like it...": ['embargo'],
			"The crowd is booing, they want action!": ['quash', 'slackoff', 'yawn'],
			"The audience is not a fan of this friendly touchy-feely stuff...": ['playnice', 'babydolleyes', 'tickle'],
		},
		...CONCERT_VENUE,
		onDamageRoll() {
			return false;
		},
		onSeed(pokemon) {
			pokemon.addVolatile('helpinghand');
		},
	},
	backalley: {
		name: "Back Alley",
		seed: 'syntheticseed',
		seedBoosts: { atk: 1, accuracy: 1 },
		mimicry: 'Steel',
		introMessage: "Shifty eyes are all around...",
		naturePower: 'beatup',
		secretPower: { chance: 30, status: 'psn' },
		damageMods: {
			1.5: [
				'steamroller', 'smog', 'beatup', 'payday', 'infestation', 'spectralthief', 'firstimpression',
				'technoblast', 'shadowsneak', 'xscissor', 'furycutter', 'nightslash', 'sacredsword', 'airslash',
				'aerialace', 'aircutter', 'leafblade', 'razorleaf', 'slash', 'cut', 'crosspoison', 'psychocut',
				'razorshell', 'solarblade', 'behemothblade', 'ceaselessedge', 'stoneaxe', 'aquacutter', 'slashandburn',
				'hexingslash', 'hornattack', 'furyattack', 'poisonsting', 'twineedle', 'pinmissile', 'peck',
				'drillpeck', 'megahorn', 'poisonjab', 'needlearm', 'pluck', 'drillrun', 'hornleech', 'fellstinger',
				'smartstrike', 'branchpoke', 'falsesurrender', 'glaciallance', 'gildedarrow', 'gildedhelix',
				'quicksilverspear', 'dragonclaw', 'direclaw', 'shadowclaw', 'metalclaw', 'crushclaw', 'radiantclaw',
			],
		},
		accuracyMods: { 0: ['smog', 'poisongas'] },
		moveMessages: {
			"The power of science is amazing!": ['technoblast'],
			"A crowd is gathering!": ['beatup'],
			"The city smog is suffocating!": ['smog'],
			"Careful on the street!": ['steamroller'],
			"Gotta make ends meet somehow...": ['payday', 'spectralthief', 'shadowsneak'],
			"A frightening first impression!": ['firstimpression'],
			"A knife glints in the dark!": [
				'xscissor', 'furycutter', 'nightslash', 'sacredsword', 'airslash', 'aerialace', 'aircutter',
				'leafblade', 'razorleaf', 'slash', 'cut', 'crosspoison', 'psychocut', 'razorshell', 'solarblade',
				'behemothblade', 'ceaselessedge', 'stoneaxe', 'aquacutter', 'slashandburn', 'hexingslash', 'dragonclaw',
				'direclaw', 'shadowclaw', 'metalclaw', 'crushclaw',
			],
			"Better watch your back...": [
				'hornattack', 'furyattack', 'poisonsting', 'twineedle', 'pinmissile', 'peck', 'drillpeck', 'megahorn',
				'poisonjab', 'needlearm', 'pluck', 'drillrun', 'hornleech', 'fellstinger', 'smartstrike', 'branchpoke',
				'falsesurrender', 'glaciallance', 'gildedarrow', 'gildedhelix', 'quicksilverspear',
			],
		},
		typeMods: { Dark: ['firstimpression'] },
		typeBoosts: { 1.5: ['Dark'], 1.3: ['Poison', 'Bug', 'Steel'], 0.5: ['Fairy'] },
		typeMessages: {
			"Street rules!": ['Dark'],
			"The right tool for the job!": ['Steel'],
			"In the cracks and the walls!": ['Bug'],
			"All kinds of pollution strengthened the attack!": ['Poison'],
			"This is no place for fairytales...": ['Fairy'],
		},
		typeConditions: { physical: ['Dark'] },
		fieldChange: { city: ['uproar', 'hypervoice', 'echoedvoice', 'boomburst'] },
		changeMessage: { "Cops! Everyone scatter!": ['uproar', 'hypervoice', 'echoedvoice', 'boomburst'] },
		onEntry(pokemon) {
			if (pokemon.hasAbility(['pickpocket', 'merciless'])) {
				this.add('-message', "Merciless cutpurses get ready to strike!");
				this.boost({ atk: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('magician')) {
				this.add('-message', "The street magician plays its tricks!");
				this.boost({ spa: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['anticipation', 'forewarn'])) {
				this.add('-message', `${pokemon.name} is getting ready to defend itself!`);
				this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('rattled')) {
				this.add('-message', `The gloomy backalley makes ${pokemon.name} ready to bolt!`);
				this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (!pokemon.hasAbility('frisk') || pokemon.item) return;
			for (const foe of pokemon.foes()) {
				if (!foe.item || foe.volatiles['substitute'] || foe.hasAbility('stickyhold')) continue;
				const item = foe.takeItem(pokemon);
				if (!item) continue;
				this.add('-message', "Don't mind if I do!");
				if (!pokemon.setItem(item)) {
					foe.item = item.id;
					continue;
				}
				this.add('-item', pokemon, item, '[from] ability: Frisk', `[of] ${foe}`);
				break;
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'defiant' && boost.atk) boost.atk = 3;
			if (effect?.id === 'download') {
				let stat: BoostID;
				for (stat in boost) boost[stat]! *= 2;
			}
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('hustle')) return this.chainModify(7, 6);
		},
		onModifyAccuracy(accuracy, target, source, move) {
			if (typeof accuracy === 'number' && source.hasAbility('hustle') && move.category === 'Physical') {
				return this.chainModify(0.8375);
			}
		},
		onBasePower(basePower, source, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['thief', 'covet']) && target.item && !source.item &&
				!target.volatiles['substitute'] && !target.hasAbility('stickyhold')) {
				return this.chainModify(2);
			}
		},
		onModifyMovePriority: -2,
		onModifyMove(move, pokemon) {
			if (pokemon.hasAbility('stench') &&
				!this.dex.moves.get(move.id).secondaries?.some(secondary => secondary.volatileStatus === 'flinch')) {
				for (const secondary of move.secondaries || []) {
					if (secondary.volatileStatus === 'flinch') secondary.chance = 20;
				}
			}
			if (this.dex.countsAs('Moves', move.id, 'nastyplot')) move.boosts = { spa: 3 };
			if (this.dex.countsAs('Moves', move.id, 'snarl')) move.secondaries = [{ chance: 100, boosts: { spa: -2 } }];
			if (this.dex.countsAs('Moves', move.id, 'smokescreen')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'faketears')) move.boosts = { spd: -3 };
			if (this.dex.countsAs('Moves', move.id, 'partingshot')) {
				move.onHit = function (target, source) {
					if (!this.boost({ atk: -2, spa: -2 }, target, source) && !target.hasAbility('mirrorarmor')) {
						delete move.selfSwitch;
					}
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'corrosivegas')) move.boosts = { atk: -1, def: -1, spa: -1, spd: -1, spe: -1 };
			if (this.dex.countsAs('Moves', move.id, 'poisongas')) move.status = 'tox' as ID;
			if (this.dex.countsAs('Moves', move.id, 'smog')) move.secondaries = [{ chance: 40, status: 'tox' }];
		},
		onAfterMove(source, target, move) {
			if (!target || this.lastSuccessfulMoveThisTurn !== move.id || !source.hp) return;
			if (this.dex.countsAs('Moves', move.id, 'pursuit') && !target.hp) this.boost({ spe: 1 }, source, source, move);
			if (!target.hp) return;
			if (this.dex.countsAs('Moves', move.id, 'trick') && this.boost({ spa: -1 }, target, source, move)) {
				this.boost({ spa: 1 }, source, source, move);
			}
			if (this.dex.countsAs('Moves', move.id, 'switcheroo') && this.boost({ atk: -1 }, target, source, move)) {
				this.boost({ atk: 1 }, source, source, move);
			}
		},
		onTryHealPriority: 1,
		onTryHeal(damage, target) {
			if (damage < target.maxhp) return Math.floor(damage * 0.67);
		},
		onPrepareHit(source, target, move) {
			const snatcher = this.getAllActive().find(pokemon => pokemon !== source && pokemon.volatiles['snatch']);
			if (snatcher && move.flags['snatch'] && !move.isZ && !move.isMax && move.sourceEffect !== 'snatch') {
				this.boost({ [this.sample(['atk', 'def', 'spa', 'spd', 'spe'])]: 2 }, snatcher, snatcher);
			}
		},
	},
	city: {
		name: "City",
		seed: 'syntheticseed',
		seedBoosts: { atk: 1, accuracy: 1 },
		mimicry: 'Normal',
		introMessage: "The streets are busy...",
		naturePower: 'smog',
		secretPower: { chance: 30, status: 'psn' },
		damageMods: { 1.5: ['steamroller', 'smog', 'beatup', 'payday', 'firstimpression', 'technoblast'] },
		accuracyMods: { 0: ['smog', 'poisongas'] },
		moveMessages: {
			"The power of science is amazing!": ['technoblast'],
			"A crowd is gathering!": ['beatup'],
			"The city smog is suffocating!": ['smog'],
			"Careful on the street!": ['steamroller'],
			"Working 9 to 5 for this!": ['payday'],
			"An overwhelming first impression!": ['firstimpression'],
		},
		typeMods: { Normal: ['firstimpression'] },
		typeBoosts: { 1.5: ['Normal'], 1.3: ['Poison', 'Bug', 'Steel'] },
		typeMessages: {
			"The hustle and bustle of the city!": ['Normal'],
			"The power of science is amazing!": ['Steel'],
			"In the cracks and the walls!": ['Bug'],
			"All kinds of pollution strengthened the attack!": ['Poison'],
		},
		typeConditions: { physical: ['Normal'] },
		fieldChange: { backalley: ['thief', 'covet', 'pursuit'] },
		changeMessage: { "The criminal ran into a backalley!": ['thief', 'covet', 'pursuit'] },
		onEntry(pokemon) {
			if (pokemon.hasAbility('earlybird')) {
				this.add('-message', "The early bird catches the worm!");
				this.boost({ atk: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('bigpecks')) this.boost({ def: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility(['rattled', 'pickup'])) {
				this.add('-message', pokemon.hasAbility('rattled') ? `The busy city is rattling ${pokemon.name}!` :
					`${pokemon.name} is picking up speed!`);
				this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility('cloudnine')) this.boost({ def: 1, spd: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('frisk') && pokemon.foes().length) {
				this.add('-message', "Just a routine inspection.");
				for (const foe of pokemon.foes()) this.boost({ spd: -1 }, foe, pokemon, pokemon.getAbility());
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'competitive' && boost.spa) boost.spa = 3;
			if (effect?.id === 'download') {
				let stat: BoostID;
				for (stat in boost) boost[stat]! *= 2;
			}
		},
		onModifyAtk(atk, source) {
			if (source.hasAbility('hustle')) return this.chainModify(7, 6);
		},
		onModifyAccuracy(accuracy, target, source, move) {
			if (typeof accuracy === 'number' && source.hasAbility('hustle') && move.category === 'Physical') {
				return this.chainModify(0.8375);
			}
		},
		onModifyMovePriority: -2,
		onModifyMove(move, pokemon) {
			if (pokemon.hasAbility('stench') &&
				!this.dex.moves.get(move.id).secondaries?.some(secondary => secondary.volatileStatus === 'flinch')) {
				for (const secondary of move.secondaries || []) {
					if (secondary.volatileStatus === 'flinch') secondary.chance = 20;
				}
			}
			if (this.dex.countsAs('Moves', move.id, 'workup')) move.boosts = { atk: 2, spa: 2 };
			if (this.dex.countsAs('Moves', move.id, 'autotomize')) move.boosts = { spe: 3 };
			if (this.dex.countsAs('Moves', move.id, 'smokescreen')) move.boosts = { accuracy: -2 };
			if (this.dex.countsAs('Moves', move.id, 'shiftgear')) move.boosts = { atk: 2, spe: 2 };
			if (this.dex.countsAs('Moves', move.id, 'corrosivegas')) move.boosts = { atk: -1, def: -1, spa: -1, spd: -1, spe: -1 };
			if (this.dex.countsAs('Moves', move.id, 'poisongas')) move.status = 'tox' as ID;
			if (this.dex.countsAs('Moves', move.id, 'smog')) move.secondaries = [{ chance: 40, status: 'tox' }];
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'recycle') && this.lastSuccessfulMoveThisTurn === move.id && source.hp &&
				this.boost({ [this.sample(['atk', 'def', 'spa', 'spd', 'spe'])]: 1 }, source, source, move)) {
				this.add('-message', "Reduce, reuse, recycle!");
			}
		},
	},
	deuxfinalis: {
		name: "Deux Finalis",
		seed: 'magicalseed',
		seedBoosts: { def: 1, spd: 1, spe: 1 },
		mimicry: 'Normal',
		introMessage: "Purifying mediums line the arena...",
		naturePower: 'smellingsalts',
		secretPower: { chance: 30, status: 'ptr' },
		damageMods: {
			2: ['doomdesire', 'lightofruin', 'oblivionwing', 'saltcure'],
			1.5: [
				'hyperspacefury', 'hyperspacehole', 'spacialrend', 'roaroftime', 'eternabeam', 'dynamaxcannon',
				'shadowforce', 'phantomforce', 'bittermalice', 'judgment', 'ancientpower', 'diamondstorm',
				'shadowsneak', 'bitterblade', 'technoblast', 'multipulse', 'lusterpurge', 'terastarstorm', 'shadowclaw',
				'shadowball', 'coldtruth', 'hydrovortex', 'flashcannon',
			],
			1.2: ['darkpulse', 'nightdaze', 'brine', 'radiantclaw'],
		},
		accuracyMods: { 100: ['darkvoid', 'nightdaze', 'diamondstorm', 'scaleshot', 'ruination'] },
		moveMessages: {
			"The dimensions' barrier was torn apart!": [
				'hyperspacefury', 'hyperspacehole', 'spacialrend', 'roaroftime', 'eternabeam', 'dynamaxcannon',
			],
			"The distortion above strengthened the attack!": [
				'shadowball', 'shadowclaw', 'darkpulse', 'shadowsneak', 'nightdaze', 'bittermalice', 'bitterblade',
				'shadowforce', 'phantomforce',
			],
			"The Lord's judgment is swift and merciless!": ['judgment', 'coldtruth'],
			"The world was flooded!": ['hydrovortex'],
			"All shall end...": ['lightofruin', 'doomdesire', 'oblivionwing'],
			"The salt assimilated the target!": ['saltcure'],
			"The purifying mediums merged with the attack!": [
				'technoblast', 'ancientpower', 'brine', 'diamondstorm', 'lusterpurge', 'terastarstorm', 'flashcannon',
			],
		},
		typeBoosts: { 1.5: ['Dark', 'Dragon', 'Fairy'] },
		typeMessages: {
			"The darkness is here...": ['Dark'],
			"The purifying mediums merged with the attack!": ['Fairy'],
			"The legendary energy resonated with the attack!": ['Dragon'],
		},
		typeConditions: { special: ['Fairy'] },
		onEntry(pokemon) {
			if (pokemon.hasAbility('neutralizinggas')) {
				for (const active of this.getAllActive()) active.clearBoosts();
				this.add('-clearallboost');
				this.add('-message', "All stat changes have been cleared!");
			}
			if (pokemon.hasAbility('rattled')) this.boost({ spe: 1 }, pokemon, pokemon, pokemon.getAbility());
			if (pokemon.hasAbility('pressure')) {
				this.add('-message', `${pokemon.name} is exerting its pressure!`);
				for (const foe of pokemon.foes()) this.boost({ def: -1, spd: -1 }, foe, pokemon, pokemon.getAbility());
			}
			if (pokemon.hasAbility(['unnerve', 'asoneglastrier', 'asonespectrier'])) {
				for (const foe of pokemon.foes()) this.boost({ spe: -1 }, foe, pokemon, pokemon.getAbility());
			}
		},
		onWeatherChange(target, source) {
			if (!this.field.isWeather('primordialsea')) return;
			this.add('-message', "The salt world was flooded!");
			this.field.addPseudoWeather('dimensionalfield', source);
			this.field.pseudoWeather['rejuvenationfields'].backup = 'deuxfinalis';
			this.field.pseudoWeather['dimensionalfield'].flooded = true;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Fairy') return 0;
			if (move.type === 'Ghost' && type === 'Rock') return -1;
			if (target?.hasItem('souldew') && ['Latias', 'Latios'].includes(target.baseSpecies.baseSpecies) &&
				['Ghost', 'Dark'].includes(move.type)) {
				return type === target.getTypes()[0] ? -1 : 0;
			}
		},
		onAccuracy(accuracy, target, source) {
			if (source.hasAbility('darkaura')) return true;
		},
		onModifyDef(def, target, source) {
			if (!target.hasAbility('swordofruin') && target.allies().some(ally => ally.hasAbility('swordofruin'))) {
				this.chainModify(4, 3);
			}
			if (target.hasAbility('marvelscale') && !target.status) this.chainModify(1.5);
			if (target.hasAbility('tabletsofruin') && source?.status === 'ptr') this.chainModify(1.3);
			if ((target.hasType(['Dragon', 'Normal', 'Dark']) ||
				target.hasAbility(['purifyingsalt', 'fairyaura', 'aurabreak', 'darkaura'])) &&
				!source?.hasAbility(['beadsofruin', 'swordofruin']) && !this.field.isWeather(['raindance', 'primordialsea']) &&
				!source?.alliesAndSelf().some(ally => ally.hasAbility('damp'))) {
				this.chainModify(1.3);
			}
		},
		onModifySpD(spd, target, source) {
			if (target.hasAbility('vesselofruin') && source?.status === 'ptr') this.chainModify(1.3);
			if (!target.hasAbility('beadsofruin') && target.allies().some(ally => ally.hasAbility('beadsofruin'))) {
				this.chainModify(4, 3);
			}
			if ((target.hasType(['Dragon', 'Normal', 'Dark']) ||
				target.hasAbility(['purifyingsalt', 'fairyaura', 'aurabreak', 'darkaura'])) &&
				!source?.hasAbility(['beadsofruin', 'swordofruin']) && !this.field.isWeather(['raindance', 'primordialsea']) &&
				!source?.alliesAndSelf().some(ally => ally.hasAbility('damp'))) {
				return this.chainModify(1.3);
			}
		},
		onBasePower(basePower, source, target, move) {
			const aura = move.type === 'Dark' ? 'darkaura' : move.type === 'Fairy' ? 'fairyaura' : '';
			if (aura && source.foes().some(foe => foe.hasAbility(aura)) &&
				!source.alliesAndSelf().some(ally => ally.hasAbility(aura)) &&
				!this.getAllActive().some(active => active.hasAbility('aurabreak'))) {
				this.chainModify([4096, 5448]);
			}
			if (source.allies().some(ally => ally.hasAbility('powerspot'))) this.chainModify(15, 13);
			if (source.hasAbility('beadsofruin') && target.status === 'ptr') this.chainModify(1.3);
			if (move.type === 'Normal' || (move.type === 'Water' && target.hp <= Math.floor(target.maxhp / 2)) ||
				(move.type === 'Rock' && target.hasType(['Water', 'Steel']))) {
				this.chainModify(1.5);
			}
			if ((this.dex.countsAs('Moves', move.id, 'smellingsalts') && target.status !== 'par') ||
				(this.dex.countsAs('Moves', move.id, 'brine') && target.hp * 2 > target.maxhp)) {
				this.chainModify(2);
			}
		},
		onChangeBoost(boost, target, source, effect) {
			if (effect?.id === 'soulheart') boost.atk = 1;
			if (!['grimneigh', 'chillingneigh', 'asoneglastrier', 'asonespectrier'].includes(effect?.id)) return;
			let stat: BoostID;
			for (stat in boost) boost[stat]! *= 2;
		},
		onModifyMove(move, pokemon, defender) {
			if (this.dex.countsAs('Moves', move.id, ['judgment', 'multiattack', 'technoblast']) && defender) {
				move.category = pokemon.getStat('atk', false, true) - defender.getStat('def', false, true) >
					pokemon.getStat('spa', false, true) - defender.getStat('spd', false, true) ? 'Physical' : 'Special';
			}
			if (this.dex.countsAs('Moves', move.id, 'glare')) move.status = 'ptr' as ID;
			if (this.dex.countsAs('Moves', move.id, ['freezingglare', 'bitterblade'])) {
				move.secondaries = [
					...(move.secondaries || []).filter(secondary => !secondary.status), { chance: 100, status: 'ptr' },
				];
			}
			if (this.dex.countsAs('Moves', move.id, 'scaleshot')) move.selfBoost = { boosts: { spe: 1 } };
			if (this.dex.countsAs('Moves', move.id, 'clangingscales')) delete move.selfBoost;
			if (this.dex.countsAs('Moves', move.id, 'clangoroussoul')) {
				move.onTry = function (source) {
					if (source.hp <= Math.floor(source.maxhp / 4) || source.maxhp === 1) return false;
				};
				move.onHit = function (user) {
					this.directDamage(Math.floor(user.maxhp / 4));
				};
			}
			if (this.dex.countsAs('Moves', move.id, 'purify')) {
				move.onHit = function (target, source) {
					const cured = target.cureStatus();
					const healed = !!this.heal(Math.ceil(source.maxhp * 0.5), source);
					if (cured) this.boost({ def: 1, spd: 1 }, source, source, move);
					return cured || healed;
				};
			}
		},
		onChargeMovePriority: 1,
		onChargeMove(pokemon, target, move) {
			if (this.dex.countsAs('Moves', move.id, ['phantomforce', 'shadowforce'])) {
				this.attrLastMove('[still]');
				this.addMove('-anim', pokemon, move.name, target);
				return false;
			}
		},
		onAfterMove(source, target, move) {
			if (this.dex.countsAs('Moves', move.id, 'luckychant') && this.lastSuccessfulMoveThisTurn === move.id) {
				source.side.addSideCondition('mist', source, move);
			}
		},
		onAfterMoveSecondarySelf(source, target, move) {
			if (source.hasAbility('darkaura') && move.totalDamage && source.hp) {
				this.heal(move.totalDamage / 3, source, source, source.getAbility());
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'saltcure') return target.baseMaxhp / (target.hasType(['Water', 'Steel']) ? 4 : 8);
		},
		onResidualOrder: 29,
		onResidualSubOrder: 9,
		onDamagingHit(damage, target, source, move) {
			if (this.dex.countsAs('Moves', move.id, ['bittermalice', 'ruination', 'oblivionwing']) ||
				(source.hasAbility('swordofruin') && !target.hasAbility('shielddust') && !target.hasItem('covertcloak'))) {
				target.trySetStatus('ptr', source);
			}
			if (target.hasAbility('perishbody') && this.checkMoveMakesContact(move, source, target)) {
				source.trySetStatus('ptr', target);
			}
		},
		onResidual(pokemon) {
			if (pokemon.status === 'ptr' && !pokemon.alliesAndSelf().some(ally => ally.hasAbility('fairyaura'))) {
				this.boost({ spe: -1 }, pokemon);
			}
			if (pokemon.hp >= pokemon.maxhp) return;
			if (pokemon.hasAbility('gluttony')) {
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				this.add('-message', `${pokemon.name} started devouring its surroundings!`);
			}
			if (pokemon.hasAbility('purifyingsalt')) {
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon, pokemon.getAbility());
				this.add('-message', `${pokemon.name} repaired itself using the surrounding salt!`);
			}
		},
		onModifyAtk(atk, source) {
			if (!source.hasAbility('tabletsofruin') && source.allies().some(ally => ally.hasAbility('tabletsofruin'))) {
				return this.chainModify(4, 3);
			}
		},
		onModifySpA(spa, source) {
			if (!source.hasAbility('vesselofruin') && source.allies().some(ally => ally.hasAbility('vesselofruin'))) {
				return this.chainModify(4, 3);
			}
		},
		onModifyCritRatio(critRatio, source) {
			if (source.volatiles['dragoncheer']) return critRatio + 1;
		},
		onSeed(pokemon) {
			if (!pokemon.hasAbility(['goodasgold', 'soundproof'])) pokemon.addVolatile('perishsong');
		},
	},
};
