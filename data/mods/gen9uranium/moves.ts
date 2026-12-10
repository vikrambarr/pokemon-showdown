export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	thunder: {
		inherit: true,
		onModifyMove(move, pokemon, target) {
			switch (target?.effectiveWeather()) {
			case 'raindance':
			case 'primordialsea':
			case 'thunderstorm':
				move.accuracy = true;
				break;
			case 'sunnyday':
			case 'desolateland':
				move.accuracy = 50;
				break;
			}
		},
	},
	expunge: {
		accuracy: 70,
		basePower: 110,
		category: "Special",
		name: "Expunge",
		desc: "Super effective on Nuclear. If the weather is Fallout, this move's accuracy is 100%.",
		shortDesc: "Super effective on Nuclear. 100% acc in Fallout.",
		pp: 5,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onModifyMove(move, pokemon, target) {
			if (target?.effectiveWeather() === 'fallout') move.accuracy = true;
		},
		onEffectiveness(typeMod, target, type) {
			if (type === 'Nuclear') return 1;
		},
		target: "any",
		type: "Nuclear",
		contestType: "Tough",
	},
	goldenfist: {
		accuracy: 100,
		basePower: 70,
		category: "Physical",
		name: "Golden Fist",
		shortDesc: "Scatters coins.",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onHit(target, source, move) {
			source.side.addSideCondition(this.dex.conditions.get('scatteredcoins'));
		},
		target: "normal",
		type: "Fighting",
		contestType: "Cool",
	},
	halflife: {
		num: 0,
		accuracy: 90,
		basePower: 0,
		damageCallback(pokemon, target) {
			return this.clampIntRange(Math.floor(target.getUndynamaxedHP() / 2), 1);
		},
		category: "Special",
		name: "Half-Life",
		desc: "Deals damage to the target equal to half of its current HP, rounded down, but not less than 1 HP.",
		shortDesc: "Does damage equal to 1/2 target's current HP.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		target: "normal",
		type: "Nuclear",
		contestType: "Tough",
	},
	infernalblade: {
		accuracy: 95,
		basePower: 90,
		category: "Physical",
		name: "Infernal Blade",
		desc: "If this move is Fire type, its effectiveness against the Fairy type is 4x. Has a 10% chance to burn. Thaws the user.",
		shortDesc: "10% chance to burn. 4x effective against Fairy.",
		pp: 10,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, defrost: 1, metronome: 1, slicing: 1 },
		onEffectiveness(typeMod, target, type, move) {
			if (type === 'Fairy' && move.type === 'Fire') return 2;
		},
		secondary: {
			chance: 10,
			status: 'brn',
		},
		target: "normal",
		type: "Fire",
		contestType: "Beautiful",
	},
	laserpulse: {
		accuracy: 100,
		basePower: 90,
		category: "Special",
		name: "Laser Pulse",
		shortDesc: "Type is random pick of Fire, Ice, and Electric",
		pp: 20,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, pulse: 1 },
		onModifyMove(move, pokemon, target) {
			const result = this.random(3);
			if (result === 0) {
				move.type = 'Fire';
			} else if (result === 1) {
				move.type = 'Ice';
			} else {
				move.type = 'Electric';
			}
		},
		target: "normal",
		type: "Normal",
		contestType: "Beautiful",
	},
	nuclearwind: {
		accuracy: 95,
		basePower: 65,
		category: "Special",
		name: "Nuclear Wind",
		shortDesc: "3% chance to summon Fallout. Can't miss in Fallout.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onModifyMove(move, pokemon, target) {
			if (target?.effectiveWeather() === 'fallout') move.accuracy = true;
		},
		secondary: {
			chance: 3,
			onHit(target, source) {
				this.field.setWeather('fallout', source);
			},
		},
		target: "allAdjacentFoes",
		type: "Nuclear",
		contestType: "Beautiful",
	},
	oceanswrath: {
		accuracy: 75,
		basePower: 100,
		category: "Special",
		name: "Ocean's Wrath",
		desc: "Prevents the target from switching for four or five turns (seven turns if the user is holding Grip Claw). Causes damage to the target equal to 1/8 of its maximum HP (1/6 if the user is holding Binding Band), rounded down, at the end of each turn during effect. The target can still switch out if it is holding Shed Shell or uses Baton Pass, Flip Turn, Parting Shot, Shed Tail, Teleport, U-turn, or Volt Switch. The effect ends if either the user or the target leaves the field, or if the target uses Mortal Spin, Rapid Spin, or Substitute successfully. This effect is not stackable or reset by using this or another binding move. Fails if you have more than 1 of Baitatao, Leviathao, or Krakanao on your team.",
		shortDesc: "Traps and damages the target for 4-5 turns.",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onTryHit(target, source, move) {
			let count = 0;
			for (const pokemon of source.side.team) {
				if (["baitatao", "leviathao", "krakanao"].includes(this.dex.species.get(pokemon.species).id)) count += 1;
			}
			if (count >= 2) {
				this.add('-fail', source, 'move: Oceans Wrath', '[from] Too many Sea Monsters');
				this.hint("This move fails if you have more than 1 of Baitatao, Leviathao, Krakanao in your team");
				this.attrLastMove('[still]');
				return null;
			}
		},
		volatileStatus: 'partiallytrapped',
		target: "normal",
		type: "Water",
		contestType: "Tough",
	},
	quantumleap: {
		num: 0,
		accuracy: 100,
		basePower: 100,
		category: "Physical",
		name: "Quantum Leap",
		desc: "If this move is successful, it breaks through the target's Baneful Bunker, Detect, King's Shield, Protect, or Spiky Shield for this turn, allowing other Pokemon to attack the target normally. If the target's side is protected by Crafty Shield, Mat Block, Quick Guard, or Wide Guard, that protection is also broken for this turn and other Pokemon may attack the target's side normally. This attack charges on the first turn and executes on the second. On the first turn, the user avoids all attacks. If the user is holding a Power Herb, the move completes in one turn.",
		shortDesc: "Disappears turn 1. Hits turn 2. Breaks protection.",
		pp: 5,
		priority: 0,
		flags: { contact: 1, charge: 1, mirror: 1, metronome: 1, nosleeptalk: 1, noassist: 1, failinstruct: 1 },
		breaksProtect: true,
		onTryMove(attacker, defender, move) {
			if (attacker.removeVolatile(move.id)) {
				return;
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
			onInvulnerability: false,
		},
		target: "normal",
		type: "Nuclear",
		contestType: "Cool",
	},
	stickyterrain: {
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Sticky Terrain",
		desc: "For 5 turns, the terrain becomes Sticky Terrain. During the effect, moves with priority greater than 0 used by grounded Pokemon fail. Camouflage transforms the user into a Normal type. Fails if the current terrain is Sticky Terrain.",
		shortDesc: "5 turns. Grounded Pokemon can't use priority moves.",
		pp: 10,
		priority: 0,
		flags: { nonsky: 1, metronome: 1 },
		terrain: 'stickyterrain',
		condition: {
			effectType: 'Terrain',
			duration: 5,
			durationCallback(source, effect) {
				if (source?.hasItem('terrainextender')) {
					return 8;
				}
				return 5;
			},
			onTryHitPriority: 4,
			onTryHit(target, source, effect) {
				if (effect && (effect.priority <= 0.1 || effect.target === 'self')) {
					return;
				}
				if (target.isSemiInvulnerable()) return;
				if (!source.isGrounded()) {
					const baseMove = this.dex.moves.get(effect.id);
					if (baseMove.priority > 0) {
						this.hint("Sticky Terrain doesn't affect Pokémon immune to Ground.");
					}
					return;
				}
				this.add('-activate', target, 'move: Sticky Terrain');
				return null;
			},
			onFieldStart(field, source, effect) {
				if (effect?.effectType === 'Ability') {
					this.add('-fieldstart', 'move: Sticky Terrain', '[from] ability: ' + effect.name, `[of] ${source}`);
				} else {
					this.add('-fieldstart', 'move: Sticky Terrain');
				}
			},
			onFieldResidualOrder: 27,
			onFieldResidualSubOrder: 7,
			onFieldEnd() {
				this.add('-fieldend', 'move: Sticky Terrain');
			},
		},
		target: "all",
		type: "Poison",
		contestType: "Clever",
	},
	subduction: {
		accuracy: 90,
		basePower: 140,
		category: "Physical",
		name: "Subduction",
		desc: "Lowers the Speed of all adjacent Pokemon by 2 stages and confuses the user. Can't be used during Gravity.",
		shortDesc: "Lowers adjacent Pokemon's Speed by 2. Confuses user.",
		pp: 5,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, sound: 1, bypasssub: 1, gravity: 1 },
		onHit(target, source, move) {
			source.addVolatile('confusion');
		},
		boosts: { spe: -2 },
		target: "allAdjacent",
		type: "Ground",
		contestType: "Tough",
	},
	divinelight: {
		num: 0,
		accuracy: 100,
		basePower: 100,
		category: "Physical",
		name: "Divine Light",
		desc: "Power doubles if the user's ally used Sacred Shade earlier this turn.",
		shortDesc: "Power doubles if an ally used Sacred Shade this turn.",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1, defrost: 1, metronome: 1 },
		onBasePower(basePower, pokemon) {
			if (pokemon.allies().some(ally => ally.moveThisTurn === 'sacredshade')) {
				this.debug('double power');
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Fire",
		zMove: { boost: { spe: 1 } },
		contestType: "Beautiful",
	},
	sacredshade: {
		num: 0,
		accuracy: 100,
		basePower: 100,
		category: "Special",
		name: "Sacred Shade",
		desc: "Power doubles if the user's ally used Divine Light earlier this turn.",
		shortDesc: "Power doubles if an ally used Divine Light this turn.",
		pp: 15,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onBasePower(basePower, pokemon) {
			if (pokemon.allies().some(ally => ally.moveThisTurn === 'divinelight')) {
				this.debug('double power');
				return this.chainModify(2);
			}
		},
		target: "normal",
		type: "Ghost",
		zMove: { boost: { spe: 1 } },
		contestType: "Beautiful",
	},
	vaporize: {
		accuracy: 95,
		basePower: 100,
		category: "Special",
		name: "Vaporize",
		desc: "This move's type effectiveness against Water is changed to be super effective no matter what this move's type is. Fails if you have more than 1 of Baitatao, Leviathao, or Krakanao on your team.",
		shortDesc: "Super effective on Water.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onTryHit(target, source, move) {
			let count = 0;
			for (const pokemon of source.side.team) {
				if (["baitatao", "leviathao", "krakanao"].includes(this.dex.species.get(pokemon.species).id)) count += 1;
			}
			if (count >= 2) {
				this.add('-fail', source, 'move: Vaporize', '[from] Too many Sea Monsters');
				this.hint("This move fails if you have more than 1 of Baitatao, Leviathao, Krakanao in your team");
				this.attrLastMove('[still]');
				return null;
			}
		},
		onEffectiveness(typeMod, target, type) {
			if (type === 'Water') return 1;
		},
		target: "normal",
		type: "Fire",
		contestType: "Beautiful",
	},
	glacialspear: {
		accuracy: 95,
		basePower: 100,
		category: "Physical",
		name: "Glacial Spear",
		desc: "If this attack hits, the effects of Reflect, Light Screen, and Aurora Veil end for the target's side of the field after damage is dealt. Always lands a critical hit. Ignores opponent's abilities. Fails if you have more than 1 of Baitatao, Leviathao, or Krakanao on your team.",
		shortDesc: "Destroys screens, always crits, ignores abilities.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		ignoreAbility: true,
		willCrit: true,
		onTryHit(target, source, move) {
			let count = 0;
			for (const pokemon of source.side.team) {
				if (["baitatao", "leviathao", "krakanao"].includes(this.dex.species.get(pokemon.species).id)) count += 1;
			}
			if (count >= 2) {
				this.add('-fail', source, 'move: Glacial Spear', '[from] Too many Sea Monsters');
				this.hint("This move fails if you have more than 1 of Baitatao, Leviathao, Krakanao in your team");
				this.attrLastMove('[still]');
				return null;
			}
		},
		onAfterHit(target) {
			target.side.removeSideCondition('reflect');
			target.side.removeSideCondition('lightscreen');
			target.side.removeSideCondition('auroraveil');
		},
		target: "normal",
		type: "Ice",
		contestType: "Cool",
	},
	engulf: {
		accuracy: 95,
		basePower: 100,
		category: "Physical",
		name: "Engulf",
		desc: "Has a 100% chance to lower the target's Defense and Evasion by 1 stage. Fails if you have more than 1 of Baitatao, Leviathao, or Krakanao on your team.",
		shortDesc: "100% to lower the target's Def. and Evasion by 1.",
		pp: 10,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, contact: 1 },
		onTryHit(target, source, move) {
			let count = 0;
			for (const pokemon of source.side.team) {
				if (["baitatao", "leviathao", "krakanao"].includes(this.dex.species.get(pokemon.species).id)) count += 1;
			}
			if (count >= 2) {
				this.add('-fail', source, 'move: Engulf', '[from] Too many Sea Monsters');
				this.hint("This move fails if you have more than 1 of Baitatao, Leviathao, Krakanao in your team");
				this.attrLastMove('[still]');
				return null;
			}
		},
		boosts: {
			def: -1,
			evasion: -1,
		},
		target: "normal",
		type: "Dark",
		contestType: "Cute",
	},
};
