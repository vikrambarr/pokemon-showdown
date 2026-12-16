import type { SecondaryEffect } from '../../../sim/dex-moves';

declare module '../../../sim/dex-conditions' {
	interface EventMethods {
		readonly onModifySpecies?: (
			this: Battle, species: Species, target?: Pokemon, source?: Pokemon, effect?: Effect
		) => Species | void;
	}
	interface Condition {
		mimicry?: string;
		introMessage?: string;
		naturePower?: string;
		secretPower?: SecondaryEffect;
		damageMods?: { [multiplier: string]: string[] };
		moveMessages?: { [message: string]: string[] };
		accuracyMods?: { [accuracy: string]: string[] };
		typeMods?: { [type: string]: string[] };
		typeBoosts?: { [multiplier: string]: string[] };
		typeMessages?: { [message: string]: string[] };
		fieldChange?: { [field: string]: string[] };
		changeMessage?: { [message: string]: string[] };
	}
}

declare module '../../../sim/dex-moves' {
	interface ActiveMove {
		fieldMessages?: string[];
	}
}

const CHESS_MOVES = [
	'strength', 'ancientpower', 'psychic', 'continentalcrush', 'secretpower', 'shatteredpsyche', 'barrage',
];

export const Conditions: import('../../../sim/dex-conditions').ModdedConditionDataTable = {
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
		onTryMove(source, target, move) {
			if (source.hasAbility('klutz') && this.dex.countsAs('Moves', move.id, CHESS_MOVES)) {
				this.add('-message', "It was too much of a klutz to move the chess piece.");
				this.attrLastMove('[still]');
				return null;
			}
		},
		onTryHit(target, source, move) {
			if (move.ohko && target.m.piece === 'pawn') {
				this.add('-immune', target);
				return null;
			}
			if (move.category === 'Status' && target !== source &&
				(target.volatiles['kingsshield'] || target.volatiles['obstruct']) &&
				!this.checkMoveBypassesProtect(move, source, target)) {
				this.add('-activate', target, 'move: Protect');
				return this.NOT_FAIL;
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
	},
	mountain: {
		name: "Mountain",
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
	},
	crystalcavern: {
		name: "Crystal Cavern",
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
		isNonstandard: 'Unobtainable',
		onFieldStart(field, source, effect) {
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
	},
	snowymountain: {
		name: "Snowy Mountain",
		mimicry: 'Ice',
		introMessage: "The snow glows white on the mountain...",
		naturePower: 'avalanche',
		secretPower: { chance: 30, status: 'frz' },
		isNonstandard: 'Unobtainable',
	},
	skyfield: {
		name: "Sky Field",
		mimicry: 'Flying',
		introMessage: "The sky is filled with clouds.",
		naturePower: 'skyattack',
		secretPower: { chance: 30, volatileStatus: 'confusion' },
		isNonstandard: 'Unobtainable',
	},
	volcanictop: {
		name: "Volcanic Top",
		mimicry: 'Fire',
		introMessage: "The mountain could erupt any time!",
		naturePower: 'eruption',
		secretPower: { chance: 30, status: 'brn' },
		isNonstandard: 'Unobtainable',
	},
	cave: {
		name: "Cave",
		mimicry: 'Rock',
		introMessage: "The cave echoes dully...",
		naturePower: 'rocktomb',
		secretPower: { chance: 30, volatileStatus: 'flinch' },
		isNonstandard: 'Unobtainable',
	},
};
