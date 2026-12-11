export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	competitive: {
		inherit: true,
		onAfterEachBoost(boost, target, source, effect) {
			if (!source || target === source) {
				return;
			}
			let statsLowered = false;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! < 0) {
					statsLowered = true;
				}
			}
			if (statsLowered) {
				this.boost({ spa: 2 }, target, target, null, false, true);
			}
		},
	},
	damp: {
		inherit: true,
		onAnyTryMove(target, source, effect) {
			if (['explosion', 'fissionburst', 'mindblown', 'mistyexplosion', 'selfdestruct'].includes(effect.id)) {
				this.attrLastMove('[still]');
				this.add('cant', this.effectState.target, 'ability: Damp', effect, `[of] ${target}`);
				return false;
			}
		},
	},
	defiant: {
		inherit: true,
		onAfterEachBoost(boost, target, source, effect) {
			if (!source || target === source) {
				return;
			}
			let statsLowered = false;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! < 0) {
					statsLowered = true;
				}
			}
			if (statsLowered) {
				this.boost({ atk: 2 }, target, target, null, false, true);
			}
		},
	},
	aerilate: {
		inherit: true,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Flying';
				move.typeChangerBoosted = this.effect;
			}
		},
	},
	galvanize: {
		inherit: true,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Electric';
				move.typeChangerBoosted = this.effect;
			}
		},
	},
	normalize: {
		inherit: true,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'hiddenpower', 'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'struggle', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (!(move.isZ && move.category !== 'Status') && !noModifyType.includes(move.id) &&
				!(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Normal';
				move.typeChangerBoosted = this.effect;
			}
		},
	},
	pixilate: {
		inherit: true,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Fairy';
				move.typeChangerBoosted = this.effect;
			}
		},
	},
	refrigerate: {
		inherit: true,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Ice';
				move.typeChangerBoosted = this.effect;
			}
		},
	},
	acceleration: {
		onBasePowerPriority: 7,
		onBasePower(basePower, attacker, defender, move) {
			if (move.priority > 0 && !['instantcrush', 'suddenstrike'].includes(move.id)) {
				this.debug('Acceleration boost');
				return this.chainModify(1.5);
			}
		},
		flags: {},
		name: "Acceleration",
		shortDesc: "Priority moves are boosted by 1.5x.",
		rating: 3.5,
	},
	atomizate: {
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Nuclear';
				move.typeChangerBoosted = this.effect;
			}
		},
		onBasePowerPriority: 23,
		onBasePower(basePower, pokemon, target, move) {
			if (move.typeChangerBoosted === this.effect) return this.chainModify(this.gen > 6 ? [4915, 4096] : [5325, 4096]);
		},
		flags: {},
		name: "Atomizate",
		desc: "This Pokemon's Normal-type moves become Nuclear-type moves and have their power multiplied by 1.2. This effect comes after other effects that change a move's type.",
		shortDesc: "This Pokemon's Normal-type moves become Nuclear type and have 1.2x power.",
		rating: 4,
	},
	bloodlust: {
		onAfterMoveSecondarySelfPriority: -1,
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (move.totalDamage && !pokemon.forceSwitchFlag) {
				this.heal(move.totalDamage / 6, pokemon);
			}
		},
		flags: {},
		name: "Blood Lust",
		shortDesc: "After an attack, holder gains 1/6 of the damage in HP dealt to other Pokemon.",
		rating: 3.5,
	},
	chernobyl: {
		onStart(source) {
			if (this.field.setWeather('fallout')) this.field.weatherState.duration = 0;
		},
		onEnd(pokemon) {
			if (this.field.weather !== 'fallout' || this.field.weatherState.duration) return;
			for (const target of this.getAllActive()) {
				if (target !== pokemon && target.hasAbility('chernobyl')) return;
			}
			this.field.clearWeather();
		},
		flags: {},
		name: "Chernobyl",
		shortDesc: "On switch-in, summons Fallout until this Pokemon leaves the field.",
		rating: 4,
		num: 0,
	},
	deepfreeze: {
		onDamagingHit(damage, target, source, move) {
			if (this.checkMoveMakesContact(move, source, target)) {
				if (this.randomChance(3, 10)) {
					source.trySetStatus('frz', target);
				}
			}
		},
		flags: {},
		name: "Deep Freeze",
		shortDesc: "30% chance a Pokemon making contact with this Pokemon will be frozen.",
		rating: 2,
		num: 0,
	},
	disenchant: {
		onTryHit(target, source, move) {
			if (target !== source && move.type === 'Fairy' && move.category !== 'Status') {
				this.add('-immune', target, '[from] ability: Disenchant');
				return null;
			}
		},
		flags: { breakable: 1 },
		name: "Disenchant",
		shortDesc: "This Pokemon is immune to Fairy-type attacks.",
		rating: 3.5,
	},
	elementalist: {
		onModifyMove(move, pokemon, target) {
			if (['Fire', 'Water', 'Electric'].includes(move.type)) move.forceSTAB = true;
		},
		flags: {},
		name: "Elementalist",
		shortDesc: "User's Fire, Water, and Electric moves become STAB.",
		rating: 2,
	},
	energizate: {
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball', 'laserpulse',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Electric';
				move.typeChangerBoosted = this.effect;
			}
		},
		onBasePowerPriority: 23,
		onBasePower(basePower, pokemon, target, move) {
			if (move.typeChangerBoosted === this.effect) return this.chainModify(this.gen > 6 ? [4915, 4096] : [5325, 4096]);
		},
		flags: {},
		name: "Energizate",
		desc: "This Pokemon's Normal-type moves become Electric-type moves and have their power multiplied by 1.2. This effect comes after other effects that change a move's type.",
		shortDesc: "This Pokemon's Normal-type moves become Electric type and have 1.2x power.",
		rating: 4,
	},
	geigersense: {
		onSwitchIn(pokemon) {
			const foe = pokemon.side.foe.active[pokemon.position];
			if (foe && !foe.fainted && foe.hasType('Nuclear')) this.boost({ atk: 1, spa: 1 }, pokemon);
		},
		flags: {},
		name: "Geiger Sense",
		shortDesc: "On switch-in, raises Atk and Sp. Atk by 1 if the opposing Pokemon is Nuclear type.",
		rating: 3.5,
	},
	infuriate: {
		onTryHit(target, source, move) {
			if (target !== source && move.category === 'Physical') {
				this.boost({ atk: 1 }, target);
			}
		},
		flags: { breakable: 1 },
		name: "Infuriate",
		shortDesc: "Before this Pokemon is hit by a physical attack, its Attack is raised by 1 stage.",
		rating: 3.5,
	},
	lazy: {
		onSwitchIn(pokemon) {
			if (pokemon.volatiles['substitute'] || pokemon.side.getSideCondition('safeguard')) return;
			if (pokemon.trySetStatus('slp')) {
				this.add('-activate', pokemon, 'ability: Lazy');
				pokemon.statusState.time = 3;
				pokemon.statusState.startTime = 3;
			}
		},
		flags: {},
		name: "Lazy",
		shortDesc: "On switch-in, this Pokemon falls asleep for 2 turns.",
		rating: 3.5,
	},
	leadskin: {
		onTryHit(target, source, move) {
			if (target !== source && move.type === 'Nuclear' && move.category !== 'Status') {
				this.add('-immune', target, '[from] ability: Lead Skin');
				return null;
			}
		},
		flags: { breakable: 1 },
		name: "Lead Skin",
		shortDesc: "This Pokemon is immune to Nuclear-type attacks.",
		rating: 3.5,
	},
	nightterror: {
		onFoeCureStatus(status, pokemon) {
			if (status.id === 'slp') pokemon.trySetStatus('par', this.effectState.target);
		},
		flags: {},
		name: "Night Terror",
		shortDesc: "Opposing Pokemon that wake up or are cured of sleep become paralyzed.",
		rating: 3.5,
		num: 0,
	},
	petrify: {
		onStart(pokemon) {
			let activated = false;
			for (const target of pokemon.adjacentFoes()) {
				if (!activated) {
					this.add('-ability', pokemon, 'Petrify', 'boost');
					activated = true;
				}
				if (target.volatiles['substitute']) {
					this.add('-immune', target);
				} else {
					this.boost({ spe: -1 }, target, pokemon, null, true);
				}
			}
		},
		flags: {},
		name: "Petrify",
		desc: "On switch-in, this Pokemon lowers the Speed of opposing Pokemon by 1 stage. Pokemon behind a substitute are immune.",
		shortDesc: "On switch-in, this Pokemon lowers the Speed of opponents by 1 stage.",
		rating: 3.5,
	},
	quickcharge: {
		onModifyPriority(priority, pokemon) {
			if (pokemon.activeMoveActions === 0) return priority + 4;
		},
		flags: {},
		name: "Quick Charge",
		shortDesc: "On this Pokemon's first turn, its moves have +4 priority.",
		rating: 4.5,
	},
	rebuild: {
		onDamagingHit(damage, target, source, move) {
			this.effectState.attacked = true;
		},
		onResidualOrder: 5,
		onResidualSubOrder: 3,
		onResidual(target, source, effect) {
			if (!this.effectState.attacked) {
				this.heal(target.baseMaxhp / 8);
			}
			this.effectState.attacked = false;
		},
		flags: {},
		name: "Rebuild",
		shortDesc: "If this Pokemon is not hit by an attack during a turn, it heals 1/8th HP.",
		rating: 3.5,
	},
	sharpcoral: {
		onModifyAtkPriority: 5,
		onModifyAtk(atk) {
			return this.chainModify(2);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa) {
			return this.chainModify(2);
		},
		onModifyDefPriority: 5,
		onModifyDef(def) {
			return this.chainModify(0.5);
		},
		onModifySpDPriority: 5,
		onModifySpD(spd) {
			return this.chainModify(0.5);
		},
		flags: {},
		name: "Sharp Coral",
		shortDesc: "Doubles the user's offensive stats and halves its defensive stats.",
		rating: 4,
	},
	soundboost: {
		onBasePowerPriority: 7,
		onBasePower(basePower, attacker, defender, move) {
			if (move.flags.sound && move.id !== 'subduction') {
				this.debug('Sound boost');
				return this.chainModify(1.3);
			}
		},
		flags: {},
		name: "Sound Boost",
		shortDesc: "Sound-based moves are boosted by 1.3x.",
		rating: 3.5,
	},
	stormbringer: {
		onStart(source) {
			this.field.setWeather('thunderstorm');
		},
		flags: {},
		name: "Stormbringer",
		shortDesc: "On switch-in, this Pokemon summons Thunderstorm.",
		rating: 4,
		num: 0,
	},
	tentaclesnare: {
		onSourceDamagingHit(damage, target, source, move) {
			if (this.checkMoveMakesContact(move, source, target, true)) {
				this.add('-ability', source, 'Tentacle Snare');
				this.boost({ spe: -1 }, target, source, null, true);
			}
		},
		flags: {},
		name: "Tentacle Snare",
		rating: 4,
		shortDesc: "This Pokemon's contact moves lower the foe's Speed by 1 stage.",
	},
	colossalresilience: {
		onSourceModifyDamage(damage, source, target, move) {
			if (move.category === 'Special') {
				return this.chainModify(0.5);
			}
		},
		flags: { breakable: 1 },
		name: "Colossal Resilience",
		rating: 4,
		num: 0,
		shortDesc: "This Pokemon receives 1/2 damage from special attacks.",
	},
	scaleburst: {
		onDamagingHit(damage, target, source, move) {
			if (this.effectState.burst || target.hp > target.maxhp / 3) return;
			this.effectState.burst = true;
			this.boost({ atk: 1, spa: 1, spe: 1, def: -1, spd: -1 }, target, target);
		},
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (pokemon.hp > pokemon.maxhp / 3) delete this.effectState.burst;
		},
		flags: {},
		name: "Scale Burst",
		rating: 3,
		shortDesc: "When hit at 1/3 max HP or less: +1 Atk, Sp. Atk, Spe, and -1 Def, Sp. Def. Once until healed.",
	},
	outeruniverse: {
		onBeforeSwitchIn(pokemon) {
			this.field.clearWeather();
			this.field.clearTerrain();
			const removeAll = [
				'reflect', 'lightscreen', 'auroraveil', 'safeguard', 'mist', 'tailwind', 'spikes', 'toxicspikes', 'stealthrock',
				'stickyweb', 'gmaxsteelsurge',
			];
			for (const pseudoWeather of ['gravity', 'trickroom', 'wonderroom', 'magicroom']) {
				this.field.removePseudoWeather(pseudoWeather);
			}
			for (const side of this.sides) {
				for (const targetCondition of removeAll) {
					if (side.removeSideCondition(targetCondition)) {
						this.add('-sideend', side, this.dex.conditions.get(targetCondition).name, '[from] ability: Outer Universe', `[of] ${pokemon}`);
					}
				}
			}
		},
		flags: {},
		name: "Outer Universe",
		rating: 3,
		shortDesc: "On switch-in clears all hazards, screens, rooms, terrain, weather, and Gravity.",
	},
	innerself: {
		onSwitchIn(source) {
			this.add('-clearallboost');
			for (const pokemon of this.getAllActive()) {
				pokemon.clearBoosts();
				pokemon.clearStatus();
				pokemon.addedType = '';
				pokemon.side.removeSlotCondition(pokemon, 'futuremove');
				pokemon.side.removeSlotCondition(pokemon, 'wish');
				for (const volatile of Object.keys(pokemon.volatiles)) {
					if (["choicelock", "twoturnmove", "gem", "substitute", "perishsong"].includes(volatile)) continue;
					if (pokemon.isSemiInvulnerable()) continue;
					pokemon.removeVolatile(volatile);
				}
			}
		},
		flags: {},
		name: "Inner Self",
		rating: 3,
		shortDesc: "On switch-in clears all stat changes and conditions.",
	},
};
