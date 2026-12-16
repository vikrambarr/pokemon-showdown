export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	chifocus: {
		onAllyModifyCritRatio(ratio, pokemon) {
			if (pokemon.alliesAndSelf().find(ally => ally.hasAbility('chifocus')) !== this.effectState.target) return;
			return this.field.pseudoWeather['beach'] ? 4 : ratio + 2;
		},
		flags: {},
		name: "Chi Focus",
		shortDesc: "Raises the critical-hit ratio of the user's side by two stages.",
	},
	coalfurnace: {
		onTryHit(target, source, move) {
			if (target !== source && move.type === 'Rock') {
				target.addVolatile('coalfurnace');
				this.add('-immune', target, '[from] ability: Coal Furnace');
				return null;
			}
		},
		condition: {
			noCopy: true,
			onStart(target) {
				this.add('-start', target, 'ability: Coal Furnace');
			},
			onEnd(target) {
				this.add('-end', target, 'ability: Coal Furnace');
			},
			onBasePower(basePower, pokemon, target, move) {
				if (pokemon.hasAbility('coalfurnace') && move.type === 'Fire') return this.chainModify(1.5);
			},
		},
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			const pseudoWeather = this.field.pseudoWeather;
			if (pseudoWeather['volcanicfield'] || pseudoWeather['infernalfield'] || pseudoWeather['rockyfield'] ||
				pseudoWeather['cave'] || pseudoWeather['volcanictop']) {
				pokemon.addVolatile('coalfurnace');
				this.boost({ spe: 1 }, pokemon);
			}
		},
		flags: { breakable: 1 },
		name: "Coal Furnace",
		shortDesc: "Absorbs Rock moves, powering up Fire moves by 50% until switched out.",
	},
	deadeye: {
		onModifyCritRatio(critRatio) {
			return critRatio + 1;
		},
		onModifyDamage(damage, source, target, move) {
			if (target.getMoveHitData(move).crit) return this.chainModify(1.5);
		},
		flags: {},
		name: "Deadeye",
		shortDesc: "Raises the user's critical-hit ratio by one stage and boosts critical-hit damage by 50%.",
	},
	defragment: {
		onStart(pokemon) {
			if (this.field.pseudoWeather['glitchfield']) {
				this.boost({ def: 1, spd: 1 }, pokemon);
				return;
			}
			let atk = 0;
			let spa = 0;
			for (const foe of pokemon.foes()) {
				atk += foe.getStat('atk', false, true);
				spa += foe.getStat('spa', false, true);
			}
			const pseudoWeather = this.field.pseudoWeather;
			const boost = pseudoWeather['factoryfield'] || pseudoWeather['city'] || pseudoWeather['backalley'] ? 2 : 1;
			this.boost(spa > atk ? { spd: boost } : { def: boost }, pokemon);
		},
		onSourceAccuracy() {
			return true;
		},
		flags: {},
		name: "Defragment",
		shortDesc: "On entry, raises the defense matching the foes' stronger offense. Its moves cannot miss.",
	},
	desserttray: {
		onResidualOrder: 5,
		onResidual(pokemon) {
			for (const ally of pokemon.alliesAndSelf()) this.heal(ally.baseMaxhp / 16, ally, pokemon);
		},
		flags: {},
		name: "Dessert Tray",
		shortDesc: "At the end of each turn, heals the user and its allies by 1/16 of their maximum HP.",
	},
	extrafluffymane: {
		onAnyModifyDamage(damage, source, target) {
			if (target.alliesAndSelf().find(ally => ally.hasAbility('extrafluffymane')) === this.effectState.target) {
				return this.chainModify(0.75);
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (target.hp && source.hp && this.checkMoveMakesContact(move, source, target)) {
				if (source.addVolatile('partiallytrapped', target, this.dex.getActiveMove('bind'))) {
					source.volatiles['partiallytrapped'].duration = 5;
				}
			}
		},
		flags: { breakable: 1 },
		name: "Extra-Fluffy Mane",
		shortDesc: "The user's side takes 25% less damage. Contact attackers are bound for five turns.",
	},
	foamspray: {
		onDamagingHit(damage, target) {
			const pseudoWeather = this.field.pseudoWeather;
			const def = pseudoWeather['watersurface'] || pseudoWeather['swampfield'] || pseudoWeather['murkwatersurface'] ? -2 : -1;
			for (const pokemon of target.adjacentFoes().concat(target.adjacentAllies())) this.boost({ def }, pokemon, target);
		},
		flags: {},
		name: "Foam Spray",
		shortDesc: "When hit, lowers the Defense of all adjacent Pokémon.",
	},
	gravitycontrol: {
		onStart(pokemon) {
			this.field.addPseudoWeather('gravity', pokemon);
		},
		onAirborne(relayVar, pokemon) {
			if (pokemon.volatiles['ingrain'] || pokemon.volatiles['smackdown'] || pokemon.hasItem('ironball')) return;
			if (this.activeMove?.ignoreAbility && this.activePokemon !== pokemon) return;
			return true;
		},
		flags: { breakable: 1 },
		name: "Gravity Control",
		shortDesc: "Sets Gravity on entry and can levitate even under Gravity.",
	},
	hotshot: {
		onAnyInvulnerabilityPriority: 1,
		onAnyInvulnerability(target, source, move) {
			if (move && (source === this.effectState.target || target === this.effectState.target)) return 0;
		},
		onAnyAccuracy(accuracy, target, source, move) {
			if (move && (source === this.effectState.target || target === this.effectState.target)) return true;
			return accuracy;
		},
		onBasePower(basePower, pokemon, target, move) {
			if ([
				'electroball', 'highjumpkick', 'jumpkick', 'rollingkick', 'doublekick', 'triplekick', 'lowkick', 'blazekick',
				'shadowball', 'energyball', 'bulletseed', 'mudshot', 'iceball', 'megakick', 'weatherball', 'barrage', 'gunkshot',
				'mistball', 'rockblast', 'mirrorshot', 'gyroball', 'anchorshot', 'pollenpuff', 'tropkick', 'snipeshot', 'tarshot',
				'pyroball', 'scaleshot', 'thunderouskick', 'axekick', 'alphashot', 'stackingshot',
			].includes(move.id)) return this.chainModify(1.3);
		},
		flags: {},
		name: "Hotshot",
		shortDesc: "Moves used by or against the user cannot miss. Its ball, kick, and shot moves are 30% stronger.",
	},
	inexorable: {
		onBasePowerPriority: 21,
		onBasePower(basePower, pokemon, target, move) {
			if (!target.moveThisTurn) return this.chainModify(1.3);
		},
		flags: {},
		name: "Inexorable",
		shortDesc: "Boosts moves by 30% if the target has not moved yet.",
	},
	invigorate: {
		onAllyTryHeal(this: Battle, amount: number, target: Pokemon) {
			if (target.alliesAndSelf().find(ally => ally.hasAbility('invigorate')) === this.effectState.target) {
				return Math.floor(amount * 1.2);
			}
		},
		flags: {},
		name: "Invigorate",
		shortDesc: "The user and its allies receive 20% more healing.",
	},
	junglebeat: {
		onModifyMove(move) {
			if (move.type === 'Grass') move.flags.sound = move.flags.bypasssub = 1;
		},
		onBasePower(basePower, pokemon, target, move) {
			if (!move.flags.sound) return;
			return this.chainModify([
				'bigtoparena', 'cave', 'concertvenue1', 'concertvenue2', 'concertvenue3', 'concertvenue4', 'forestfield',
			].some(id => this.field.pseudoWeather[id]) ? 1.5 : 1.3);
		},
		onSourceModifyDamage(damage, source, target, move) {
			if (move.flags.sound) return this.chainModify(0.5);
		},
		flags: { breakable: 1 },
		name: "Jungle Beat",
		shortDesc: "Grass moves become sound moves. Boosts sound moves by 30% and halves incoming sound damage.",
	},
	libero: {
		inherit: true,
		onPrepareHit(source, target, move) {
			if (move.hasBounced || move.flags['futuremove'] || move.sourceEffect === 'snatch' || move.callsMove) return;
			const type = move.type;
			if (type && type !== '???' && source.getTypes().join() !== type) {
				if (!source.setType(type)) return;
				this.add('-start', source, 'typechange', type, '[from] ability: Libero');
			}
		},
	},
	lunaridol: {
		onModifySpAPriority: 5,
		onModifySpA(atk, attacker) {
			if (['hail', 'snowscape'].includes(attacker.effectiveWeather())) return this.chainModify(1.5);
		},
		onBasePowerPriority: 21,
		onBasePower(basePower, pokemon, target, move) {
			if (move.type === 'Ice') return this.chainModify(1.5);
		},
		onAirborne(relayVar, pokemon) {
			if (this.field.pseudoWeather['gravity'] || pokemon.volatiles['ingrain'] || pokemon.volatiles['smackdown']) return;
			if (pokemon.hasItem('ironball') || (this.activeMove?.ignoreAbility && this.activePokemon !== pokemon)) return;
			return true;
		},
		onImmunity(type) {
			if (type === 'hail') return false;
		},
		flags: { breakable: 1 },
		name: "Lunar Idol",
		shortDesc: "Grants effects of Levitate. x1.5 Sp. Atk in Hail and Snow. x1.5 power to Ice-type moves.",
	},
	memoryleak: {
		onAfterEachBoost(boost, target, source, effect) {
			if (effect?.id === 'memoryleak' || (source && source !== target)) return;
			const boosts: SparseBoostsTable = {};
			for (const stat in boost) {
				const amount = boost[stat as BoostID]!;
				if (amount > 0) boosts[stat as BoostID] = amount;
			}
			if (Object.keys(boosts).length) {
				for (const ally of target.adjacentAllies()) this.boost(boosts, ally, target, this.effect);
			}
		},
		flags: {},
		name: "Memory Leak",
		shortDesc: "Copies the user's stat increases to its ally.",
	},
	pollenflight: {
		onResidualOrder: 10,
		onResidual(pokemon) {
			for (const foe of pokemon.foes()) {
				if (foe.hasType('Grass')) continue;
				const damage = this.damage(foe.baseMaxhp / (foe.volatiles['leechseed'] ? 32 : 16), foe, pokemon);
				if (damage) this.heal(damage, pokemon, foe, this.dex.conditions.get('drain'));
			}
		},
		flags: {},
		name: "Pollenflight",
		shortDesc: "Drains 1/16 of each non-Grass foe's maximum HP per turn, or 1/32 if seeded.",
	},
	protectiverime: {
		onAfterMove(pokemon, target, move) {
			if (move.flags.sound && pokemon.moveThisTurnResult &&
				pokemon.side.addSideCondition('auroraveil', pokemon, this.effect)) {
				pokemon.side.sideConditions['auroraveil'].duration = 2;
			}
		},
		onAnyTryHit(target, source, move) {
			if (move.flags.sound && source === this.effectState.target && source !== target && source.isAlly(target)) return null;
		},
		flags: {},
		name: "Protective Rime",
		shortDesc: "Successful sound moves set Aurora Veil for two turns. Allies are immune to the user's sound moves.",
	},
	protean: {
		inherit: true,
		onPrepareHit(source, target, move) {
			if (move.hasBounced || move.flags['futuremove'] || move.sourceEffect === 'snatch' || move.callsMove) return;
			const type = move.type;
			if (type && type !== '???' && source.getTypes().join() !== type) {
				if (!source.setType(type)) return;
				this.add('-start', source, 'typechange', type, '[from] ability: Protean');
			}
		},
	},
	quakeproof: {
		onAnyModifyDamage(damage, source, target, move) {
			if (move.type === 'Ground' &&
				target.alliesAndSelf().find(ally => ally.hasAbility('quakeproof')) === this.effectState.target) {
				return this.chainModify(0.5);
			}
		},
		flags: { breakable: 1 },
		name: "Quakeproof",
		shortDesc: "The user's side takes half damage from Ground moves.",
	},
	reflector: {
		onStart(pokemon) {
			const foes = pokemon.side.foe.active;
			let target = foes[foes.length - 1 - pokemon.position];
			if (!target?.hp) target = pokemon.foes()[0];
			if (!target) return;
			this.effectState.types = target.terastallized && target.terastallized !== 'Stellar' ?
				[target.terastallized] : target.types.slice(0, 2);
			pokemon.apparentType = pokemon.getTypes().join('/');
			this.add('-start', pokemon, 'typechange', pokemon.apparentType, '[from] ability: Reflector');
		},
		onModifyMove(move) {
			if (move.id !== 'reflecttype') return;
			const reflector = this.effectState;
			move.onHit = function (target, source) {
				if (source.terastallized) return false;
				const types = target.terastallized && target.terastallized !== 'Stellar' ?
					[target.terastallized] : target.types.slice(0, 2);
				if (reflector.types?.join() === types.join()) return false;
				reflector.types = types;
				source.apparentType = source.getTypes().join('/');
				this.add('-start', source, 'typechange', source.apparentType, '[from] ability: Reflector');
			};
		},
		onModifyType(move, source, target) {
			if (move.id !== 'mirrorbeam') return;
			move.type = source.baseSpecies.types[0];
			if (!target?.hp) return;
			let bestEffectiveness = -Infinity;
			for (const type of [...(this.effectState.types || []), move.type]) {
				if (!target.runImmunity(type)) continue;
				const effectiveness = this.dex.getEffectiveness(type, target);
				if (effectiveness > bestEffectiveness) {
					move.type = type;
					bestEffectiveness = effectiveness;
				}
			}
		},
		onType(types) {
			if (this.effectState.types) return [...new Set([...types, ...this.effectState.types])];
		},
		onEffectiveness(typeMod, target, type, move) {
			if (!target || this.suppressingAbility(target)) return;
			if (move.type === type && this.effectState.types?.includes(type)) return -1;
		},
		flags: {},
		name: "Reflector",
		shortDesc: "On entry, gains the foe's types. Each copied type resists itself. Reflect Type refreshes them.",
	},
	resuscitation: {
		onBeforeFaint(pokemon) {
			if (!['parasaevian', 'parasectaevian'].includes(pokemon.baseSpecies.id)) return;
			this.add('-ability', pokemon, 'Resuscitation');
			pokemon.formeChange(pokemon.baseSpecies.name + '-Zombie', this.effect, true);
			pokemon.faintQueued = false;
			pokemon.hp = pokemon.maxhp;
			this.add('-heal', pokemon, pokemon.getHealth, '[from] ability: Resuscitation');
			if (this.field.pseudoWeather['hauntedfield']) {
				let stat: BoostID;
				for (stat in pokemon.boosts) {
					if (pokemon.boosts[stat] < 0) pokemon.boosts[stat] = 0;
				}
				this.add('-clearnegativeboost', pokemon, '[silent]');
			}
			return false;
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, cantsuppress: 1 },
		name: "Resuscitation",
		shortDesc: "Paras-Aevian or Parasect-Aevian only: allows the Pokémon to revive at full health.",
	},
	saccharinenectar: {
		onStart(pokemon) {
			if (pokemon.m.saccharineNectar) return;
			pokemon.m.saccharineNectar = true;
			for (const foe of pokemon.foes()) this.boost({ spe: -1 }, foe, pokemon);
		},
		flags: {},
		name: "Saccharine Nectar",
		shortDesc: "On its first entry each battle, lowers opposing Pokémon's Speed by one stage.",
	},
	solaridol: {
		onModifyAtkPriority: 5,
		onModifyAtk(atk, attacker) {
			if (['sunnyday', 'desolateland'].includes(attacker.effectiveWeather())) return this.chainModify(1.5);
		},
		onBasePowerPriority: 21,
		onBasePower(basePower, pokemon, target, move) {
			if (move.type === 'Fire') return this.chainModify(1.5);
		},
		onAirborne(relayVar, pokemon) {
			if (this.field.pseudoWeather['gravity'] || pokemon.volatiles['ingrain'] || pokemon.volatiles['smackdown']) return;
			if (pokemon.hasItem('ironball') || (this.activeMove?.ignoreAbility && this.activePokemon !== pokemon)) return;
			return true;
		},
		flags: { breakable: 1 },
		name: "Solar Idol",
		shortDesc: "Grants effects of Levitate. x1.5 Atk in Sun. x1.5 power to Fire-type moves.",
	},
	souleater: {
		onTryHit(target, source, move) {
			if (source !== target && (move.type === 'Ghost' || (move.type === 'Dark' &&
				(this.field.pseudoWeather['dimensionalfield'] || this.field.pseudoWeather['infernalfield'])))) {
				if (!this.heal(target.baseMaxhp / 4, target)) this.add('-immune', target, '[from] ability: Soul Eater');
				return null;
			}
		},
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			const pseudoWeather = this.field.pseudoWeather;
			if (pseudoWeather['hauntedfield'] || pseudoWeather['dimensionalfield'] || pseudoWeather['deuxfinalis'] ||
				pseudoWeather['infernalfield']) {
				this.heal(pokemon.baseMaxhp / 16);
			}
		},
		flags: { breakable: 1 },
		name: "Soul Eater",
		shortDesc: "Absorbs Ghost attacks to restore one quarter of the user's maximum HP.",
	},
	swornduty: {
		onSwitchInPriority: -2,
		onStart(pokemon) {
			for (const ally of pokemon.adjacentAllies()) this.heal(ally.baseMaxhp / 4, ally, pokemon);
		},
		flags: {},
		name: "Sworn Duty",
		shortDesc: "On entry, restores one quarter of the ally's maximum HP.",
	},
	waterbarrage: {
		onResidualOrder: 10,
		onResidual(pokemon) {
			for (const foe of pokemon.foes()) {
				if (!foe.hasType('Water')) this.damage(foe.baseMaxhp * ((this.turn % 3) + 1) / 16, foe, pokemon);
			}
		},
		flags: {},
		name: "Water Barrage",
		shortDesc: "Non-Water foes lose 2/16, 3/16, then 1/16 of their maximum HP in a three-turn cycle.",
	},
	wildfire: {
		onModifyMove(move) {
			if (move.type === 'Fire' && this.field.pseudoWeather['infernalfield']) move.ignoreAbility = true;
		},
		onModifyDamage(damage, source, target) {
			if (target.status === 'brn' || this.field.pseudoWeather['infernalfield']) return this.chainModify(1.5);
		},
		onResidualOrder: 10,
		onResidual(pokemon) {
			for (const foe of pokemon.foes()) {
				if (foe.hasType('Fire')) continue;
				const divisor = [
					'grassyterrainfield', 'forestfield', 'flowergarden1', 'flowergarden2', 'flowergarden3', 'flowergarden4',
					'flowergarden5', 'infernalfield',
				].some(id => this.field.pseudoWeather[id]) ? 6 :
					(foe.status === 'brn' && !(foe.species.id === 'suicune' && foe.hasItem('suicunecrest'))) ||
					pokemon.volatiles['partiallytrapped']?.sourceEffect?.id === 'firespin' ? 8 : 16;
				this.damage(foe.baseMaxhp / divisor, foe, pokemon);
			}
		},
		flags: {},
		name: "Wildfire",
		shortDesc: "Damages non-Fire foes each turn. The user's moves deal 50% more damage to burned targets.",
	},
	plus: {
		inherit: true,
		onModifySpDPriority: 5,
		onModifySpD(spd, pokemon) {
			if (pokemon.allies().some(ally => ally.hasAbility(['minus', 'plus'])) ||
				this.field.pseudoWeather['shortcircuitfield'] || this.field.isTerrain('electricterrain')) {
				return this.chainModify(1.5);
			}
		},
	},
	minus: {
		inherit: true,
		onModifySpDPriority: 5,
		onModifySpD(spd, pokemon) {
			if (pokemon.allies().some(ally => ally.hasAbility(['minus', 'plus'])) ||
				this.field.pseudoWeather['shortcircuitfield'] || this.field.isTerrain('electricterrain')) {
				return this.chainModify(1.5);
			}
		},
	},
	firemane: {
		inherit: true,
		onModifyAtk(atk, attacker, defender, move) {
			if (move.type !== 'Fire') return;
			const pseudoWeather = this.field.pseudoWeather;
			return this.chainModify(pseudoWeather['volcanicfield'] || pseudoWeather['volcanictop'] ||
				pseudoWeather['infernalfield'] ? 2 : 1.5);
		},
		onModifySpA(atk, attacker, defender, move) {
			if (move.type !== 'Fire') return;
			const pseudoWeather = this.field.pseudoWeather;
			return this.chainModify(pseudoWeather['volcanicfield'] || pseudoWeather['volcanictop'] ||
				pseudoWeather['infernalfield'] ? 2 : 1.5);
		},
	},
	hadronengine: {
		inherit: true,
		onModifySpDPriority: 5,
		onModifySpD(spd, pokemon) {
			if (this.field.pseudoWeather['newworld'] || this.field.isTerrain('electricterrain')) {
				return this.chainModify([5461, 4096]);
			}
		},
	},
	screencleaner: {
		inherit: true,
		onStart(pokemon) {
			let activated = false;
			for (const sideCondition of ['reflect', 'lightscreen', 'auroraveil', 'arenitewall']) {
				for (const side of [pokemon.side, ...pokemon.side.foeSidesWithConditions()]) {
					if (side.getSideCondition(sideCondition)) {
						if (!activated) {
							this.add('-activate', pokemon, 'ability: Screen Cleaner');
							activated = true;
						}
						side.removeSideCondition(sideCondition);
					}
				}
			}
		},
	},
};
