export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	arenitewall: {
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Arenite Wall",
		pp: 20,
		priority: 0,
		flags: { snatch: 1, metronome: 1 },
		sideCondition: 'arenitewall',
		onTry() {
			const pseudoWeather = this.field.pseudoWeather;
			return this.field.isWeather('sandstorm') || !!(pseudoWeather['desertfield'] || pseudoWeather['rockyfield'] ||
				pseudoWeather['beach'] || pseudoWeather['deuxfinalis']);
		},
		condition: {
			duration: 5,
			durationCallback(target, source, effect) {
				const pseudoWeather = this.field.pseudoWeather;
				if (source?.hasItem('lightclay') || pseudoWeather['desertfield'] || pseudoWeather['rockyfield'] ||
					pseudoWeather['beach']) {
					return 8;
				}
				return 5;
			},
			onTryPrimaryHit(target, source, move) {
				if (['brickbreak', 'psychicfangs', 'ragingbull', 'defog'].includes(move.id)) {
					target.side.removeSideCondition('arenitewall');
				}
			},
			onAnyModifyDamage(damage, source, target, move) {
				if (target !== source && this.effectState.target.hasAlly(target)) {
					const hitData = target.getMoveHitData(move);
					if (hitData.typeMod > 0 && !hitData.crit && !move.infiltrates) {
						this.debug('Arenite Wall weaken');
						return this.chainModify(0.5);
					}
				}
			},
			onSideStart(side) {
				this.add('-sidestart', side, 'move: Arenite Wall');
			},
			onSideResidualOrder: 26,
			onSideResidualSubOrder: 10,
			onSideEnd(side) {
				this.add('-sideend', side, 'move: Arenite Wall');
			},
		},
		desc: "Halves super effective damage to the user's side for 5 turns. Critical hits and Infiltrator bypass the wall. Brick Break, Psychic Fangs, Raging Bull, Unleashed Power, Defog, and Screen Cleaner remove it. Requires Sandstorm, Beach Field, Desert Field, Rocky Field, or Deux Finalis. Lasts 8 turns with Light Clay or on Beach Field, Desert Field, or Rocky Field.",
		shortDesc: "Halves super effective damage for 5 turns. Needs sand or certain fields.",
		target: "allySide",
		type: "Ground",
		zMove: { boost: { def: 1 } },
	},
	bunrakubeatdown: {
		accuracy: 100,
		basePower: 50,
		category: "Special",
		name: "Bunraku Beatdown",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		basePowerCallback(attacker, defender, move) {
			return move.basePower + 10 * Math.min(6, attacker.side.pokemon.filter(p => p.fainted).length);
		},
		shortDesc: "Gains 10 power per fainted ally, up to 60.",
		target: "normal",
		type: "Psychic",
	},
	coldtruth: {
		accuracy: 100,
		basePower: 95,
		category: "Special",
		name: "Cold Truth",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		secondary: {
			chance: 100,
			volatileStatus: 'torment',
		},
		desc: "Torments foe on hit.",
		shortDesc: "Torments foe on hit.",
		target: "allAdjacentFoes",
		type: "Ice",
	},
	deluge: {
		accuracy: 100,
		basePower: 60,
		category: "Physical",
		name: "Deluge",
		pp: 10,
		priority: -4,
		flags: { protect: 1, mirror: 1, metronome: 1, contact: 1 },
		basePowerCallback(pokemon, target, move) {
			const damagedByTarget = pokemon.attackedBy.some(
				p => p.source === target && p.damage > 0 && p.thisTurn
			);
			if (damagedByTarget) {
				this.debug(`BP doubled for getting hit by ${target}`);
				return move.basePower * 2;
			}
			return move.basePower;
		},
		desc: "Power doubles if the user was hit by the target this turn.",
		shortDesc: "Power doubles if user is damaged by the target.",
		target: "normal",
		type: "Water",
	},
	desertsmark: {
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Desert's Mark",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onHit(target, source, move) {
			if ((target.types.join() !== 'Ground' || target.addedType) && target.setType('Ground')) {
				this.add('-start', target, 'typechange', target.getTypes().join('/'));
			} else if (target.volatiles['desertsmark'] && target.volatiles['partiallytrapped']) {
				return false;
			}
			target.addVolatile('desertsmark', source, move);
			if (target.addVolatile('partiallytrapped', source, move)) delete target.volatiles['partiallytrapped'].duration;
		},
		condition: {
			noCopy: true,
		},
		desc: "Marks the target and changes its type to Ground. Until it switches out, the target loses its Ground STAB and can take sandstorm damage. It becomes trapped and loses 1/8 of its maximum HP each turn (1/6 with Binding Band). The bind ends if the user leaves the field.",
		shortDesc: "Marks and binds the target. Changes its type to Ground.",
		target: "normal",
		type: "Ground",
		zMove: { boost: { atk: 1 } },
	},
	feverpitch: {
		accuracy: 100,
		basePower: 0,
		category: "Special",
		name: "Fever Pitch",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, sound: 1, bypasssub: 1 },
		sleepUsable: true,
		onHit(target, source) {
			if (source.status === 'slp') source.cureStatus();
		},
		onModifyMove(move, pokemon) {
			move.magnitude = this.field.pseudoWeather['concertvenue1'] ? 5 : this.field.pseudoWeather['concertvenue4'] ? 11 :
				this.sample([5, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9, 10, 10, 11]);
			move.basePower = [40, 50, 65, 70, 85, 100, 130][move.magnitude - 5];
		},
		onUseMoveMessage(pokemon, target, move) {
			this.add('-activate', pokemon, 'move: Fever Pitch', move.magnitude);
		},
		desc: "Power is 40, 50, 65, 70, 85, 100, or 130, with respective chances of 5%, 10%, 20%, 30%, 20%, 10%, and 5%. Wakes the user if it is asleep.",
		shortDesc: "Power varies from 40 to 130. Wakes the user.",
		target: "normal",
		type: "Fire",
		zMove: { basePower: 140 },
	},
	galestrike: {
		accuracy: 100,
		basePower: 50,
		category: "Physical",
		name: "Gale Strike",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, contact: 1, metronome: 1 },
		onModifyMove(move, source, target) {
			if (source.hp <= source.maxhp / 2) move.willCrit = true;
		},
		desc: "Move will land a critical hit if user is at or below 50% of its max HP.",
		shortDesc: "Move crits if user is at or below 50% of its max HP.",
		target: "normal",
		type: "Fighting",
	},
	gildedarrow: {
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "Gilded Arrow",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		critRatio: 2,
		onModifyType(move, pokemon) {
			const types = pokemon.getTypes();
			move.type = types[1] && !['Dark', 'Fairy'].includes(types[1]) ? types[1] : types[0];
		},
		desc: "Has a higher chance for a critical hit. Type depends on user's last type, unless this is Dark or Fairy, in which case the first type is used instead.",
		shortDesc: "High crit ratio. Type depends on user's last type, unless Dark or Fairy.",
		target: "normal",
		type: "Normal",
	},
	gildedhelix: {
		accuracy: 100,
		basePower: 50,
		category: "Special",
		name: "Gilded Helix",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, failcopycat: 1, noassist: 1, nosketch: 1 },
		onModifyType(move, pokemon) {
			const types = pokemon.getTypes();
			move.type = types[1] && !['Dark', 'Fairy'].includes(types[1]) ? types[1] : types[0];
		},
		multihit: 2,
		critRatio: 2,
		desc: "High crit ratio. Hits twice. If the first hit breaks the target's substitute, it will take damage for the second hit. Type depends on user's last type, unless this is Dark or Fairy, in which case the first type is used instead.",
		shortDesc: "High crit ratio. Hits 2 times in one turn. Type depends on user's last type, unless Dark or Fairy.",
		target: "normal",
		type: "Normal",
	},
	nosebombardment: {
		accuracy: 100,
		basePower: 20,
		category: "Special",
		name: "Nose Bombardment",
		pp: 15,
		priority: 0,
		flags: { protect: 1, nosketch: 1 },
		multihit: 3,
		onModifyType(move, source, target) {
			if (!target) return;
			let best = 0;
			for (const type of ['Steel', 'Rock', 'Electric']) {
				if (!target.runImmunity(type)) continue;
				const power = 2 ** this.dex.getEffectiveness(type, target) * (source.hasType(type) ? 1.5 : 1);
				if (power <= best) continue;
				best = power;
				move.type = type;
			}
		},
		shortDesc: "Hits 3 times as Steel, Rock, or Electric. Called by Probopass Crest.",
		target: "normal",
		type: "Normal",
	},
	spectralscream: {
		accuracy: 100,
		basePower: 65,
		category: "Special",
		name: "Spectral Scream",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, sound: 1, bypasssub: 1 },
		secondary: {
			chance: 60,
			self: {
				onHit(pokemon) {
					this.boost(this.randomChance(1, 2) ? { def: 1 } : { spd: 1 }, pokemon);
				},
			},
		},
		desc: "Has a 60% chance to raise user's Defense or Special Defense by 1 stage.",
		shortDesc: "60% chance to raise the user's Def or Sp. Def by 1.",
		target: "normal",
		type: "Ghost",
	},
	stackingshot: {
		accuracy: 100,
		basePower: 40,
		basePowerCallback(pokemon, target, move) {
			if (!pokemon.volatiles['furycutter'] || move.hit === 1) {
				pokemon.addVolatile('furycutter');
			}
			const bp = this.clampIntRange(move.basePower * pokemon.volatiles['furycutter'].multiplier, 1, 160);
			this.debug(`BP: ${bp}`);
			return bp;
		},
		category: "Physical",
		name: "Stacking Shot",
		pp: 10,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1, punch: 1 },
		desc: "Consecutive successful uses of this move or Fury Cutter double the power, up to 160.",
		shortDesc: "Shares Fury Cutter's power increases, up to 160.",
		target: "normal",
		type: "Fighting",
	},
	superumdmove: {
		accuracy: 100,
		basePower: 90,
		category: "Physical",
		name: "Super U.M.D. Move",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onModifyType(move, pokemon) {
			if (pokemon.hasType('???')) move.type = '???';
		},
		onModifyMove(move, pokemon, target) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) {
				move.category = 'Physical';
				move.flags.contact = 1;
				move.secondaries = [{ chance: 20, boosts: { def: -1 } }];
			} else {
				move.secondaries = [{ chance: 20, boosts: { spd: -1 } }];
			}
		},
		desc: "Uses Attack minus the target's Defense or Special Attack minus its Special Defense, whichever is greater. Ties use Special Attack. Has a 20% chance to lower the corresponding defense by 1 stage.",
		shortDesc: "20% chance to lower the defense it targets.",
		target: "normal",
		type: "Steel",
	},
	vileassault: {
		accuracy: 100,
		basePower: 90,
		category: "Physical",
		name: "Vile Assault",
		pp: 15,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1 },
		beforeTurnCallback(pokemon) {
			for (const side of this.sides) {
				if (side.hasAlly(pokemon)) continue;
				side.addSideCondition('vileassault', pokemon);
				const data = side.getSideConditionData('vileassault');
				if (!data.sources) {
					data.sources = [];
				}
				data.sources.push(pokemon);
			}
		},
		onModifyMove(move, source, target) {
			if (target?.beingCalledBack || target?.switchFlag) move.accuracy = true;
		},
		onTryHit(target, pokemon) {
			target.side.removeSideCondition('vileassault');
		},
		condition: {
			duration: 1,
			onBeforeSwitchOut(pokemon) {
				this.debug('Vile Assault start');
				let alreadyAdded = false;
				pokemon.removeVolatile('destinybond');
				for (const source of this.effectState.sources) {
					if (!source.isAdjacent(pokemon) || !this.queue.cancelMove(source) || !source.hp) continue;
					if (!alreadyAdded) {
						this.add('-activate', pokemon, 'move: Vile Assault');
						alreadyAdded = true;
					}

					if (source.canMegaEvo || source.canUltraBurst || source.canTerastallize) {
						for (const [actionIndex, action] of this.queue.entries()) {
							if (action.pokemon === source) {
								if (action.choice === 'megaEvo') {
									this.actions.runMegaEvo(source);
								} else if (action.choice === 'terastallize') {
									this.actions.terastallize(source);
								} else {
									continue;
								}
								this.queue.list.splice(actionIndex, 1);
								break;
							}
						}
					}
					this.actions.runMove('vileassault', source, source.getLocOf(pokemon));
				}
			},
		},
		desc: "Hits a switching foe before it leaves the field, skipping the accuracy check.",
		shortDesc: "Hits a switching foe before it leaves the field.",
		target: "normal",
		type: "Poison",
	},
	vorpalblade: {
		name: "Vorpal Blade",
		accuracy: 100,
		basePower: 80,
		category: "Physical",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		secondary: {
			chance: 30,
			status: 'par',
		},
		target: "allAdjacentFoes",
		type: "Fairy",
		shortDesc: "Hits both foes. Its secondary effect depends on the field.",
	},
	beasthunter: {
		name: "Beast Hunter",
		accuracy: 100,
		basePower: 95,
		category: "Special",
		pp: 10,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1 },
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
		},
		target: "allAdjacentFoes",
		type: "Dragon",
		shortDesc: "Uses the higher attacking stat. Deals 1/4 damage through protection.",
	},
	ravage: {
		name: "Ravage",
		accuracy: 100,
		basePower: 75,
		category: "Physical",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		basePowerCallback(pokemon, target, move) {
			return target.status || target.hasAbility('comatose') ? move.basePower * 2 : move.basePower;
		},
		target: "normal",
		type: "Dark",
		shortDesc: "Power doubles if the target has a status condition.",
	},
	terablast: {
		inherit: true,
		pp: 5,
		onModifyType(move, pokemon) {
			move.type = pokemon.terastallized || pokemon.getTypes()[0];
		},
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
			if (pokemon.terastallized === 'Stellar') move.self = { boosts: { atk: -1, spa: -1 } };
		},
		desc: "Uses the user's primary type, or its Tera type when Terastallized. Uses the higher attacking stat. Stellar Tera raises power to 100 and lowers Attack and Special Attack by 1 stage.",
		shortDesc: "Uses the user's primary type and higher attacking stat.",
	},
	hiddenpowerfairy: {
		accuracy: 100,
		basePower: 60,
		category: "Special",
		placeholderFor: "Hidden Power",
		name: "Hidden Power Fairy",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		target: "normal",
		type: "Fairy",
	},
	aquabatics: {
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Aquabatics",
		pp: 15,
		priority: 0,
		flags: { snatch: 1, metronome: 1 },
		onHit(pokemon) {
			const boost = this.field.pseudoWeather['bigtoparena'] ? 2 : 1;
			return !!this.boost({ spa: boost, spe: boost }, pokemon);
		},
		target: "self",
		type: "Water",
		zMove: { effect: 'clearnegativeboost' },
		shortDesc: "Raises the user's Sp. Atk and Speed by 1.",
	},
};
