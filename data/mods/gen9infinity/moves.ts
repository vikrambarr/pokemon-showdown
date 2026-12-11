export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	dig: {
		inherit: true,
		condition: {
			inherit: true,
			onInvulnerability(target, source, move) {
				if (['earthquake', 'magnitude', 'terraforce', 'anvilsmash', 'webwrecker'].includes(move.id)) {
					return;
				}
				return false;
			},
			onSourceModifyDamage(damage, source, target, move) {
				if (['earthquake', 'magnitude', 'terraforce', 'anvilsmash', 'webwrecker'].includes(move.id)) {
					return this.chainModify(2);
				}
			},
		},
	},
	grassyterrain: {
		inherit: true,
		condition: {
			inherit: true,
			onBasePower(basePower, attacker, defender, move) {
				const weakenedMoves = ['earthquake', 'bulldoze', 'magnitude', 'terraforce', 'anvilsmash', 'webwrecker'];
				if (weakenedMoves.includes(move.id) && defender.isGrounded() && !defender.isSemiInvulnerable()) {
					this.debug('move weakened by grassy terrain');
					return this.chainModify(0.5);
				}
				if (move.type === 'Grass' && attacker.isGrounded()) {
					this.debug('grassy terrain boost');
					return this.chainModify([5325, 4096]);
				}
			},
		},
	},
	quash: {
		inherit: true,
		onHit(target) {
			if (this.gen < 9) {
				if (this.activePerHalf === 1) return false;
				const action = this.queue.willMove(target);
				if (!action) return false;

				action.priority = -7.1;
				this.queue.cancelMove(target);
				for (let i = this.queue.list.length - 1; i >= 0; i--) {
					if (this.queue.list[i].choice === 'residual') {
						this.queue.list.splice(i, 0, action);
						break;
					}
				}
				this.add('-activate', target, 'move: Quash');
			} else {
				if (this.activePerHalf === 1) return false;
				const action = this.queue.willMove(target);
				if (!action) return false;

				action.order = 201;
				this.add('-activate', target, 'move: Quash');
			}
		},
	},
	ambush: {
		accuracy: 100,
		basePower: 40,
		category: "Physical",
		name: "Ambush",
		desc: "An attack that hits first and makes the target flinch. It only works the first turn the user is in battle.",
		shortDesc: "Hits first. First turn out only. 100% flinch chance.",
		pp: 10,
		priority: 3,
		flags: { contact: 1, protect: 1, mirror: 1 },
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Ambush only works on your first turn out.");
				return false;
			}
		},
		secondary: {
			chance: 100,
			volatileStatus: 'flinch',
		},
		target: "normal",
		type: "Dark",
	},
	bigbang: {
		accuracy: 100,
		basePower: 105,
		category: "Physical",
		name: "Big Bang",
		desc: "The Pokémon unleashes a burst of cosmic energy that hits all in battle, and may leave a status condition.",
		shortDesc: "50% chance to burn, freeze, or paralyze target.",
		pp: 5,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		secondary: {
			chance: 50,
			onHit(target, source) {
				const result = this.random(3);
				if (result === 0) {
					target.trySetStatus('brn', source);
				} else if (result === 1) {
					target.trySetStatus('frz', source);
				} else {
					target.trySetStatus('par', source);
				}
			},
		},
		target: "allAdjacent",
		type: "Cosmic",
	},
	dinokick: {
		accuracy: 100,
		basePower: 70,
		category: "Physical",
		name: "Dino Kick",
		desc: "The user kicks the opponent, destroying their item. Does less damage if opponent has no item.",
		shortDesc: "1.5x damage if foe holds an item. Removes item.",
		pp: 20,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1 },
		onBasePower(basePower, source, target, move) {
			const item = target.getItem();
			if (!this.singleEvent('TakeItem', item, target.itemState, target, target, move, item)) return;
			if (item.id) {
				return this.chainModify(1.5);
			}
		},
		onAfterHit(target, source) {
			if (source.hp) {
				const item = target.takeItem();
				if (item) {
					this.add('-enditem', target, item.name, '[from] move: Dino Kick', `[of] ${source}`);
				}
			}
		},
		secondary: undefined,
		target: "normal",
		type: "Fighting",
	},
	deathnail: {
		num: 0,
		accuracy: 95,
		basePower: 85,
		category: "Physical",
		name: "Death Nail",
		desc: "The user slashes at its foe with dark matter. This move obliterates any barrier such as Light Screen and Reflect.",
		shortDesc: "Destroys screens, unless the target is immune.",
		pp: 10,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1 },
		onTryHit(pokemon) {

			pokemon.side.removeSideCondition('reflect');
			pokemon.side.removeSideCondition('lightscreen');
			pokemon.side.removeSideCondition('auroraveil');
		},
		secondary: undefined,
		target: "normal",
		type: "Ghost",
	},
	iceblast: {
		num: 0,
		accuracy: 100,
		basePower: 70,
		category: "Special",
		name: "Ice Blast",
		desc: "The target is hit with a sudden blast of freezing energy. This move is strong against Water types.",
		shortDesc: "Super effective on Water.",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Water') return 1;
		},
		secondary: undefined,
		target: "normal",
		type: "Ice",
	},
	beamshield: {
		num: 0,
		accuracy: 0,
		basePower: 0,
		category: "Status",
		name: "Beam Shield",
		desc: "The user protects itself. This move also damages attackers who make direct contact.",
		shortDesc: "Protects from moves. Contact: loses 1/8 max HP.",
		pp: 10,
		priority: 4,
		flags: { snatch: 1, noassist: 1, failcopycat: 1 },
		stallingMove: true,
		volatileStatus: 'beamshield',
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
		secondary: undefined,
		target: "self",
		type: "Fairy",
		zMove: { boost: { def: 1 } },
	},
	omniblast: {
		accuracy: 100,
		basePower: 100,
		category: "Special",
		name: "Omni Blast",
		desc: "The user unleashes a bolt of digital energy. Struck foes may get paralyzed, burned, or frozen.",
		shortDesc: "50% chance to burn, freeze, or paralyze target.",
		pp: 5,
		priority: 0,
		flags: { protect: 1, mirror: 1, pulse: 1 },
		secondary: {
			chance: 20,
			onHit(target, source) {
				const result = this.random(3);
				if (result === 0) {
					target.trySetStatus('brn', source);
				} else if (result === 1) {
					target.trySetStatus('frz', source);
				} else {
					target.trySetStatus('par', source);
				}
			},
		},
		target: "normal",
		type: "Electric",
	},
	pagefault: {
		accuracy: 100,
		basePower: 120,
		category: "Physical",
		name: "Page Fault",
		desc: "The user somersaults, striking with its blades for several turns. The user ends up confused.",
		shortDesc: "Lasts 2-3 turns. Confuses the user afterwards.",
		pp: 10,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1, failinstruct: 1 },
		self: {
			volatileStatus: 'lockedmove',
		},
		onAfterMove(pokemon) {
			if (pokemon.volatiles['lockedmove']?.duration === 1) {
				pokemon.removeVolatile('lockedmove');
			}
		},
		target: "randomNormal",
		type: "Poison",
	},
	transcendentsword: {
		accuracy: 100,
		basePower: 240,
		category: "Physical",
		name: "Transcendent Sword",
		desc: "The user unleashes a mighty thrust with their legendary Transcendent Sword, clearing all hazards.",
		shortDesc: "-1 evasion; clears terrain and hazards on both sides.",
		pp: 1,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, slicing: 1 },
		onHit(target, source, move) {
			let success = false;
			if (!target.volatiles['substitute'] || move.infiltrates) success = !!this.boost({ evasion: -1 });
			const removeTarget = [
				'reflect', 'lightscreen', 'auroraveil', 'safeguard', 'mist', 'spikes', 'toxicspikes', 'stealthrock', 'hotcoals', 'stickyweb', 'permafrost', 'livewire', 'gmaxsteelsurge',
			];
			const removeAll = [
				'spikes', 'toxicspikes', 'stealthrock', 'hotcoals', 'stickyweb', 'permafrost', 'livewire', 'gmaxsteelsurge',
			];
			for (const targetCondition of removeTarget) {
				if (target.side.removeSideCondition(targetCondition)) {
					if (!removeAll.includes(targetCondition)) continue;
					this.add('-sideend', target.side, this.dex.conditions.get(targetCondition).name, '[from] move: Trancendent Sword', `[of] ${source}`);
					success = true;
				}
			}
			for (const sideCondition of removeAll) {
				if (source.side.removeSideCondition(sideCondition)) {
					this.add('-sideend', source.side, this.dex.conditions.get(sideCondition).name, '[from] move: Trancendent Sword', `[of] ${source}`);
					success = true;
				}
			}
			return success;
		},
		secondary: undefined,
		target: "normal",
		type: "Steel",
	},
	sizzleslam: {
		num: 0,
		accuracy: 100,
		basePower: 75,
		category: "Physical",
		name: "Sizzle Slam",
		desc: "The user headbutts the opponent with an open flame stove atop its head. Leaves the foe burning.",
		shortDesc: "100% chance to burn the target. Destroys foe's Berry/Gem.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onHit(pokemon, source) {
			const item = pokemon.getItem();
			if ((item.isBerry || item.isGem) && pokemon.takeItem(source)) {
				this.add('-enditem', pokemon, item.name, '[from] move: Incinerate');
			}
		},
		secondary: {
			chance: 100,
			status: 'brn',
		},
		target: "normal",
		type: "Fire",
	},
	trumpsword: {
		accuracy: 100,
		basePower: 25,
		category: "Physical",
		name: "Trump Sword",
		desc: "In a flash the user summons sharp swords at the target. It strikes one to four times in a row.",
		shortDesc: "Hits 1-4 times in one turn.",
		pp: 10,
		priority: 1,
		flags: { protect: 1, mirror: 1 },
		multihit: [1, 4],
		onModifyMove(move, pokemon) {
			move.multihit = pokemon.hasAbility('skilllink') || pokemon.hasItem('loadeddice') ? 4 : this.sample([1, 2, 2, 3, 3, 4, 4]);
		},
		secondary: undefined,
		target: "normal",
		type: "Steel",
	},
	kablow: {
		accuracy: 100,
		basePower: 170,
		category: "Physical",
		name: "Kablow!",
		desc: "The user detonates to inflict damage on those around it. Rusty shrapnel is launched at the opponent.",
		shortDesc: "The user faints. Sets Spikes and Toxic Spikes layer.",
		pp: 5,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, noparentalbond: 1 },
		onTryMove(source, target, move) {
			if (move.ignoreAbility) return;
			for (const pokemon of this.getAllActive()) {
				if (pokemon.hasAbility('damp')) {
					this.attrLastMove('[still]');
					this.add('cant', pokemon, 'ability: Damp', move, `[of] ${source}`);
					return false;
				}
			}
		},
		onHit(target, source, move) {
			const bounced = source.foes().some(foe => foe.hasAbility('magicbounce') || foe.volatiles['magiccoat']);
			for (const side of bounced ? [source.side] : source.side.foeSidesWithConditions()) {
				side.addSideCondition('spikes');
				side.addSideCondition('toxicspikes');
			}
		},
		selfdestruct: "always",
		secondary: undefined,
		target: "allAdjacent",
		type: "Steel",
	},
	granite: {
		accuracy: 0,
		basePower: 0,
		category: "Status",
		name: "Granite",
		desc: "The user sets up a protective reinforcement for their side of the field. Lasts for 3 turns.",
		shortDesc: "Sets Reflect and Light Screen on user's side for 3 turns.",
		pp: 5,
		priority: 0,
		flags: { snatch: 1 },
		onHit(source) {
			const duration = source.hasItem('lightclay') ? 6 : 4;
			if (source.side.addSideCondition('reflect')) source.side.sideConditions['reflect'].duration = duration;
			if (source.side.addSideCondition('lightscreen')) source.side.sideConditions['lightscreen'].duration = duration;
		},
		secondary: undefined,
		target: "self",
		type: "Rock",
	},
	tonic: {
		accuracy: 100,
		basePower: 0,
		damage: 'level',
		category: "Special",
		name: "Tonic",
		desc: "The user drains life-force and shares it among your active mons. The power scales with the user's level.",
		shortDesc: "Does damage equal to the user's level. User recovers 50% of the damage dealt, split among alies.",
		onDamage(damage, target, source, effect) {
			if (!damage) return;
			let amount = 3 * Math.round(Math.min(damage, target.hp) / 4);
			if (target.hasAbility('liquidooze')) {
				this.damage(amount, source, target, this.dex.abilities.get('liquidooze'));
				return;
			}
			if (source.hasItem('bigroot')) amount = Math.floor(amount * 1.3);
			const allies = source.alliesAndSelf();
			if (allies.length > 1) amount = Math.round(amount / 2);
			for (const pokemon of allies) {
				this.heal(amount, pokemon, source, "drain");
			}
		},
		pp: 10,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, heal: 1 },
		secondary: undefined,
		target: "normal",
		type: "Water",
	},
	gale: {
		accuracy: 100,
		basePower: 60,
		category: "Physical",
		name: "Gale",
		desc: "The user creates a shockwave eliminating traps and hazards. Raises the user's Speed stat.",
		shortDesc: "Free user from hazards/bind/Leech Seed; +1 Spe.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onAfterHit(target, pokemon, move) {
			if (!move.hasSheerForce) {
				for (const volatile of ['Leech Seed', 'Zealous Flock']) {
					if (pokemon.hp && pokemon.removeVolatile(this.dex.toID(volatile))) {
						this.add('-end', pokemon, volatile, '[from] move: Gale', `[of] ${pokemon}`);
					}
				}
				const sideConditions = [
					'spikes', 'toxicspikes', 'stealthrock', 'stickyweb', 'gmaxsteelsurge', 'hotcoals', 'permafrost', 'livewire',
				];
				for (const condition of sideConditions) {
					if (pokemon.hp && pokemon.side.removeSideCondition(condition)) {
						this.add('-sideend', pokemon.side, this.dex.conditions.get(condition).name, '[from] move: Gale', `[of] ${pokemon}`);
					}
				}
				if (pokemon.hp && pokemon.volatiles['partiallytrapped']) {
					pokemon.removeVolatile('partiallytrapped');
				}
			}
		},
		onAfterSubDamage(damage, target, pokemon, move) {
			if (!move.hasSheerForce) {
				for (const volatile of ['Leech Seed', 'Zealous Flock']) {
					if (pokemon.hp && pokemon.removeVolatile(this.dex.toID(volatile))) {
						this.add('-end', pokemon, volatile, '[from] move: Gale', `[of] ${pokemon}`);
					}
				}
				const sideConditions = [
					'spikes', 'toxicspikes', 'stealthrock', 'stickyweb', 'gmaxsteelsurge', 'hotcoals', 'permafrost', 'livewire',
				];
				for (const condition of sideConditions) {
					if (pokemon.hp && pokemon.side.removeSideCondition(condition)) {
						this.add('-sideend', pokemon.side, this.dex.conditions.get(condition).name, '[from] move: Gale', `[of] ${pokemon}`);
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
		type: "Flying",
	},
	skydrop: {
		inherit: true,
		basePower: 75,
		isNonstandard: undefined,
		flags: { contact: 1, protect: 1, mirror: 1, nonsky: 1, metronome: 1 },
		volatileStatus: 'smackdown',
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
				this.add('-start', pokemon, 'Smack Down');
			},
			onRestart(pokemon) {
				if (pokemon.removeVolatile('fly') || pokemon.removeVolatile('bounce')) {
					this.queue.cancelMove(pokemon);
					pokemon.removeVolatile('twoturnmove');
					this.add('-start', pokemon, 'Smack Down');
				}
			},
		},
		onModifyMove(move, source) {},
		onMoveFail(target, source) {},
		onTry(source, target) {},
		onTryHit(target, source, move) {},
		onHit(target, source) {},
		desc: "This move can hit a target using Bounce, Fly, or Sky Drop, or is under the effect of Sky Drop. If this move hits a target under the effect of Bounce, Fly, Magnet Rise, or Telekinesis, the effect ends. If the target is a Flying type that has not used Roost this turn or a Pokemon with the Levitate Ability, it loses its immunity to Ground-type attacks and the Arena Trap Ability as long as it remains active. During the effect, Magnet Rise fails for the target and Telekinesis fails against the target.",
		shortDesc: "Removes the target's Ground immunity.",
	},
};
