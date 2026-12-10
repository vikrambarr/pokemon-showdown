export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	dive: {
		inherit: true,
		condition: {
			inherit: true,
			onInvulnerability(target, source, move) {
				if (['surf', 'whirlpool', 'tidalwave'].includes(move.id)) {
					return;
				}
				return false;
			},
			onSourceModifyDamage(damage, source, target, move) {
				if (move.id === 'surf' || move.id === 'whirlpool' || move.id === 'tidalwave') {
					return this.chainModify(2);
				}
			},
		},
	},
	fly: {
		inherit: true,
		accuracy: 100,
		condition: {
			inherit: true,
			onInvulnerability(target, source, move) {
				if ([
					'gust', 'twister', 'skyuppercut', 'thunder', 'hurricane', 'smackdown', 'thousandarrows',
					'dragongale', 'blackhole',
				].includes(move.id)) {
					return;
				}
				return false;
			},
			onSourceModifyDamage(damage, source, target, move) {
				if (move.id === 'gust' || move.id === 'twister' || move.id === 'dragongale') {
					return this.chainModify(2);
				}
			},
		},
	},
	bounce: {
		inherit: true,
		accuracy: 100,
		basePower: 80,
		pp: 10,
		condition: {
			inherit: true,
			onInvulnerability(target, source, move) {
				if ([
					'gust', 'twister', 'skyuppercut', 'thunder', 'hurricane', 'smackdown', 'thousandarrows',
					'dragongale', 'blackhole',
				].includes(move.id)) {
					return;
				}
				return false;
			},
			onSourceBasePower(basePower, target, source, move) {
				if (move.id === 'gust' || move.id === 'twister' || move.id === 'dragongale') {
					return this.chainModify(2);
				}
			},
		},
	},
	skydrop: {
		inherit: true,
		condition: {
			inherit: true,
			onAnyInvulnerability(target, source, move) {
				if (target !== this.effectState.target && target !== this.effectState.source) {
					return;
				}
				if (source === this.effectState.target && target === this.effectState.source) {
					return;
				}
				if ([
					'gust', 'twister', 'skyuppercut', 'thunder', 'hurricane', 'smackdown', 'thousandarrows',
					'dragongale', 'blackhole',
				].includes(move.id)) {
					return;
				}
				return false;
			},
		},
	},
	dig: {
		inherit: true,
		condition: {
			inherit: true,
			onInvulnerability(target, source, move) {
				if (move.id === 'earthquake') {
					return;
				}
				return false;
			},
		},
	},
	geomancy: {
		inherit: true,
		flags: { nonsky: 1, metronome: 1, nosleeptalk: 1, failinstruct: 1 },
		onTryMove(attacker, defender, move) {},
		volatileStatus: 'geomancy',
		onTry(source, target, move) {
			if (source.volatiles['geomancy'] || source.volatiles['edenfruit']) return false;
		},
		condition: {
			onStart(pokemon) {
				this.add('-start', pokemon, 'move: Geomancy');
			},
			onTrapPokemon(pokemon) {
				pokemon.tryTrap();
			},
			onGrounded() {
				return true;
			},
			onResidualOrder: 7,
			onResidual(pokemon) {
				this.heal(pokemon.baseMaxhp / 16);
			},
			onDragOut(pokemon) {
				this.add('-activate', pokemon, 'move: Geomancy');
				return null;
			},
		},
		boosts: {
			def: 1,
			spd: 1,
		},
		desc: "Raises the user's Defense and Sp. Def by 1. Ingrains User.",
		shortDesc: "Raises the user's Defense and Sp. Def by 1. Ingrains User.",
	},
	aurawheel: {
		inherit: true,
		basePower: 90,
		onTry(source) {},
		onModifyType(move, pokemon) {},
		onEffectiveness(typeMod, target, type, move) {
			return typeMod + this.dex.getEffectiveness('Dark', type);
		},
		type: "Light",
		desc: "Combines Dark in its type effectiveness.",
		shortDesc: "Combines Dark in its type effectiveness.",
	},
	laserfocus: {
		inherit: true,
		pp: 20,
		type: "Light",
	},
	lusterpurge: {
		inherit: true,
		basePower: 140,
		secondary: undefined,
		onTry(source, target, move) {
			if (source.moveSlots.length < 2) return false;
			let hasLastResort = false;
			for (const moveSlot of source.moveSlots) {
				if (moveSlot.id === move.id) {
					hasLastResort = true;
					continue;
				}
				if (!moveSlot.used) return false;
			}
			return hasLastResort;
		},
		type: "Light",
		desc: "Fails unless each known move has been used.",
		shortDesc: "Fails unless each known move has been used.",
	},
	prismaticlaser: {
		inherit: true,
		basePower: 80,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		self: undefined,
		secondary: {
			chance: 20,
			onHit(target, source) {
				const status = this.sample(['brn', 'par', 'frz']);
				target.trySetStatus(status, source);
			},
		},
		type: "Light",
		desc: "20% chance to paralyze or burn or frostbite target.",
		shortDesc: "20% chance to paralyze or burn or frostbite target.",
	},
	lunardance: {
		inherit: true,
		flags: { snatch: 1, dance: 1, metronome: 1 },
		boosts: {
			spa: 1,
			spd: 1,
		},
		onTryHit(source) {},
		selfdestruct: undefined,
		slotCondition: undefined,
		condition: undefined,
		type: "Cosmic",
		desc: "Raises the user's Sp. Atk and Sp. Def by 1.",
		shortDesc: "Raises the user's Sp. Atk and Sp. Def by 1.",
	},
	meteorassault: {
		inherit: true,
		accuracy: 90,
		basePower: 110,
		pp: 10,
		flags: { protect: 1, mirror: 1, failinstruct: 1, gravity: 1 },
		hasCrashDamage: true,
		onMoveFail(target, source, move) {
			this.damage(source.baseMaxhp / 2, source, source, this.dex.conditions.get('Meteor Assault'));
		},
		self: undefined,
		type: "Cosmic",
		desc: "User is hurt by 50% of its max HP if it misses.",
		shortDesc: "User is hurt by 50% of its max HP if it misses.",
	},
	meteorbeam: {
		inherit: true,
		accuracy: 80,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		secondary: {
			chance: 20,
			status: 'brn',
		},
		onTryMove(attacker, defender, move) {},
		type: "Cosmic",
		desc: "20% chance to burn the target.",
		shortDesc: "20% chance to burn the target.",
	},
	relicsong: {
		inherit: true,
		basePower: 80,
		secondary: undefined,
		onAfterMoveSecondarySelf(pokemon) {},
		target: "normal",
		type: "Sound",
		desc: "No additional effect.",
		shortDesc: "No additional effect.",
	},
	uproar: {
		inherit: true,
		basePower: 120,
		category: "Physical",
		self: {
			volatileStatus: 'lockedmove',
		},
		onTryHit(target) {},
		condition: {},
		type: "Sound",
		shortDesc: "Lasts 2-3 turns. Confuses the user afterwards.",
	},
	darkvoid: {
		inherit: true,
		accuracy: 90,
		basePower: 95,
		category: "Special",
		flags: { protect: 1, mirror: 1, metronome: 1 },
		secondary: {
			chance: 10,
			status: 'slp',
		},
		onTry(source, target, move) {},
		status: undefined,
		desc: "10% to sleep target.",
		shortDesc: "10% to sleep target.",
	},
	magneticflux: {
		inherit: true,
		onHitSide(side, source, move) {
			const targets = side.allies().filter(ally => (
				ally.hasType(['Steel', 'Electric']) &&
				(!ally.volatiles['maxguard'] || this.runEvent('TryHit', ally, source, move))
			));
			if (!targets.length) return false;

			let didSomething = false;
			for (const target of targets) {
				didSomething = this.boost({ def: 1, spd: 1 }, target, source, move, false, true) || didSomething;
			}
			return didSomething;
		},
		desc: "Raises the Defense and Special Defense of Steel and Electric-type Pokemon on the user's side by 1 stage.",
		shortDesc: "Raises Def, Sp. Def of allies with Steel or Electric-type by 1.",
	},
	magnitude: {
		inherit: true,
		pp: 15,
		damage: 'level',
		onModifyMove(move, pokemon) {},
		onUseMoveMessage(pokemon, target, move) {},
		target: "normal",
		desc: "Damage equal to the user's level.",
		shortDesc: "Damage equal to the user's level.",
	},
	return: {
		inherit: true,
		basePower: 100,
		pp: 10,
		category: "Special",
		basePowerCallback(pokemon, target, move) { return 100; },
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
		},
		desc: "Physical if user's Atk > Sp. Atk.",
		shortDesc: "Physical if user's Atk > Sp. Atk.",
	},
	frustration: {
		inherit: true,
		basePower: 100,
		pp: 10,
		category: "Special",
		basePowerCallback(pokemon, target, move) { return 100; },
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
		},
		desc: "Physical if user's Atk > Sp. Atk.",
		shortDesc: "Physical if user's Atk > Sp. Atk.",
	},
	belch: {
		inherit: true,
		basePower: 65,
		onDisableMove(pokemon) {},
		onTry(source) {},
		basePowerCallback(pokemon, target, move) {
			if (pokemon.ateBerry) {
				this.debug('BP doubled from berry eaten');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		shortDesc: "Power doubles if the user ate a berry.",
	},
	dreameater: {
		inherit: true,
		basePower: 50,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		drain: undefined,
		onTryImmunity(target) {},
		onModifyMove(move, pokemon, target) {
			if (!target) return;
			if (target.status === 'slp' || target.hasAbility('comatose')) {
				move.drain = [1, 2];
			}
		},
		basePowerCallback(pokemon, target, move) {
			if (target.status === 'slp' || target.hasAbility('comatose')) {
				this.debug('BP doubled from sleep');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		shortDesc: "If target asleep; 2x Power and recovers 50% of damage dealt.",
	},
	gearup: {
		inherit: true,
		onHitSide(side, source, move) {
			const targets = side.allies().filter(ally => (
				ally.hasType(['Steel', 'Electric']) &&
				(!ally.volatiles['maxguard'] || this.runEvent('TryHit', ally, source, move))
			));
			if (!targets.length) return false;

			let didSomething = false;
			for (const target of targets) {
				didSomething = this.boost({ atk: 1, spa: 1 }, target, source, move, false, true) || didSomething;
			}
			return didSomething;
		},
		desc: "Raises the Attack and Special Attack of Steel and Electric-type Pokemon on the user's side by 1 stage.",
		shortDesc: "Raises Atk, Sp. Atk of allies with Steel or Electric-type by 1.",
	},
	fishiousrend: {
		inherit: true,
		basePower: 70,
		basePowerCallback(pokemon, target, move) {
			if (target.newlySwitched || this.queue.willMove(target)) {
				this.debug('Fish Rend damage boost');
				return move.basePower * 1.5;
			}
			this.debug('Fish Rend NOT boosted');
			return move.basePower;
		},
		desc: "1.5x power if the user moves before the target.",
		shortDesc: "1.5x power if user moves before the target.",
	},
	attackorder: {
		inherit: true,
		basePower: 20,
		pp: 10,
		basePowerCallback(pokemon, target, move) {
			const bp = move.basePower + 20 * pokemon.positiveBoosts();
			this.debug(`BP: ${bp}`);
			return bp;
		},
		critRatio: undefined,
		desc: "Power is equal to 20+(X*20), where X is the user's total stat stage changes that are greater than 0.",
		shortDesc: " + 20 power for each of the user's stat boosts.",
	},
	rollingkick: {
		inherit: true,
		accuracy: 90,
		basePower: 40,
		pp: 20,
		secondary: undefined,
		basePowerCallback(pokemon, target, move) {
			let bp = move.basePower;
			const fireballData = pokemon.volatiles['rollingkick'];
			if (fireballData?.hitCount) {
				bp *= 2 ** fireballData.contactHitCount;
			}
			if (fireballData && pokemon.status !== 'slp') {
				fireballData.hitCount++;
				fireballData.contactHitCount++;
				if (fireballData.hitCount < 5) {
					fireballData.duration = 2;
				}
			}
			this.debug(`BP: ${bp}`);
			return bp;
		},
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1, failinstruct: 1, noparentalbond: 1 },
		onModifyMove(move, pokemon, target) {
			if (pokemon.volatiles['rollingkick'] || pokemon.status === 'slp' || !target) return;
			pokemon.addVolatile('rollingkick');
			if (move.sourceEffect) pokemon.lastMoveTargetLoc = pokemon.getLocOf(target);
		},
		onAfterMove(source, target, move) {
			const fireballData = source.volatiles["rollingkick"];
			if (
				fireballData?.hitCount === 5 &&
				fireballData.contactHitCount < 5
			) {
				source.addVolatile("rolloutstorage");
				source.volatiles["rolloutstorage"].contactHitCount =
					fireballData.contactHitCount;
			}
		},
		condition: {
			duration: 1,
			onLockMove: 'rollingkick',
			onStart() {
				this.effectState.hitCount = 0;
				this.effectState.contactHitCount = 0;
			},
			onResidual(target) {
				if (target.lastMove?.id === 'struggle') {
					delete target.volatiles['rollingkick'];
				}
			},
		},
		desc: "If this move is successful, the user is locked into this move and cannot make another move until it misses, 5 turns have passed, or the attack cannot be used. Power doubles with each successful hit of this move. If this move is called by Sleep Talk, the move is used for one turn.",
		shortDesc: "Power doubles with each hit. Repeats for 5 turns.",
	},
	flameburst: {
		inherit: true,
		accuracy: true,
		pp: 20,
		flags: { protect: 1, mirror: 1, metronome: 1, bullet: 1, defrost: 1 },
		onHit(target, source, move) {},
		onAfterSubDamage(damage, target, source, move) {},
		target: "allAdjacentFoes",
		desc: "No additional effect.",
		shortDesc: "No additional effect.",
	},
	aeroblast: {
		inherit: true,
		accuracy: 100,
		basePower: 80,
		category: "Physical",
		pp: 15,
		secondary: {
			chance: 100,
			onHit(target) {
				target.addVolatile('throatchop');
			},
		},
		critRatio: undefined,
		desc: "For 2 turns, the target cannot use sound-based moves.",
		shortDesc: "For 2 turns, the target cannot use sound moves.",
	},
	highhorsepower: {
		inherit: true,
		accuracy: 100,
		basePower: 55,
		pp: 15,
		basePowerCallback(pokemon, target, move) {
			if (!pokemon.item) {
				this.debug("BP doubled for no item");
				return move.basePower * 2;
			}
			return move.basePower;
		},
		desc: "Power doubles if the user has no held item.",
		shortDesc: "Power doubles if the user has no held item.",
	},
	snaptrap: {
		inherit: true,
		basePower: 40,
		pp: 20,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1 },
		volatileStatus: undefined,
		type: "Steel",
		basePowerCallback(pokemon, target, move) {
			if (target.beingCalledBack || target.switchFlag) {
				this.debug('Snap Trap damage boost');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		beforeTurnCallback(pokemon) {
			for (const target of pokemon.foes()) {
				target.addVolatile('snaptrap');
				const data = target.volatiles['snaptrap'];
				if (!data.sources) {
					data.sources = [];
				}
				data.sources.push(pokemon);
			}
		},
		onModifyMove(move, source, target) {
			if (target?.beingCalledBack || target?.switchFlag) move.accuracy = true;
		},
		condition: {
			duration: 1,
			onBeforeSwitchOut(pokemon) {
				this.debug('Snap Trap start');
				let alreadyAdded = false;
				pokemon.removeVolatile('destinybond');
				for (const source of this.effectState.sources) {
					if (!source.isAdjacent(pokemon) || !this.queue.cancelMove(source) || !source.hp) continue;
					if (!alreadyAdded) {
						this.add('-activate', pokemon, 'move: Snap Trap');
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
					this.actions.runMove('snaptrap', source, source.getLocOf(pokemon));
				}
			},
		},
		desc: "If an opposing Pokemon switches out this turn, this move hits that Pokemon before it leaves the field, even if it was not the original target. If the user moves after an opponent using Flip Turn, Parting Shot, Teleport, U-turn, or Volt Switch, but not Baton Pass, it will hit that opponent before it leaves the field. Power doubles and no accuracy check is done if the user hits an opponent switching out, and the user's turn is over; if an opponent faints from this, the replacement Pokemon does not become active until the end of the turn.",
		shortDesc: "If a foe is switching out, hits it at 2x power.",
	},
	eggbomb: {
		inherit: true,
		accuracy: 100,
		basePower: 90,
		pp: 15,
		onTryHit(target, source, move) {
			if (source.isAlly(target)) {
				move.basePower = 0;
				move.infiltrates = true;
			}
		},
		onTryMove(source, target, move) {
			if (source.isAlly(target) && source.volatiles['healblock']) {
				this.attrLastMove('[still]');
				this.add('cant', source, 'move: Heal Block', move);
				return false;
			}
		},
		onHit(target, source, move) {
			if (source.isAlly(target)) {
				if (!this.heal(Math.floor(target.baseMaxhp * 0.5))) {
					return this.NOT_FAIL;
				}
			}
		},
		desc: "If the target is an ally, this move restores 1/2 of its maximum HP, rounded down, instead of dealing damage.",
		shortDesc: "If the target is an ally, heals 50% of its max HP.",
	},
	poltergeist: {
		inherit: true,
		onTry(source, target) {},
		onTryHit(target, source, move) {},
		onBasePower(basePower, source, target, move) {
			if (!target.getItem().id) return this.chainModify(0.5);
		},
		shortDesc: "0.5x power if the target has no held item.",
	},
	steelroller: {
		inherit: true,
		accuracy: 90,
		pp: 10,
		onTry() {},
		onBasePower(basePower, source, target, move) {
			if (!this.field.terrain) return this.chainModify(0.5);
		},
		desc: "Half power if there is no terrain active. Ends the effects of Electric Terrain, Grassy Terrain, Misty Terrain, and Psychic Terrain.",
		shortDesc: "0.5x power if there is no terrain active. Ends the terrain.",
	},
	burningbulwark: {
		inherit: true,
		pp: 5,
		condition: {
			inherit: true,
			onTryHit(target, source, move) {
				if (this.checkMoveBypassesProtect(move, source, target, false)) return;
				if (move.smartTarget) {
					move.smartTarget = false;
				} else {
					this.add('-activate', target, 'move: Protect');
				}
				const lockedmove = source.getVolatile('lockedmove');
				if (lockedmove) {
					if (source.volatiles['lockedmove'].duration === 2) {
						delete source.volatiles['lockedmove'];
					}
				}
				if (move.category === 'Physical' && !source.hasItem('protectivepads') &&
					!source.hasAbility('longreach')) {
					source.trySetStatus('brn', target);
				}
				return this.NOT_FAIL;
			},
			onHit(target, source, move) {
				if (move.isZOrMaxPowered && move.category === 'Physical' && !source.hasItem('protectivepads') &&
					!source.hasAbility('longreach')) {
					source.trySetStatus('brn', target);
				}
			},
		},
		desc: "The user is protected from most attacks made by other Pokemon during this turn, and Pokemon using physical moves against the user become burned. Non-damaging moves go through this protection. This move has a 1/X chance of being successful, where X starts at 1 and triples each time this move is successfully used. X resets to 1 if this move fails, if the user's last move used is not Baneful Bunker, Burning Bulwark, Detect, Endure, King's Shield, Max Guard, Obstruct, Protect, Quick Guard, Silk Trap, Spiky Shield, or Wide Guard, or if it was one of those moves and the user's protection was broken. Fails if the user moves last this turn.",
		shortDesc: "Protects from damaging attacks. Physical: burn.",
	},
	grassyterrain: {
		inherit: true,
		condition: {
			inherit: true,
			onBasePower(basePower, attacker, defender, move) {
				const weakenedMoves = ['earthquake', 'bulldoze', 'magnitude'];
				if (weakenedMoves.includes(move.id) && defender.isGrounded() && !defender.isSemiInvulnerable()) {
					this.debug('move weakened by grassy terrain');
					return this.chainModify(0.5);
				}
				if (move.type === 'Grass' && attacker.isGrounded()) {
					this.debug('grassy terrain boost');
					return this.chainModify(1.5);
				}
			},
		},
	},
	electricterrain: {
		inherit: true,
		condition: {
			inherit: true,
			onBasePower(basePower, attacker, defender, move) {
				if (move.type === 'Electric' && attacker.isGrounded() && !attacker.isSemiInvulnerable()) {
					this.debug('electric terrain boost');
					return this.chainModify(1.5);
				}
			},
		},
	},
	psychicterrain: {
		inherit: true,
		condition: {
			inherit: true,
			onBasePower(basePower, attacker, defender, move) {
				if (move.type === 'Psychic' && attacker.isGrounded() && !attacker.isSemiInvulnerable()) {
					this.debug('psychic terrain boost');
					return this.chainModify(1.5);
				}
			},
		},
	},
	thousandarrows: {
		inherit: true,
		onModifyMove(move, pokemon, target) {
			if (target?.hasType('Cosmic') && move.type === 'Ground') {
				move.ignoreImmunity = false;
			}
		},
	},
	feintattack: {
		inherit: true,
		onBasePower(basePower, source, target) {
			if (target.boosts.evasion > 0) return this.chainModify(1.5);
		},
		desc: "This move does not check accuracy. 1.5x power if the target's evasiveness is raised.",
		shortDesc: "Never misses. 1.5x power if the target's evasiveness is raised.",
	},
	shockwave: {
		inherit: true,
		onBasePower(basePower, source, target) {
			if (target.boosts.evasion > 0) return this.chainModify(1.5);
		},
		desc: "This move does not check accuracy. 1.5x power if the target's evasiveness is raised.",
		shortDesc: "Never misses. 1.5x power if the target's evasiveness is raised.",
	},
	magicalleaf: {
		inherit: true,
		onBasePower(basePower, source, target) {
			if (target.boosts.evasion > 0) return this.chainModify(1.5);
		},
		desc: "This move does not check accuracy. 1.5x power if the target's evasiveness is raised.",
		shortDesc: "Never misses. 1.5x power if the target's evasiveness is raised.",
	},
	acupressure: {
		inherit: true,
		onHit(target) {
			const order: StatIDExceptHP[] = ['spe', 'atk', 'spa', 'def', 'spd'];
			const vals = order.map(stat => target.getStat(stat, true, true));
			const max = Math.max(...vals);
			const min = Math.min(...vals);
			const boost: SparseBoostsTable = {};
			if (max === min) {
				for (const stat of order) {
					if (target.boosts[stat] < 6) boost[stat] = 1;
				}
			} else {
				const hi = order.find((stat, i) => vals[i] === max && target.boosts[stat] < 6);
				const lo = order.find((stat, i) => vals[i] === min && target.boosts[stat] < 6);
				if (hi) boost[hi] = 1;
				if (lo) boost[lo] = 1;
			}
			if (!Object.keys(boost).length) return false;
			this.boost(boost);
		},
		desc: "Raises the target's highest and lowest stats by 1 stage. Raises every stat by 1 stage if they are all equal.",
		shortDesc: "Raises the target's highest and lowest stats by 1.",
	},
	captivate: {
		inherit: true,
		onTryImmunity() {},
		target: "normal",
		type: "Fairy",
		desc: "Lowers the target's Special Attack by 2 stages.",
		shortDesc: "Lowers the target's Sp. Atk by 2.",
	},
	weatherball: {
		inherit: true,
		onModifyType(move, pokemon) {
			switch (pokemon.effectiveWeather()) {
			case 'sunnyday':
			case 'desolateland':
				move.type = 'Fire';
				break;
			case 'raindance':
			case 'primordialsea':
				move.type = 'Water';
				break;
			case 'sandstorm':
				move.type = 'Rock';
				break;
			case 'hail':
			case 'snowscape':
				move.type = 'Ice';
				break;
			case 'deltastream':
				move.type = 'Flying';
				break;
			}
		},
		onModifyMove(move, pokemon) {
			switch (pokemon.effectiveWeather()) {
			case 'sunnyday':
			case 'desolateland':
				move.basePower *= 2;
				break;
			case 'raindance':
			case 'primordialsea':
				move.basePower *= 2;
				break;
			case 'sandstorm':
				move.basePower *= 2;
				break;
			case 'hail':
			case 'snowscape':
				move.basePower *= 2;
				break;
			case 'deltastream':
				move.basePower *= 2;
				break;
			}
			this.debug(`BP: ${move.basePower}`);
		},
		desc: "Power doubles if a weather condition is active, and this move's type changes to match. Ice type during Hail or Snow, Water type during Heavy Rain or Rain, Rock type during Sandstorm, Fire type during Intense Sun or Sun, and Flying type during Strong Winds. If the user is holding Utility Umbrella and uses Weather Ball during Heavy Rain, Rain, Intense Sun, or Sun, this move remains Normal type and does not double in power.",
		shortDesc: "Power doubles and type varies in each weather.",
	},
	submerge: {
		basePower: 80,
		accuracy: 100,
		category: "Physical",
		name: "Submerge",
		pp: 10,
		priority: 0,
		flags: { contact: 1, charge: 1, protect: 1, mirror: 1,
			nonsky: 1, allyanim: 1, metronome: 1, nosleeptalk: 1, noassist: 1, failinstruct: 1 },
		onTryMove(attacker, defender, move) {
			if (attacker.removeVolatile(move.id)) {
				return;
			}
			if (attacker.hasAbility('gulpmissile') && attacker.species.name === 'Cramorant' && !attacker.transformed) {
				const forme = attacker.hp <= attacker.maxhp / 2 ? 'cramorantgorging' : 'cramorantgulping';
				attacker.formeChange(forme, move);
			}
			this.add('-prepare', attacker, move.name);
			if (!this.runEvent('ChargeMove', attacker, defender, move)) {
				return;
			}
			attacker.addVolatile('twoturnmove', defender);
			return null;
		},
		condition: {
			duration: 2,
			onImmunity(type, pokemon) {
				if (type === 'sandstorm' || type === 'hail') return false;
			},
			onInvulnerability(target, source, move) {
				if (['surf', 'whirlpool', 'tidalwave'].includes(move.id)) {
					return;
				}
				return false;
			},
			onSourceModifyDamage(damage, source, target, move) {
				if (move.id === 'surf' || move.id === 'whirlpool' || move.id === 'tidalwave') {
					return this.chainModify(2);
				}
			},
		},
		target: "normal",
		type: "Water",
		contestType: "Tough",
		shortDesc: "Dives underwater turn 1, strikes turn 2.",
	},
	spiritbarrage: {
		num: 0,
		basePower: 60,
		accuracy: 100,
		category: "Special",
		name: "Spirit Barrage",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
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
		target: "normal",
		type: "Ghost",
		contestType: "Tough",
		shortDesc: "Power doubles if user is damaged by the target.",
	},
	flutter: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Flutter",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		onHit(pokemon) {
			if (['', 'slp', 'frz'].includes(pokemon.status)) return false;
			pokemon.cureStatus();
		},
		target: "self",
		type: "Bug",
		contestType: "Tough",
		shortDesc: "User cures its burn, poison, or paralysis.",
	},
	infection: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Special",
		name: "Infection",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.status || target.hasAbility('comatose')) {
				this.debug('BP doubled from status condition');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Bug",
		contestType: "Tough",
		shortDesc: "Power doubles if the target has a status ailment.",
	},
	antimatter: {
		num: 0,
		basePower: 80,
		accuracy: 100,
		category: "Physical",
		name: "Antimatter",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	asteroidbelt: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Asteroid Belt",
		pp: 5,
		priority: 4,
		flags: { metronome: 1 },
		stallingMove: true,
		volatileStatus: 'asteroidbelt',
		onPrepareHit(pokemon) {
			return !!this.queue.willAct() && this.runEvent('StallMove', pokemon);
		},
		onHit(pokemon) {
			pokemon.addVolatile('stall');
		},
		condition: {
			duration: 1,
			onStart(target) {
				this.add('-singleturn', target, 'move: Protect');
			},
			onTryHitPriority: 3,
			onTryHit(target, source, move) {
				if (this.checkMoveBypassesProtect(move, source, target)) return;
				if (move.smartTarget) {
					move.smartTarget = false;
				} else {
					this.add('-activate', target, 'move: Protect');
				}
				const lockedmove = source.getVolatile('lockedmove');
				if (lockedmove) {

					if (source.volatiles['lockedmove'].duration === 2) {
						delete source.volatiles['lockedmove'];
					}
				}
				if (this.checkMoveMakesContact(move, source, target)) {
					this.damage(source.baseMaxhp / 8, source, target);
				}
				return this.NOT_FAIL;
			},
			onHit(target, source, move) {
				if (move.isZOrMaxPowered && this.checkMoveMakesContact(move, source, target)) {
					this.damage(source.baseMaxhp / 8, source, target);
				}
			},
		},
		target: "self",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "Protects from moves. Contact: loses 1/8 max HP.",
	},
	blackhole: {
		basePower: 90,
		accuracy: 100,
		category: "Special",
		name: "Black Hole",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		volatileStatus: 'blackhole',
		condition: {
			noCopy: true,
			onStart(pokemon) {
				let applies = false;
				if (pokemon.hasType('Flying') || pokemon.hasAbility('levitate')) applies = true;
				if (pokemon.hasItem('ironball') || pokemon.volatiles['ingrain'] ||
					this.field.getPseudoWeather('gravity')) applies = false;
				if (pokemon.removeVolatile('fly') || pokemon.removeVolatile('bounce')) {
					applies = true;
					this.queue.cancelMove(pokemon);
					pokemon.removeVolatile('twoturnmove');
				}
				if (pokemon.volatiles['magnetrise']) {
					applies = true;
					delete pokemon.volatiles['magnetrise'];
				}
				if (pokemon.volatiles['telekinesis']) {
					applies = true;
					delete pokemon.volatiles['telekinesis'];
				}
				if (!applies) return false;
				this.add('-start', pokemon, 'Black Hole');
			},
			onGrounded() {
				return true;
			},
			onRestart(pokemon) {
				if (pokemon.removeVolatile('fly') || pokemon.removeVolatile('bounce')) {
					this.queue.cancelMove(pokemon);
					pokemon.removeVolatile('twoturnmove');
					this.add('-start', pokemon, 'Black Hole');
				}
			},
		},
		target: "allAdjacentFoes",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "Grounds target.",
	},
	shootingstar: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Shooting Star",
		pp: 5,
		priority: 1,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onTry(source, target) {
			const action = this.queue.willMove(target);
			const move = action?.choice === 'move' ? action.move : null;
			if (!move || (move.category === 'Status' && move.id !== 'mefirst') || target.volatiles['mustrecharge']) {
				return false;
			}
		},
		target: "normal",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "Usually goes first. Fails if target is not attacking.",
	},
	spaceinvaders: {
		num: 0,
		basePower: 1,
		basePowerCallback(pokemon, target, move) {
			const setSpecies = this.dex.species.get(move.allies!.shift()!.set.species);
			const bp = 5 + Math.floor(setSpecies.baseStats.atk / 10);
			this.debug(`BP for ${setSpecies.name} hit: ${bp}`);
			return bp;
		},
		accuracy: 100,
		category: "Physical",
		name: "Space Invaders",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, allyanim: 1 },
		onModifyMove(move, pokemon) {
			move.allies = pokemon.side.pokemon.filter(ally => ally === pokemon || !ally.fainted && !ally.status);
			move.multihit = move.allies.length;
		},
		target: "normal",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "All healthy allies aid in damaging the target.",
	},
	starsaligned: {
		num: 0,
		basePower: 20,
		accuracy: 100,
		category: "Special",
		name: "Stars Aligned",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			const bp = move.basePower + 20 * pokemon.positiveBoosts();
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: " + 20 power for each of the user's stat boosts.",
	},
	blackout: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Blackout",
		pp: 15,
		priority: 0,
		flags: { metronome: 1 },
		pseudoWeather: 'blackout',
		condition: {
			duration: 5,
			onFieldStart(field, source) {
				this.add('-fieldstart', 'move: Blackout', `[of] ${source}`);
			},
			onBasePowerPriority: 1,
			onBasePower(basePower, attacker, defender, move) {
				if (move.type === 'Light') {
					this.debug('blackout weaken');
					return this.chainModify([1352, 4096]);
				}
			},
			onFieldResidualOrder: 27,
			onFieldResidualSubOrder: 3,
			onFieldEnd() {
				this.add('-fieldend', 'move: Blackout');
			},
		},
		target: "all",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "For 5 turns, Light-type attacks have 1/3 power.",
	},
	evilthorn: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Evil Thorn",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Fairy') return 1;
		},
		secondary: {
			chance: 10,
			status: 'slp',
		},
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "10% chance to sleep target. Supereffective on Fairy.",
	},
	scoresettler: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Score Settler",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, pokemon) {
			if (pokemon.side.faintedLastTurn) {
				this.debug('Boosted for a faint last turn');
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "Power doubles if an ally fainted last turn.",
	},
	sinfulsmite: {
		num: 0,
		basePower: 60,
		accuracy: 100,
		category: "Physical",
		name: "Sinful Smite",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	dragonmagic: {
		basePower: 0,
		accuracy: 75,
		category: "Status",
		name: "Dragon Magic",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, sound: 1, protect: 1, reflectable: 1, mirror: 1 },
		onHit(target, source) {
			const statuses: string[] = [];
			for (const [status, weight] of [['brn', 3], ['frz', 3], ['par', 3], ['psn', 4], ['slp', 2]] as const) {
				if (!target.status && target.runStatusImmunity(status)) {
					for (let i = 0; i < weight; i++) statuses.push(status);
				}
			}
			if (!statuses.length) return false;
			target.trySetStatus(this.sample(statuses), source);
		},
		target: "normal",
		type: "Dragon",
		contestType: "Tough",
		shortDesc: "Inflicts a random status condition the target can take.",
	},
	changelings: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Changelings",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, bypasssub: 1, allyanim: 1 },
		onHit(target, source) {
			const targetBoosts: SparseBoostsTable = {};
			const sourceBoosts: SparseBoostsTable = {};

			let i: BoostID;
			for (i in target.boosts) {
				targetBoosts[i] = target.boosts[i];
				sourceBoosts[i] = source.boosts[i];
			}

			target.setBoost(sourceBoosts);
			source.setBoost(targetBoosts);

			this.add('-swapboost', source, target, '[from] move: Changelings');
		},
		target: "normal",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Swaps stat stages with target.",
	},
	fairytale: {
		num: 0,
		basePower: 0,
		accuracy: 100,
		category: "Status",
		name: "Fairy Tale",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, reflectable: 1, mirror: 1 },
		onHit(target) {
			if (target.getTypes().join() === 'Fairy' || !target.setType('Fairy')) {


				this.add('-fail', target);
				return null;
			}
			this.add('-start', target, 'typechange', 'Fairy');
		},
		target: "normal",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Changes the target's type to Fairy.",
	},
	oberonswrath: {
		num: 0,
		basePower: 150,
		accuracy: 100,
		category: "Physical",
		name: "Oberon's Wrath",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			const bp = move.basePower * pokemon.hp / pokemon.maxhp;
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "allAdjacentFoes",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Less power as user's HP decreases. Hits foe(s).",
	},
	peekaboo: {
		basePower: 40,
		accuracy: 100,
		category: "Special",
		name: "Peekaboo",
		pp: 10,
		priority: 3,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Peekaboo only works on your first turn out.");
				return false;
			}
		},
		secondary: {
			chance: 100,
			volatileStatus: 'flinch',
		},
		target: "normal",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Hits first. First turn out only. 100% flinch chance.",
	},
	sirenssong: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Siren's Song",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		secondary: {
			chance: 100,
			onHit(target, source, move) {
				if (source.isActive) target.addVolatile('trapped', source, move, 'trapper');
			},
		},
		target: "normal",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	valkyriechariot: {
		num: 0,
		basePower: 110,
		accuracy: 90,
		category: "Physical",
		name: "Valkyrie Chariot",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, gravity: 1 },
		hasCrashDamage: true,
		onMoveFail(target, source, move) {
			this.damage(source.baseMaxhp / 2, source, source, this.dex.conditions.get('Valkyrie Chariot'));
		},
		target: "normal",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "User is hurt by 50% of its max HP if it misses.",
	},
	wildimagination: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Wild Imagination",
		pp: 30,
		priority: 0,
		flags: { metronome: 1 },
		onHit(target) {
			const order: StatIDExceptHP[] = ['spe', 'atk', 'spa', 'def', 'spd'];
			const vals = order.map(stat => target.getStat(stat, true, true));
			const max = Math.max(...vals);
			const min = Math.min(...vals);
			const boost: SparseBoostsTable = {};
			if (max === min) {
				for (const stat of order) {
					if (target.boosts[stat] < 6) boost[stat] = 1;
				}
			} else {
				const hi = order.find((stat, i) => vals[i] === max && target.boosts[stat] < 6);
				const lo = order.find((stat, i) => vals[i] === min && target.boosts[stat] < 6);
				if (hi) boost[hi] = 1;
				if (lo) boost[lo] = 1;
			}
			if (!Object.keys(boost).length) return false;
			this.boost(boost);
		},
		target: "adjacentAllyOrSelf",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Raises user's lowest and highest stats by 1 stage.",
	},
	battleofwits: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Battle of Wits",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Psychic') return 1;
		},
		target: "normal",
		type: "Fighting",
		contestType: "Tough",
		shortDesc: "Super effective on Psychic.",
	},
	parry: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Parry",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, pokemon) {
			if (pokemon.side.faintedLastTurn) {
				this.debug('Boosted for a faint last turn');
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Fighting",
		contestType: "Tough",
		shortDesc: "Power doubles if an ally fainted last turn.",
	},
	fireball: {
		accuracy: 90,
		basePower: 40,
		basePowerCallback(pokemon, target, move) {
			let bp = move.basePower;
			const fireballData = pokemon.volatiles['fireball'];
			if (fireballData?.hitCount) {
				bp *= 2 ** fireballData.contactHitCount;
			}
			if (fireballData && pokemon.status !== 'slp') {
				fireballData.hitCount++;
				fireballData.contactHitCount++;
				if (fireballData.hitCount < 5) {
					fireballData.duration = 2;
				}
			}
			this.debug(`BP: ${bp}`);
			return bp;
		},
		category: "Physical",
		name: "Fire Ball",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, failinstruct: 1, bullet: 1, noparentalbond: 1 },
		onModifyMove(move, pokemon, target) {
			if (pokemon.volatiles['fireball'] || pokemon.status === 'slp' || !target) return;
			pokemon.addVolatile('fireball');
			if (move.sourceEffect) pokemon.lastMoveTargetLoc = pokemon.getLocOf(target);
		},
		onAfterMove(source, target, move) {
			const fireballData = source.volatiles["fireball"];
			if (
				fireballData?.hitCount === 5 &&
				fireballData.contactHitCount < 5
			) {
				source.addVolatile("rolloutstorage");
				source.volatiles["rolloutstorage"].contactHitCount =
					fireballData.contactHitCount;
			}
		},
		condition: {
			duration: 1,
			onLockMove: 'fireball',
			onStart() {
				this.effectState.hitCount = 0;
				this.effectState.contactHitCount = 0;
			},
			onResidual(target) {
				if (target.lastMove?.id === 'struggle') {
					delete target.volatiles['fireball'];
				}
			},
		},
		target: "normal",
		type: "Fire",
		desc: "If this move is successful, the user is locked into this move and cannot make another move until it misses, 5 turns have passed, or the attack cannot be used. Power doubles with each successful hit of this move. If this move is called by Sleep Talk, the move is used for one turn.",
		shortDesc: "Power doubles with each hit. Repeats for 5 turns.",
	},
	erosion: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Erosion",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Rock') return 1;
		},
		target: "normal",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "Super effective on Rock.",
	},
	streamrush: {
		num: 0,
		basePower: 1,
		accuracy: 100,
		category: "Physical",
		name: "Stream Rush",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target) {
			let ratio = Math.floor(pokemon.getStat('spe') / target.getStat('spe'));
			if (!isFinite(ratio)) ratio = 0;
			const bp = [40, 60, 80, 120, 150][Math.min(ratio, 4)];
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "More power the faster the user is than the target.",
	},
	turbulence: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Special",
		name: "Turbulence",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, wind: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			const item = target.takeItem();
			if (item) {
				this.add('-enditem', target, item.name, '[from] move: Turbulence', `[of] ${source}`);
			}
		},
		target: "normal",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
	},
	burningofuda: {
		num: 0,
		basePower: 20,
		accuracy: 90,
		category: "Special",
		name: "Burning Ofuda",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			return 20 * move.hit;
		},
		multihit: 3,
		multiaccuracy: true,
		target: "normal",
		type: "Ghost",
		contestType: "Tough",
		shortDesc: "Hits 3 times. Each hit can miss, but power rises.",
	},
	grimreaper: {
		num: 0,
		basePower: 50,
		accuracy: 100,
		category: "Physical",
		name: "Grim Reaper",
		pp: 25,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, slicing: 1 },
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) this.boost({ atk: 2 }, pokemon, pokemon, move);
		},
		target: "normal",
		type: "Ghost",
		contestType: "Tough",
		shortDesc: "Raises user's Attack by 2 if this KOes the target.",
	},
	edenfruit: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Eden Fruit",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		volatileStatus: 'edenfruit',
		onTry(source, target, move) {
			if (source.volatiles['geomancy'] || source.volatiles['edenfruit']) return false;
		},
		condition: {
			onStart(pokemon) {
				this.add('-start', pokemon, 'move: Geomancy');
			},
			onTrapPokemon(pokemon) {
				pokemon.tryTrap();
			},
			onGrounded() {
				return true;
			},
			onResidualOrder: 7,
			onResidual(pokemon) {
				this.heal(pokemon.baseMaxhp / 16);
			},
			onDragOut(pokemon) {
				this.add('-activate', pokemon, 'move: Eden Fruit');
				return null;
			},
		},
		boosts: {
			def: 1,
			spd: 1,
		},
		target: "self",
		type: "Grass",
		contestType: "Tough",
		shortDesc: "Raises the user's Defense and Sp. Def by 1. Ingrains User.",
	},
	flytrap: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Fly Trap",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, bite: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Bug') return 1;
		},
		target: "normal",
		type: "Grass",
		contestType: "Tough",
		shortDesc: "Super effective on Bug.",
	},
	vexingvines: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Vexing Vines",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, reflectable: 1, mirror: 1 },
		onHit(target, source, move) {
			return target.addVolatile('trapped', source, move, 'trapper');
		},
		target: "allAdjacentFoes",
		type: "Grass",
		contestType: "Tough",
		shortDesc: "Traps foe(s).",
	},
	continentalrift: {
		basePower: 100,
		accuracy: 90,
		category: "Special",
		name: "Continental Rift",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
		},
		ignoreAbility: true,
		target: "normal",
		type: "Ground",
		contestType: "Tough",
		shortDesc: "Ignores the Abilities of other Pokemon. Physical if user's Atk > Sp. Atk.",
	},
	goldrush: {
		num: 0,
		basePower: 75,
		accuracy: 100,
		category: "Physical",
		name: "Gold Rush",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Ground",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	mudshackles: {
		num: 0,
		basePower: 55,
		accuracy: 100,
		category: "Special",
		name: "Mud Shackles",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		secondary: {
			chance: 100,
			onHit(target, source, move) {
				if (source.isActive) target.addVolatile('trapped', source, move, 'trapper');
			},
		},
		target: "allAdjacentFoes",
		type: "Ground",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	seismicshift: {
		basePower: 1,
		accuracy: 100,
		category: "Special",
		name: "Seismic Shift",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target) {
			const targetWeight = target.getWeight();
			let bp;
			if (targetWeight >= 2000) {
				bp = 120;
			} else if (targetWeight >= 1000) {
				bp = 100;
			} else if (targetWeight >= 500) {
				bp = 80;
			} else if (targetWeight >= 250) {
				bp = 60;
			} else if (targetWeight >= 100) {
				bp = 40;
			} else {
				bp = 20;
			}
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Ground",
		contestType: "Tough",
		shortDesc: "More power the heavier the target.",
	},
	frozenheart: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Frozen Heart",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		onHit(target, source, move) {
			this.add('-activate', source, 'move: Aromatherapy');
			let success = false;
			const allies = [...target.side.pokemon, ...target.side.allySide?.pokemon || []];
			for (const ally of allies) {
				if (ally !== source && !this.suppressingAbility(ally)) {
					if (ally.hasAbility('goodasgold')) {
						this.add('-immune', ally, '[from] ability: Good as Gold');
						continue;
					}
					if (ally.volatiles['substitute'] && !move.infiltrates) continue;
				}
				if (ally.cureStatus()) success = true;
			}
			return success;
		},
		target: "allySide",
		type: "Ice",
		contestType: "Tough",
		shortDesc: "Cures the user's party of all status conditions.",
	},
	hypothermia: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Special",
		name: "Hypothermia",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.status || target.hasAbility('comatose')) {
				this.debug('BP doubled from status condition');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Ice",
		contestType: "Tough",
		shortDesc: "Power doubles if the target has a status ailment.",
	},
	cleanse: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Cleanse",
		pp: 15,
		priority: 0,
		flags: { protect: 1, reflectable: 1, mirror: 1, bypasssub: 1, metronome: 1 },
		onHit(target, source, move) {
			let success = false;
			if (!target.volatiles['substitute'] || move.infiltrates) success = !!this.boost({ evasion: -1 });
			const removeAll = ['spikes', 'toxicspikes', 'stealthrock', 'stickyweb', 'gmaxsteelsurge'];
			const removeTarget = ['reflect', 'lightscreen', 'auroraveil', 'safeguard', 'mist', ...removeAll];
			for (const targetCondition of removeTarget) {
				if (target.side.removeSideCondition(targetCondition)) {
					if (!removeAll.includes(targetCondition)) continue;
					this.add('-sideend', target.side, this.dex.conditions.get(targetCondition).name, '[from] move: Defog', `[of] ${source}`);
					success = true;
				}
			}
			for (const sideCondition of removeAll) {
				if (source.side.removeSideCondition(sideCondition)) {
					this.add('-sideend', source.side, this.dex.conditions.get(sideCondition).name, '[from] move: Defog', `[of] ${source}`);
					success = true;
				}
			}
			this.field.clearTerrain();
			return success;
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		desc: "Lowers the target's evasiveness by 1 stage. If this move is successful and whether or not the target's evasiveness was affected, the effects of Reflect, Light Screen, Aurora Veil, Safeguard, Mist, Spikes, Toxic Spikes, Stealth Rock, and Sticky Web end for the target's side, and the effects of Spikes, Toxic Spikes, Stealth Rock, and Sticky Web end for the user's side. Ignores a target's substitute, although a substitute will still block the lowering of evasiveness. If there is a terrain active and this move is successful, the terrain will be cleared.",
		shortDesc: "-1 evasion; ends user and target hazards/terrain.",
	},
	coupdegrace: {
		num: 0,
		basePower: 60,
		accuracy: 100,
		category: "Physical",
		name: "Coup de Grace",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, slicing: 1 },
		onBasePower(basePower, pokemon, target) {
			if (target.hp * 2 <= target.maxhp) {
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Power doubles if the target's HP is 50% or less.",
	},
	divinevision: {
		num: 0,
		basePower: 120,
		accuracy: 90,
		category: "Special",
		name: "Divine Vision",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, futuremove: 1 },
		ignoreImmunity: true,
		onTry(source, target) {
			if (!target.side.addSlotCondition(target, 'futuremove')) return false;
			Object.assign(target.side.slotConditions[target.position]['futuremove'], {
				move: 'divinevision',
				source,
				moveData: {
					id: 'divinevision',
					name: "Divine Vision",
					accuracy: 90,
					basePower: 120,
					category: "Special",
					priority: 0,
					flags: { allyanim: 1, metronome: 1, futuremove: 1 },
					ignoreImmunity: false,
					effectType: 'Move',
					type: 'Light',
				},
			});
			this.add('-start', source, 'move: Divine Vision');
			return this.NOT_FAIL;
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Hits two turns after being used.",
	},
	guardianangel: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Guardian Angel",
		pp: 10,
		priority: 3,
		flags: { metronome: 1 },
		sideCondition: 'guardianangel',
		onTry() {
			return !!this.queue.willAct();
		},
		condition: {
			duration: 1,
			onSideStart(target, source) {
				this.add('-singleturn', source, 'Guardian Angel');
			},
			onTryHitPriority: 3,
			onTryHit(target, source, move) {
				if (['self', 'all'].includes(move.target) || move.category !== 'Status') return;
				this.add('-activate', target, 'move: Guardian Angel');
				return this.NOT_FAIL;
			},
		},
		target: "allySide",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Protects allies from Status moves this turn.",
	},
	hallowedground: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Hallowed Ground",
		pp: 10,
		priority: 0,
		flags: { snatch: 1, nonsky: 1, noassist: 1, failcopycat: 1 },
		stallingMove: true,
		sideCondition: 'hallowedground',
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Hallowed Ground only works on your first turn out.");
				return false;
			}
			return !!this.queue.willAct();
		},
		condition: {
			duration: 1,
			onSideStart(target, source) {
				this.add('-singleturn', source, 'Hallowed Ground');
			},
			onTryHitPriority: 3,
			onTryHit(target, source, move) {
				if (move.target === 'self') return;
				if (this.checkMoveBypassesProtect(move, source, target, false)) return;
				this.add('-activate', target, 'move: Hallowed Ground', move.name);
				const lockedmove = source.getVolatile('lockedmove');
				if (lockedmove) {
					if (source.volatiles['lockedmove'].duration === 2) {
						delete source.volatiles['lockedmove'];
					}
				}
				return this.NOT_FAIL;
			},
		},
		target: "allySide",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Protects allies from damaging attacks. Turn 1 only.",
	},
	luminousblade: {
		basePower: 125,
		accuracy: 100,
		category: "Physical",
		name: "Luminous Blade",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, slicing: 1 },
		onTryMove(attacker, defender, move) {
			if (attacker.removeVolatile(move.id)) {
				return;
			}
			this.add('-prepare', attacker, move.name);
			if (['sunnyday', 'desolateland'].includes(attacker.effectiveWeather(undefined, true))) {
				this.attrLastMove('[still]');
				this.addMove('-anim', attacker, move.name, defender);
				return;
			}
			if (!this.runEvent('ChargeMove', attacker, defender, move)) {
				return;
			}
			attacker.addVolatile('twoturnmove', defender);
			return null;
		},
		onBasePower(basePower, pokemon, target) {
			const weakWeathers = ['raindance', 'primordialsea', 'sandstorm', 'hail', 'snowscape'];
			if (weakWeathers.includes(pokemon.effectiveWeather())) {
				this.debug('weakened by weather');
				return this.chainModify(0.5);
			}
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Charges turn 1. Hits turn 2. No charge in sunlight. Halved in other weather.",
	},
	purge: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Purge",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.status || target.hasAbility('comatose')) {
				this.debug('BP doubled from status condition');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Power doubles if the target has a status ailment.",
	},
	rayoflight: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Ray of Light",
		pp: 15,
		priority: 0,
		flags: { snatch: 1, heal: 1 },
		onHit(pokemon) {
			const success = !!this.heal(this.modify(pokemon.maxhp, 0.25));
			return pokemon.cureStatus() || success;
		},
		target: "allies",
		type: "Light",
		contestType: "Tough",
		shortDesc: "User and allies: healed 1/4 max HP, status cured.",
	},
	rebuke: {
		num: 0,
		basePower: 60,
		accuracy: 100,
		category: "Physical",
		name: "Rebuke",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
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
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Power doubles if user is damaged by the target.",
	},
	repentance: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Repentance",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, sound: 1, snatch: 1 },
		onHit(target) {
			if (target.hp <= target.maxhp / 2 || target.boosts.spa >= 6 || target.maxhp === 1) {
				return false;
			}
			this.directDamage(target.maxhp / 2);
			this.boost({ spa: 12 }, target);
		},
		target: "self",
		type: "Light",
		contestType: "Tough",
		shortDesc: "User loses 50% max HP. Maximizes Sp. Atk.",
	},
	bearhug: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Bear Hug",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, reflectable: 1, mirror: 1 },
		onHit(target, source, move) {
			return target.addVolatile('trapped', source, move, 'trapper');
		},
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	clonesurge: {
		num: 0,
		basePower: 40,
		accuracy: 100,
		category: "Special",
		name: "Clone Surge",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			let bp = move.basePower;
			if (this.field.pseudoWeather.echoedvoice) {
				bp = move.basePower * this.field.pseudoWeather.echoedvoice.multiplier;
			}
			this.debug(`BP: ${move.basePower}`);
			return bp;
		},
		onTryMove() {
			this.field.addPseudoWeather('echoedvoice');
		},
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Power increases when used on consecutive turns, like Echoed Voice.",
	},
	curbstomp: {
		basePower: 1,
		accuracy: 100,
		category: "Physical",
		name: "Curb Stomp",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target) {
			const targetWeight = target.getWeight();
			const pokemonWeight = pokemon.getWeight();
			let bp;
			if (pokemonWeight >= targetWeight * 5) {
				bp = 120;
			} else if (pokemonWeight >= targetWeight * 4) {
				bp = 100;
			} else if (pokemonWeight >= targetWeight * 3) {
				bp = 80;
			} else if (pokemonWeight >= targetWeight * 2) {
				bp = 60;
			} else {
				bp = 40;
			}
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "More power the heavier the user than the target.",
	},
	fantasyseal: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Fantasy Seal",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Ghost') return 1;
		},
		ignoreImmunity: { 'Normal': true },
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Super effective on Ghost.",
	},
	genesis: {
		basePower: 100,
		accuracy: 90,
		category: "Special",
		name: "Genesis",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) {
				if (this.field.weather && this.field.weatherState.duration) this.field.weatherState.duration += 1;
				if (this.field.terrain && this.field.terrainState.duration) this.field.terrainState.duration += 1;
			};
		},
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Extends weather/terrain duration by 1 turn on KO.",
	},
	powernap: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Power Nap",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		onHit(target, source) {
			this.add('-activate', source, 'move: Heal Bell');
			let success = false;
			const allies = [...target.side.pokemon, ...target.side.allySide?.pokemon || []];
			for (const ally of allies) {
				if (ally !== source && !this.suppressingAbility(ally)) {
					if (ally.hasAbility('goodasgold')) {
						this.add('-immune', ally, '[from] ability: Good as Gold');
						continue;
					}
				}
				if (ally.cureStatus()) success = true;
			}
			return success;
		},
		target: "allyTeam",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Cures the user's party of all status conditions.",
	},
	shutdown: {
		basePower: 40,
		accuracy: 100,
		category: "Physical",
		name: "Shutdown",
		pp: 10,
		priority: 3,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Shutdown only works on your first turn out.");
				return false;
			}
		},
		secondary: {
			chance: 100,
			volatileStatus: 'flinch',
		},
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Hits first. First turn out only. 100% flinch chance.",
	},
	slicingtail: {
		num: 0,
		basePower: 20,
		accuracy: 90,
		category: "Physical",
		name: "Slicing Tail",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, slicing: 1 },
		basePowerCallback(pokemon, target, move) {
			return 20 * move.hit;
		},
		multihit: 3,
		multiaccuracy: true,
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Hits 3 times. Each hit can miss, but power rises.",
	},
	allergy: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Special",
		name: "Allergy",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.status || target.hasAbility('comatose')) {
				this.debug('BP doubled from status condition');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Poison",
		contestType: "Tough",
		shortDesc: "Power doubles if the target has a status ailment.",
	},
	spoil: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Spoil",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			const item = target.takeItem();
			if (item) {
				this.add('-enditem', target, item.name, '[from] move: Spoil', `[of] ${source}`);
			}
		},
		target: "normal",
		type: "Poison",
		contestType: "Tough",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
	},
	checkmate: {
		basePower: 50,
		accuracy: 100,
		category: "Special",
		name: "Checkmate",
		pp: 25,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) this.boost({ spa: 2 }, pokemon, pokemon, move);
		},
		target: "normal",
		type: "Psychic",
		contestType: "Tough",
		shortDesc: "Raises user's Sp. Atk by 2 if this KOes the target.",
	},
	bejeweled: {
		num: 0,
		basePower: 90,
		accuracy: 100,
		category: "Special",
		name: "Bejeweled",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		secondary: {
			chance: 20,
			onHit(target, source) {
				const status = this.sample(['brn', 'par', 'frz']);
				target.trySetStatus(status, source);
			},
		},
		target: "normal",
		type: "Rock",
		contestType: "Tough",
		shortDesc: "20% chance to burn, freeze, or paralyze target.",
	},
	gemstorm: {
		basePower: 110,
		accuracy: 70,
		category: "Special",
		name: "Gem Storm",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onModifyMove(move) {
			if (this.field.isWeather('sandstorm')) move.accuracy = true;
		},
		target: "allAdjacentFoes",
		type: "Rock",
		contestType: "Tough",
		shortDesc: "Can't miss in Sandstorm.",
	},
	battlecry: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Battle Cry",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		secondary: {
			chance: 100,
			onHit(target, source, move) {
				if (source.isActive) target.addVolatile('trapped', source, move, 'trapper');
			},
		},
		target: "allAdjacentFoes",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	crescendo: {
		num: 0,
		basePower: 40,
		accuracy: 90,
		category: "Special",
		name: "Crescendo",
		pp: 25,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1, failinstruct: 1, noparentalbond: 1 },
		basePowerCallback(pokemon, target, move) {
			let bp = move.basePower;
			const crescendoData = pokemon.volatiles['crescendo'];
			if (crescendoData?.hitCount) {
				bp *= 2 ** crescendoData.contactHitCount;
			}
			if (crescendoData && pokemon.status !== 'slp') {
				crescendoData.hitCount++;
				crescendoData.contactHitCount++;
				if (crescendoData.hitCount < 5) {
					crescendoData.duration = 2;
				}
			}
			this.debug(`BP: ${bp}`);
			return bp;
		},
		onModifyMove(move, pokemon, target) {
			if (pokemon.volatiles['crescendo'] || pokemon.status === 'slp' || !target) return;
			pokemon.addVolatile('crescendo');
			if (move.sourceEffect) pokemon.lastMoveTargetLoc = pokemon.getLocOf(target);
		},
		onAfterMove(source, target, move) {
			const crescendoData = source.volatiles["crescendo"];
			if (
				crescendoData?.hitCount === 5 &&
				crescendoData.contactHitCount < 5
			) {
				source.addVolatile("rolloutstorage");
				source.volatiles["rolloutstorage"].contactHitCount =
					crescendoData.contactHitCount;
			}
		},
		condition: {
			duration: 1,
			onLockMove: 'crescendo',
			onStart() {
				this.effectState.hitCount = 0;
				this.effectState.contactHitCount = 0;
			},
			onResidual(target) {
				if (target.lastMove?.id === 'struggle') {
					delete target.volatiles['crescendo'];
				}
			},
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Power doubles with each hit. Repeats for 5 turns.",
	},
	philharmonic: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Philharmonic",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, sound: 1, heal: 1 },
		onHit(pokemon) {
			const success = !!this.heal(this.modify(pokemon.maxhp, 0.25));
			return pokemon.cureStatus() || success;
		},
		target: "allies",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "User and allies: healed 1/4 max HP, status cured.",
	},
	rallentando: {
		num: 0,
		basePower: 0,
		accuracy: 100,
		category: "Status",
		name: "Rallentando",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1, reflectable: 1 },
		onHit(target, source, move) {
			const success = this.boost({ atk: -1, spa: -1 }, target, source);
			if (!success && !target.hasAbility('mirrorarmor')) {
				delete move.selfSwitch;
			}
		},
		selfSwitch: true,
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Lowers target's Atk, Sp. Atk by 1. User switches.",
	},
	schizophrenia: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Schizophrenia",
		pp: 30,
		priority: 0,
		flags: { metronome: 1, sound: 1 },
		onHit(target) {
			const order: StatIDExceptHP[] = ['spe', 'atk', 'spa', 'def', 'spd'];
			const vals = order.map(stat => target.getStat(stat, true, true));
			const max = Math.max(...vals);
			const min = Math.min(...vals);
			const boost: SparseBoostsTable = {};
			if (max === min) {
				for (const stat of order) {
					if (target.boosts[stat] < 6) boost[stat] = 1;
				}
			} else {
				const hi = order.find((stat, i) => vals[i] === max && target.boosts[stat] < 6);
				const lo = order.find((stat, i) => vals[i] === min && target.boosts[stat] < 6);
				if (hi) boost[hi] = 1;
				if (lo) boost[lo] = 1;
			}
			if (!Object.keys(boost).length) return false;
			this.boost(boost);
		},
		target: "adjacentAllyOrSelf",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Raises user's lowest and highest stats by 1 stage.",
	},
	songofsilence: {
		num: 0,
		basePower: 60,
		accuracy: true,
		category: "Special",
		name: "Song of Silence",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	staccato: {
		basePower: 40,
		accuracy: 100,
		category: "Special",
		name: "Staccato",
		pp: 30,
		priority: 3,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Staccato only works on your first turn out.");
				return false;
			}
		},
		secondary: {
			chance: 100,
			volatileStatus: 'flinch',
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Hits first. First turn out only. 100% flinch chance.",
	},
	wail: {
		basePower: 75,
		accuracy: 100,
		category: "Physical",
		name: "Wail",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		onBasePower(basePower, source) {
			if (source.statsLoweredThisTurn) {
				this.debug('wail buff');
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "2x power if the user had a stat lowered this turn.",
	},
	goldenbullet: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Golden Bullet",
		pp: 5,
		priority: 1,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onTry(source, target) {
			const action = this.queue.willMove(target);
			const move = action?.choice === 'move' ? action.move : null;
			if (!move || (move.category === 'Status' && move.id !== 'mefirst') || target.volatiles['mustrecharge']) {
				return false;
			}
		},
		target: "normal",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Usually goes first. Fails if target is not attacking.",
	},
	timebomb: {
		num: 0,
		basePower: 60,
		accuracy: 100,
		category: "Special",
		name: "Time Bomb",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, bullet: 1 },
		onBasePower(basePower, pokemon) {
			if (pokemon.side.faintedLastTurn) {
				this.debug('Boosted for a faint last turn');
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Power doubles if an ally fainted last turn.",
	},
	surgingblow: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Surging Blow",
		pp: 5,
		priority: 1,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, punch: 1 },
		onTry(source, target) {
			const action = this.queue.willMove(target);
			const move = action?.choice === 'move' ? action.move : null;
			if (!move || (move.category === 'Status' && move.id !== 'mefirst') || target.volatiles['mustrecharge']) {
				return false;
			}
		},
		target: "normal",
		type: "Water",
		contestType: "Tough",
		shortDesc: "Usually goes first. Fails if target is not attacking.",
	},
	satelliteray: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Satellite Ray",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Cosmic') return 1;
		},
		target: "normal",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Super effective on Cosmic.",
	},
	concoction: {
		basePower: 100,
		accuracy: 90,
		category: "Special",
		name: "Concoction",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
		},
		target: "normal",
		type: "Poison",
		contestType: "Tough",
		shortDesc: "Physical if user's Atk > Sp. Atk.",
	},
	cruelwhip: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Cruel Whip",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.status || target.hasAbility('comatose')) {
				this.debug('BP doubled from status condition');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "Power doubles if the target has a status ailment.",
	},
	bombardment: {
		basePower: 100,
		accuracy: 90,
		category: "Special",
		name: "Bombardment",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, bullet: 1 },
		onModifyMove(move, pokemon) {
			if (pokemon.getStat('atk', false, true) > pokemon.getStat('spa', false, true)) move.category = 'Physical';
		},
		target: "normal",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Physical if user's Atk > Sp. Atk.",
	},
	powerdrill: {
		num: 0,
		basePower: 75,
		accuracy: 100,
		category: "Physical",
		name: "Power Drill",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onTryHit(pokemon) {

			pokemon.side.removeSideCondition('reflect');
			pokemon.side.removeSideCondition('lightscreen');
			pokemon.side.removeSideCondition('auroraveil');
		},
		target: "normal",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Destroys screens, unless the target is immune.",
	},
	sonicwave: {
		num: 0,
		basePower: 1,
		accuracy: 100,
		category: "Physical",
		name: "Sonic Wave",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		damageCallback(pokemon) {
			return (this.random(50, 151) * pokemon.level) / 100;
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Random damage equal to 0.5x-1.5x user's level.",
	},
	shatter: {
		num: 0,
		basePower: 75,
		accuracy: 100,
		category: "Physical",
		name: "Shatter",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, sound: 1 },
		onTryHit(pokemon) {

			pokemon.side.removeSideCondition('reflect');
			pokemon.side.removeSideCondition('lightscreen');
			pokemon.side.removeSideCondition('auroraveil');
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "Destroys screens, unless the target is immune.",
	},
	gravitypress: {
		basePower: 1,
		accuracy: 100,
		category: "Physical",
		name: "Gravity Press",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target) {
			const targetWeight = target.getWeight();
			const pokemonWeight = pokemon.getWeight();
			let bp;
			if (pokemonWeight >= targetWeight * 5) {
				bp = 120;
			} else if (pokemonWeight >= targetWeight * 4) {
				bp = 100;
			} else if (pokemonWeight >= targetWeight * 3) {
				bp = 80;
			} else if (pokemonWeight >= targetWeight * 2) {
				bp = 60;
			} else {
				bp = 40;
			}
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "More power the heavier the user than the target.",
	},
	flatulence: {
		basePower: 50,
		accuracy: 90,
		category: "Physical",
		name: "Flatulence",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1 },
		basePowerCallback(pokemon, target, move) {
			if (pokemon.ateBerry) {
				this.debug('BP doubled from berry eaten');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Poison",
		contestType: "Tough",
		shortDesc: "Power doubles if the user ate a berry.",
	},
	darkomen: {
		num: 0,
		basePower: 120,
		accuracy: 90,
		category: "Special",
		name: "Dark Omen",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		ignoreImmunity: true,
		onTry(source, target) {
			if (!target.side.addSlotCondition(target, 'futuremove')) return false;
			Object.assign(target.side.slotConditions[target.position]['futuremove'], {
				move: 'darkomen',
				source,
				moveData: {
					id: 'darkomen',
					name: "Dark Omen",
					accuracy: 90,
					basePower: 120,
					category: "Special",
					priority: 0,
					flags: { allyanim: 1, metronome: 1, futuremove: 1 },
					ignoreImmunity: false,
					effectType: 'Move',
					type: 'Dark',
				},
			});
			this.add('-start', source, 'move: Dark Omen');
			return this.NOT_FAIL;
		},
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "Hits two turns after being used.",
	},
	duneblast: {
		basePower: 50,
		accuracy: 100,
		category: "Special",
		name: "Dune Blast",
		pp: 25,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) this.boost({ spa: 2 }, pokemon, pokemon, move);
		},
		target: "normal",
		type: "Ground",
		contestType: "Tough",
		shortDesc: "Raises user's Sp. Atk by 2 if this KOes the target.",
	},
	stonegaze: {
		basePower: 40,
		accuracy: 100,
		category: "Special",
		name: "Stone Gaze",
		pp: 10,
		priority: 3,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Stone Gaze only works on your first turn out.");
				return false;
			}
		},
		secondary: {
			chance: 100,
			volatileStatus: 'flinch',
		},
		target: "normal",
		type: "Rock",
		contestType: "Tough",
		shortDesc: "Hits first. First turn out only. 100% flinch chance.",
	},
	boil: {
		num: 0,
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Boil",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Water') return 1;
		},
		target: "normal",
		type: "Fire",
		contestType: "Tough",
		shortDesc: "Super effective on Water.",
	},
	meltaway: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Melt Away",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		onTryHit(pokemon) {
			const hasContrary = pokemon.hasAbility('contrary');
			if ((!hasContrary && pokemon.boosts.spe === 6) || (hasContrary && pokemon.boosts.spe === -6)) {
				return false;
			}
		},
		boosts: {
			spe: 2,
		},
		onHit(pokemon) {
			if (pokemon.weighthg > 1) {
				pokemon.weighthg = Math.max(1, pokemon.weighthg - 1000);
				this.add('-start', pokemon, 'Autotomize');
			}
		},
		target: "self",
		type: "Fire",
		contestType: "Tough",
		shortDesc: "Raises the user's Speed by 2; user loses 100 kg.",
	},
	hotsprings: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Hot Springs",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, reflectable: 1, mirror: 1, heal: 1 },
		onHit(target, source) {
			if (!target.cureStatus()) {
				this.add('-fail', source);
				this.attrLastMove('[still]');
				return this.NOT_FAIL;
			}
			this.heal(Math.ceil(source.maxhp * 0.5), source);
		},
		target: "normal",
		type: "Fire",
		contestType: "Tough",
		shortDesc: "Cures target's status; heals user 1/2 max HP if so.",
	},
	phobia: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Special",
		name: "Phobia",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.status || target.hasAbility('comatose')) {
				this.debug('BP doubled from status condition');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "Power doubles if the target has a status ailment.",
	},
	judoflip: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Judo Flip",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, reflectable: 1, mirror: 1 },
		onHit(target) {
			let success = false;
			let i: BoostID;
			for (i in target.boosts) {
				if (target.boosts[i] === 0) continue;
				target.boosts[i] = -target.boosts[i];
				success = true;
			}
			if (!success) return false;
			this.add('-invertboost', target, '[from] move: Judo Flip');
		},
		target: "normal",
		type: "Fighting",
		contestType: "Tough",
		shortDesc: "Inverts the target's stat stages.",
	},
	boomingbeats: {
		num: 0,
		basePower: 20,
		accuracy: 100,
		category: "Special",
		name: "Booming Beats",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, sound: 1 },
		basePowerCallback(pokemon, target, move) {
			const bp = move.basePower + 20 * pokemon.positiveBoosts();
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: " + 20 power for each of the user's stat boosts.",
	},
	zephyrpurge: {
		basePower: 140,
		accuracy: 100,
		category: "Special",
		name: "Zephyr Purge",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onTry(source, target, move) {
			if (source.moveSlots.length < 2) return false;
			let hasZephyrSurge = false;
			for (const moveSlot of source.moveSlots) {
				if (moveSlot.id === move.id) {
					hasZephyrSurge = true;
					continue;
				}
				if (!moveSlot.used) return false;
			}
			return hasZephyrSurge;
		},
		target: "normal",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "Fails unless each known move has been used.",
	},
	glitch: {
		basePower: 95,
		accuracy: 100,
		category: "Special",
		name: "Glitch",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			return -1 * typeMod;
		},
		target: "normal",
		type: "Bug",
		contestType: "Tough",
		shortDesc: "Inverts type chart for damage calculation.",
	},
	cobaltray: {
		num: 0,
		basePower: 80,
		accuracy: 100,
		category: "Special",
		name: "Cobalt Ray",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	grabandgo: {
		num: 0,
		basePower: 55,
		accuracy: 100,
		category: "Physical",
		name: "Grab and Go!",
		pp: 15,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, bypasssub: 1 },
		onTry(source) {
			return !!this.canSwitch(source.side);
		},
		self: {
			onHit(source) {
				source.skipPursuit = true;
			},
		},
		selfSwitch: 'copyvolatile',
		stealsBoosts: true,
		target: "normal",
		type: "Dark",
		contestType: "Tough",
		shortDesc: "Steals foe's stat stage changes before hitting. Passes the boosts to an ally.",
	},
	powerwash: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Power Wash",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			const item = target.takeItem();
			if (item) {
				this.add('-enditem', target, item.name, '[from] move: Power Wash', `[of] ${source}`);
			}
		},
		target: "normal",
		type: "Water",
		contestType: "Tough",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
	},
	piddle: {
		basePower: 0,
		accuracy: 100,
		category: "Status",
		name: "Piddle",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, reflectable: 1, mirror: 1 },
		onHit(target, source, move) {
			const success = this.boost({ def: -1, spd: -1 }, target, source);
			if (!success && !target.hasAbility('mirrorarmor')) {
				delete move.selfSwitch;
			}
		},
		selfSwitch: true,
		target: "normal",
		type: "Poison",
		contestType: "Tough",
		shortDesc: "Lowers target's Def, Sp. Def by 1. User switches.",
	},
	overflow: {
		num: 0,
		basePower: 50,
		accuracy: 100,
		category: "Physical",
		name: "Overflow",
		pp: 40,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onAfterHit(target, pokemon, move) {
			if (!move.hasSheerForce) {
				if (pokemon.removeVolatile('leechseed')) {
					this.add('-end', pokemon, 'Leech Seed', '[from] move: Overflow', `[of] ${pokemon}`);
				}
				const sideConditions = ['spikes', 'toxicspikes', 'stealthrock', 'stickyweb', 'gmaxsteelsurge'];
				for (const condition of sideConditions) {
					if (pokemon.side.removeSideCondition(condition)) {
						this.add('-sideend', pokemon.side, this.dex.conditions.get(condition).name, '[from] move: Overflow', `[of] ${pokemon}`);
					}
				}
				if (pokemon.volatiles['partiallytrapped']) {
					pokemon.removeVolatile('partiallytrapped');
				}
			}
		},
		onAfterSubDamage(damage, target, pokemon, move) {
			if (!move.hasSheerForce) {
				if (pokemon.hp && pokemon.removeVolatile('leechseed')) {
					this.add('-end', pokemon, 'Leech Seed', '[from] move: Overflow', `[of] ${pokemon}`);
				}
				const sideConditions = ['spikes', 'toxicspikes', 'stealthrock', 'stickyweb', 'gmaxsteelsurge'];
				for (const condition of sideConditions) {
					if (pokemon.hp && pokemon.side.removeSideCondition(condition)) {
						this.add('-sideend', pokemon.side, this.dex.conditions.get(condition).name, '[from] move: Overflow', `[of] ${pokemon}`);
					}
				}
				if (pokemon.hp && pokemon.volatiles['partiallytrapped']) {
					pokemon.removeVolatile('partiallytrapped');
				}
			}
		},
		secondary: {
			chance: 100,
			self: {
				boosts: {
					spe: 1,
				},
			},
		},
		target: "normal",
		type: "Water",
		contestType: "Tough",
		shortDesc: "Free user from hazards/bind/Leech Seed; +1 Spe.",
	},
	quakeslam: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Quake Slam",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			const item = target.takeItem();
			if (item) {
				this.add('-enditem', target, item.name, '[from] move: Quake Slam', `[of] ${source}`);
			}
		},
		target: "normal",
		type: "Ground",
		contestType: "Tough",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
	},
	wraithpulse: {
		basePower: 70,
		accuracy: 100,
		category: "Special",
		name: "Wraith Pulse",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, pulse: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.newlySwitched || this.queue.willMove(target)) {
				this.debug('damage boost');
				return move.basePower * 1.5;
			}
			this.debug('NOT boosted');
			return move.basePower;
		},
		target: "normal",
		type: "Ghost",
		contestType: "Tough",
		shortDesc: "1.5x power if user moves before the target.",
	},
	radiantlance: {
		num: 0,
		basePower: 100,
		accuracy: 95,
		category: "Physical",
		name: "Radiant Lance",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, gravity: 1 },
		hasCrashDamage: true,
		onMoveFail(target, source, move) {
			this.damage(source.baseMaxhp / 2, source, source, this.dex.conditions.get('Radiant Lance'));
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "User is hurt by 50% of its max HP if it misses.",
	},
	dracotempest: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Special",
		name: "Draco Tempest",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, wind: 1 },
		onBasePower(basePower, pokemon, target) {
			if (target.hp * 2 <= target.maxhp) {
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Dragon",
		contestType: "Tough",
		shortDesc: "Power doubles if the target's HP is 50% or less.",
	},
	wyrmsrage: {
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Wyrm's Rage",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (pokemon.moveLastTurnResult === false) {
				this.debug('doubling BP due to previous move failure');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Dragon",
		contestType: "Tough",
		shortDesc: "Power doubles if the user's last move failed.",
	},
	dragonsoul: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Dragon Soul",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		onHit(pokemon) {
			if (['', 'slp', 'frz'].includes(pokemon.status)) return false;
			pokemon.cureStatus();
		},
		target: "self",
		type: "Dragon",
		contestType: "Tough",
		shortDesc: "User cures its burn, poison, or paralysis.",
	},
	unlockchi: {
		num: 0,
		basePower: 20,
		accuracy: 100,
		category: "Special",
		name: "Unlock Chi",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			const bp = move.basePower + 20 * pokemon.positiveBoosts();
			this.debug(`BP: ${bp}`);
			return bp;
		},
		target: "normal",
		type: "Fighting",
		contestType: "Tough",
		shortDesc: " + 20 power for each of the user's stat boosts.",
	},
	firewall: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Fire Wall",
		pp: 10,
		priority: 3,
		flags: { snatch: 1 },
		sideCondition: 'firewall',
		onTry() {
			return !!this.queue.willAct();
		},
		onHitSide(side, source) {
			source.addVolatile('stall');
		},
		condition: {
			duration: 1,
			onSideStart(target, source) {
				this.add('-singleturn', source, 'Fire Wall');
			},
			onTryHitPriority: 4,
			onTryHit(target, source, move) {

				if (move?.target !== 'allAdjacent' && move.target !== 'allAdjacentFoes') {
					return;
				}
				if (this.checkMoveBypassesProtect(move, source, target)) return;
				this.add('-activate', target, 'move: Fire Wall');
				const lockedmove = source.getVolatile('lockedmove');
				if (lockedmove) {

					if (source.volatiles['lockedmove'].duration === 2) {
						delete source.volatiles['lockedmove'];
					}
				}
				return this.NOT_FAIL;
			},
		},
		target: "allySide",
		type: "Fire",
		contestType: "Tough",
		shortDesc: "Protects allies from multi-target moves this turn.",
	},
	huntdown: {
		basePower: 40,
		accuracy: 100,
		category: "Physical",
		name: "Hunt Down",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.beingCalledBack || target.switchFlag) {
				this.debug('Hunt Down damage boost');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		beforeTurnCallback(pokemon) {
			for (const target of pokemon.foes()) {
				target.addVolatile('huntdown');
				const data = target.volatiles['huntdown'];
				if (!data.sources) {
					data.sources = [];
				}
				data.sources.push(pokemon);
			}
		},
		onModifyMove(move, source, target) {
			if (target?.beingCalledBack || target?.switchFlag) move.accuracy = true;
		},
		condition: {
			duration: 1,
			onBeforeSwitchOut(pokemon) {
				this.debug('Hunt Down start');
				let alreadyAdded = false;
				pokemon.removeVolatile('destinybond');
				for (const source of this.effectState.sources) {
					if (!source.isAdjacent(pokemon) || !this.queue.cancelMove(source) || !source.hp) continue;
					if (!alreadyAdded) {
						this.add('-activate', pokemon, 'move: Hunt Down');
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
					this.actions.runMove('huntdown', source, source.getLocOf(pokemon));
				}
			},
		},
		target: "normal",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "If a foe is switching out, hits it at 2x power.",
	},
	quillvolley: {
		num: 0,
		basePower: 20,
		accuracy: 90,
		category: "Physical",
		name: "Quill Volley",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			return 20 * move.hit;
		},
		multihit: 3,
		multiaccuracy: true,
		target: "normal",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "Hits 3 times. Each hit can miss, but power rises.",
	},
	encircle: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Encircle",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, reflectable: 1, mirror: 1 },
		onHit(target, source, move) {
			return target.addVolatile('trapped', source, move, 'trapper');
		},
		target: "allAdjacentFoes",
		type: "Flying",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	disturb: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Disturb",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			const item = target.takeItem();
			if (item) {
				this.add('-enditem', target, item.name, '[from] move: Disturb', `[of] ${source}`);
			}
		},
		target: "normal",
		type: "Ghost",
		contestType: "Tough",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
	},
	spectrallash: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Spectral Lash",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, pokemon, target) {
			if (target.hp * 2 <= target.maxhp) {
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Ghost",
		contestType: "Tough",
		shortDesc: "Power doubles if the target's HP is 50% or less.",
	},
	autumnblast: {
		num: 0,
		basePower: 85,
		accuracy: 100,
		category: "Special",
		name: "Autumn Blast",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onTryHit(pokemon) {

			pokemon.side.removeSideCondition('reflect');
			pokemon.side.removeSideCondition('lightscreen');
			pokemon.side.removeSideCondition('auroraveil');
		},
		target: "normal",
		type: "Grass",
		contestType: "Tough",
		shortDesc: "Destroys screens, unless the target is immune.",
	},
	icydeluge: {
		basePower: 70,
		accuracy: 100,
		category: "Physical",
		name: "Icy Deluge",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (target.newlySwitched || this.queue.willMove(target)) {
				this.debug('Icy Deluge damage boost');
				return move.basePower * 1.5;
			}
			this.debug('Icy Deluge NOT boosted');
			return move.basePower;
		},
		target: "normal",
		type: "Ice",
		contestType: "Tough",
		shortDesc: "1.5x if user moves before the target.",
	},
	chillingblast: {
		basePower: 50,
		accuracy: 100,
		category: "Special",
		name: "Chilling Blast",
		pp: 25,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) this.boost({ spa: 2 }, pokemon, pokemon, move);
		},
		target: "normal",
		type: "Ice",
		contestType: "Tough",
		shortDesc: "Raises user's Sp. Atk by 2 if this KOes the target.",
	},
	numbingwind: {
		num: 0,
		basePower: 75,
		accuracy: 100,
		category: "Special",
		name: "Numbing Wind",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, wind: 1 },
		secondary: {
			chance: 100,
			onHit(target, source, move) {
				if (source.isActive) target.addVolatile('trapped', source, move, 'trapper');
			},
		},
		target: "normal",
		type: "Ice",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	winterwarning: {
		num: 0,
		basePower: 120,
		accuracy: 100,
		category: "Special",
		name: "Winter Warning",
		pp: 10,
		priority: 0,
		flags: { allyanim: 1, metronome: 1, futuremove: 1 },
		ignoreImmunity: true,
		onTry(source, target) {
			if (!target.side.addSlotCondition(target, 'futuremove')) return false;
			Object.assign(target.side.slotConditions[target.position]['futuremove'], {
				move: 'winterwarning',
				source,
				moveData: {
					id: 'winterwarning',
					name: "Winter Warning",
					accuracy: 100,
					basePower: 120,
					category: "Special",
					priority: 0,
					flags: { allyanim: 1, metronome: 1, futuremove: 1 },
					ignoreImmunity: false,
					effectType: 'Move',
					type: 'Ice',
				},
			});
			this.add('-start', source, 'move: Winter Warning');
			return this.NOT_FAIL;
		},
		target: "normal",
		type: "Ice",
		contestType: "Tough",
		shortDesc: "Hits two turns after being used.",
	},
	fanaticism: {
		basePower: 75,
		accuracy: 100,
		category: "Physical",
		name: "Fanaticism",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (pokemon.moveLastTurnResult === false) {
				this.debug('doubling BP due to previous move failure');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Light",
		contestType: "Tough",
		shortDesc: "Power doubles if the user's last move failed.",
	},
	blight: {
		num: 0,
		basePower: 85,
		accuracy: 100,
		category: "Special",
		name: "Blight",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onTryHit(pokemon) {

			pokemon.side.removeSideCondition('reflect');
			pokemon.side.removeSideCondition('lightscreen');
			pokemon.side.removeSideCondition('auroraveil');
		},
		target: "normal",
		type: "Poison",
		contestType: "Tough",
		shortDesc: "Destroys screens, unless the target is immune.",
	},
	mindcrush: {
		num: 0,
		basePower: 60,
		accuracy: 100,
		category: "Physical",
		name: "Mind Crush",
		pp: 5,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target) {
			let power = 60 + 20 * target.positiveBoosts();
			if (power > 200) power = 200;
			this.debug(`BP: ${power}`);
			return power;
		},
		target: "normal",
		type: "Psychic",
		contestType: "Tough",
		shortDesc: "60 power +20 for each of the target's stat boosts.",
	},
	mindmeld: {
		num: 0,
		basePower: 65,
		accuracy: 100,
		category: "Physical",
		name: "Mind Meld",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			const item = target.takeItem();
			if (item) {
				this.add('-enditem', target, item.name, '[from] move: Mind Meld', `[of] ${source}`);
			}
		},
		target: "normal",
		type: "Psychic",
		contestType: "Tough",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
	},
	weardown: {
		num: 0,
		basePower: 0,
		accuracy: 100,
		category: "Status",
		name: "Wear Down",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onTryImmunity(target) {
			return this.dex.getImmunity('trapped', target);
		},
		volatileStatus: 'weardown',
		condition: {
			onStart(pokemon, source) {
				this.add('-start', pokemon, 'move: Wear Down', `[of] ${source}`);
			},
			onResidualOrder: 14,
			onResidual(pokemon) {
				const source = this.effectState.source;
				if (source && (!source.isActive || source.hp <= 0 || !source.activeTurns)) {
					delete pokemon.volatiles['weardown'];
					this.add('-end', pokemon, 'Wear Down', '[partiallytrapped]', '[silent]');
					return;
				}
				this.boost({ def: -1, spd: -1 }, pokemon, source, this.dex.getActiveMove('octolock'));
			},
			onTrapPokemon(pokemon) {
				if (this.effectState.source?.isActive) pokemon.tryTrap();
			},
		},
		target: "normal",
		type: "Rock",
		contestType: "Tough",
		shortDesc: "Traps target, lowers Def and SpD by 1 each turn.",
	},
	vanguard: {
		num: 0,
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Vanguard",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, snatch: 1 },
		volatileStatus: 'vanguard',
		onTry(source) {
			return !source.volatiles['ingrain'] && !source.volatiles['vanguard'];
		},
		condition: {
			onStart(pokemon) {
				this.add('-start', pokemon, 'move: Vanguard');
			},
			onGrounded() {
				return true;
			},
			onResidualOrder: 7,
			onResidual(pokemon) {
				this.heal(pokemon.baseMaxhp / 16);
			},
			onTrapPokemon(pokemon) {
				pokemon.tryTrap();
			},

			onDragOut(pokemon) {
				this.add('-activate', pokemon, 'move: Vanguard');
				return null;
			},
		},
		boosts: {
			def: 1,
		},
		target: "self",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Raises Def by 1. Traps/grounds user; heals 1/16 max HP per turn.",
	},
	refurbish: {
		basePower: 0,
		accuracy: true,
		category: "Status",
		name: "Refurbish",
		pp: 30,
		priority: 0,
		flags: { metronome: 1 },
		onHit(target) {
			const order: StatIDExceptHP[] = ['spe', 'atk', 'spa', 'def', 'spd'];
			const vals = order.map(stat => target.getStat(stat, true, true));
			const max = Math.max(...vals);
			const min = Math.min(...vals);
			const boost: SparseBoostsTable = {};
			if (max === min) {
				for (const stat of order) {
					if (target.boosts[stat] < 6) boost[stat] = 1;
				}
			} else {
				const hi = order.find((stat, i) => vals[i] === max && target.boosts[stat] < 6);
				const lo = order.find((stat, i) => vals[i] === min && target.boosts[stat] < 6);
				if (hi) boost[hi] = 1;
				if (lo) boost[lo] = 1;
			}
			if (!Object.keys(boost).length) return false;
			this.boost(boost);
		},
		target: "adjacentAllyOrSelf",
		type: "Steel",
		contestType: "Tough",
		shortDesc: "Raises user's lowest and highest stats by 1 stage.",
	},
	swarmattack: {
		num: 0,
		basePower: 90,
		accuracy: 100,
		category: "Physical",
		name: "Swarm Attack",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		secondary: {
			chance: 100,
			onHit(target, source, move) {
				if (source.isActive) target.addVolatile('trapped', source, move, 'trapper');
			},
		},
		target: "allAdjacentFoes",
		type: "Bug",
		contestType: "Tough",
		shortDesc: "Prevents the target from switching out.",
	},
	heavensknuckle: {
		num: 0,
		accuracy: 100,
		basePower: 50,
		category: "Physical",
		name: "Heaven's Knuckle",
		pp: 25,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, punch: 1, metronome: 1 },
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) this.boost({ atk: 2 }, pokemon, pokemon, move);
		},
		target: "normal",
		type: "Light",
		contestType: "Cool",
		shortDesc: "Raises user's Attack by 2 if this KOes the target.",
	},
	deadsilence: {
		num: 0,
		accuracy: 100,
		basePower: 80,
		category: "Physical",
		name: "Dead Silence",
		pp: 15,
		priority: 0,
		flags: {
			protect: 1, mirror: 1, contact: 1,
		},
		condition: {
			duration: 2,
			onStart(target) {
				this.add('-start', target, 'Dead Silence', '[silent]');
			},
			onDisableMove(pokemon) {
				for (const moveSlot of pokemon.moveSlots) {
					if (this.dex.moves.get(moveSlot.id).flags['sound']) {
						pokemon.disableMove(moveSlot.id);
					}
				}
			},
			onBeforeMovePriority: 6,
			onBeforeMove(pokemon, target, move) {
				if (!move.isZOrMaxPowered && move.flags['sound']) {
					this.add('cant', pokemon, 'move: Dead Silence');
					return false;
				}
			},
			onModifyMove(move, pokemon, target) {
				if (!move.isZOrMaxPowered && move.flags['sound']) {
					this.add('cant', pokemon, 'move: Dead Silence');
					return false;
				}
			},
			onResidualOrder: 22,
			onEnd(target) {
				this.add('-end', target, 'Dead Silence', '[silent]');
			},
		},
		secondary: {
			chance: 100,
			onHit(target) {
				target.addVolatile('deadsilence');
			},
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		desc: "For 2 turns, the target cannot use sound-based moves.",
		shortDesc: "For 2 turns, the target cannot use sound moves.",
	},
	hellbrand: {
		num: 0,
		basePower: 85,
		accuracy: 100,
		category: "Physical",
		name: "Hellbrand",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onTryHit(pokemon) {

			pokemon.side.removeSideCondition('reflect');
			pokemon.side.removeSideCondition('lightscreen');
			pokemon.side.removeSideCondition('auroraveil');
		},
		target: "normal",
		type: "Fire",
		contestType: "Tough",
		shortDesc: "Destroys screens, unless the target is immune.",
	},
	nebulastrike: {
		basePower: 75,
		accuracy: 100,
		category: "Physical",
		name: "Nebula Strike",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		basePowerCallback(pokemon, target, move) {
			if (pokemon.moveLastTurnResult === false) {
				this.debug('doubling BP due to previous move failure');
				return move.basePower * 2;
			}
			return move.basePower;
		},
		target: "normal",
		type: "Cosmic",
		contestType: "Tough",
		shortDesc: "Power doubles if the user's last move failed.",
	},
	neutralize: {
		num: 0,
		basePower: 40,
		accuracy: true,
		category: "Special",
		name: "Neutralize",
		pp: 15,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Normal",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	wyrmbeam: {
		num: 0,
		basePower: 80,
		accuracy: 100,
		category: "Special",
		name: "Wyrm Beam",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onHit(target) {
			target.clearBoosts();
			this.add('-clearboost', target);
		},
		target: "normal",
		type: "Dragon",
		contestType: "Tough",
		shortDesc: "Resets all of the target's stat stages to 0.",
	},
	beatdrop: {
		num: 0,
		basePower: 110,
		accuracy: 90,
		category: "Physical",
		name: "Beat Drop",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1, gravity: 1 },
		hasCrashDamage: true,
		onMoveFail(target, source, move) {
			this.damage(source.baseMaxhp / 2, source, source, this.dex.conditions.get('Beat Drop'));
		},
		target: "normal",
		type: "Sound",
		contestType: "Tough",
		shortDesc: "User is hurt by 50% of its max HP if it misses.",
	},
	bitterbastion: {
		num: 908,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Bitter Bastion",
		pp: 5,
		priority: 4,
		flags: { metronome: 1, noassist: 1, failcopycat: 1 },
		stallingMove: true,
		volatileStatus: 'bitterbastion',
		onPrepareHit(pokemon) {
			return !!this.queue.willAct() && this.runEvent('StallMove', pokemon);
		},
		onHit(pokemon) {
			pokemon.addVolatile('stall');
		},
		condition: {
			duration: 1,
			onStart(target) {
				this.add('-singleturn', target, 'move: Protect');
			},
			onTryHitPriority: 3,
			onTryHit(target, source, move) {
				if (this.checkMoveBypassesProtect(move, source, target)) return;
				if (move.smartTarget) {
					move.smartTarget = false;
				} else {
					this.add('-activate', target, 'move: Protect');
				}
				const lockedmove = source.getVolatile('lockedmove');
				if (lockedmove) {
					if (source.volatiles['lockedmove'].duration === 2) {
						delete source.volatiles['lockedmove'];
					}
				}
				if (move.category === 'Special' && !source.hasItem('protectivepads') &&
					!source.hasAbility('longreach')) {
					source.trySetStatus('frz', target);
				}
				return this.NOT_FAIL;
			},
			onHit(target, source, move) {
				if (move.isZOrMaxPowered && move.category === 'Special' && !source.hasItem('protectivepads') &&
					!source.hasAbility('longreach')) {
					source.trySetStatus('frz', target);
				}
			},
		},
		target: "self",
		type: "Ice",
		shortDesc: "Protects from moves. Special move: frostbite.",
	},
	powercycle: {
		basePower: 90,
		accuracy: 100,
		category: "Special",
		name: "Power Cycle",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		secondary: {
			chance: 100,
			self: {
				boosts: {
					spe: 1,
				},
			},
		},
		onTry(source) {
			if (source.species.baseSpecies === 'Morpeko-Orion') {
				return;
			}
			this.attrLastMove('[still]');
			this.add('-fail', source, 'move: Power Cycle');
			this.hint("Only a Pokemon whose form is Morpeko-Orion or Morpeko-Orion-Unpowered can use this move.");
			return null;
		},
		onModifyType(move, pokemon) {
			if (pokemon.species.name === 'Morpeko-Orion-Unpowered') {
				move.type = 'Dark';
			} else {
				move.type = 'Light';
			}
		},
		target: "normal",
		type: "Light",
		desc: "Has a 100% chance to raise the user's Speed by 1 stage. If the user is a Morpeko-Orion in Powered Mode, this move is Light type. If the user is a Morpeko-Orion in Unpowered Mode, this move is Dark type. This move cannot be used successfully unless the user's current form, while considering Transform, is Powered or Unpowered Mode Morpeko-Orion.",
		shortDesc: "Morpeko-Orion: Light; Unpowered: Dark; 100% +1 Spe.",
	},
	infernalblade: {
		accuracy: 100,
		basePower: 120,
		category: "Physical",
		name: "Infernal Blade",
		pp: 10,
		priority: 0,
		flags: { contact: 1, charge: 1, protect: 1, mirror: 1, metronome: 1, nosleeptalk: 1, failinstruct: 1, slicing: 1 },
		onTryMove(attacker, defender, move) {
			if (attacker.removeVolatile(move.id)) {
				return;
			}
			this.add('-prepare', attacker, move.name);
			if (['sunnyday', 'desolateland'].includes(attacker.effectiveWeather(undefined, true))) {
				this.attrLastMove('[still]');
				this.addMove('-anim', attacker, move.name, defender);
				return;
			}
			if (!this.runEvent('ChargeMove', attacker, defender, move)) {
				return;
			}
			attacker.addVolatile('twoturnmove', defender);
			return null;
		},
		onBasePower(basePower, pokemon, target) {
			const weakWeathers = ['raindance', 'primordialsea', 'sandstorm', 'hail', 'snowscape'];
			if (weakWeathers.includes(pokemon.effectiveWeather())) {
				this.debug('weakened by weather');
				return this.chainModify(0.5);
			}
		},
		target: "normal",
		type: "Fire",
		contestType: "Cool",
		shortDesc: "Charges turn 1. Hits turn 2. No charge in sunlight. Halved in other weather.",
	},
	moonstoneray: {
		basePower: 120,
		accuracy: 90,
		category: "Special",
		name: "Moonstone Ray",
		pp: 10,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1, charge: 1 },
		onTryMove(attacker, defender, move) {
			if (attacker.removeVolatile(move.id)) {
				return;
			}
			this.add('-prepare', attacker, move.name);
			this.boost({ spa: 1 }, attacker, attacker, move);
			if (!this.runEvent('ChargeMove', attacker, defender, move)) {
				return;
			}
			attacker.addVolatile('twoturnmove', defender);
			return null;
		},
		target: "normal",
		type: "Rock",
		contestType: "Tough",
		shortDesc: "Raises user's Sp. Atk by 1 on turn 1. Hits turn 2.",
	},
	corrode: {
		num: 0,
		accuracy: 100,
		basePower: 70,
		category: "Special",
		name: "Corrode",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		ignoreImmunity: { 'Poison': true },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Steel') return 1;
		},
		target: "normal",
		type: "Poison",
		contestType: "Beautiful",
		desc: "This move's type effectiveness against Steel is changed to be super effective no matter what this move's type is.",
		shortDesc: "Super effective on Steel.",
	},
	magicpalm: {
		num: 0,
		basePower: 70,
		accuracy: true,
		category: "Special",
		name: "Magic Palm",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target) {
			if (target.boosts.evasion > 0) return this.chainModify(1.5);
		},
		target: "normal",
		type: "Fighting",
		contestType: "Tough",
		shortDesc: "Never misses. 1.5x power if the target's evasiveness is raised.",
	},
	fleetingblow: {
		num: 0,
		basePower: 60,
		accuracy: true,
		category: "Physical",
		name: "Fleeting Blow",
		pp: 20,
		priority: 0,
		flags: { metronome: 1, contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target) {
			if (target.boosts.evasion > 0) return this.chainModify(1.5);
		},
		target: "normal",
		type: "Fairy",
		contestType: "Tough",
		shortDesc: "Never misses. 1.5x power if the target's evasiveness is raised.",
	},
};
