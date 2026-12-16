'use strict';

const assert = require('./../assert');
const { Dex } = require('./../../dist/sim/dex');
const { Battle } = require('./../../dist/sim/battle');
const { fusedEngine } = require('./../../dist/sim/dex-custom');

let battle;

function createBattle(rules, teams, options = {}) {
	const dex = fusedEngine(Dex, 'championsgen9rejuvenation');
	const format = new Dex.Format({
		name: 'Rejuvenation Test', mod: dex.currentMod, effectType: 'Format', gameType: options.gameType || 'singles',
		ruleset: ['Rejuvenation Fields', ...rules],
	});
	battle = new Battle({ format, seed: [1, 2, 3, 4], debug: true, forceRandomChance: options.forceRandomChance });
	for (const [i, team] of teams.entries()) {
		const sets = options.exact ? team : [...team, { species: 'Ditto', moves: ['transform'] }];
		battle.setPlayer(`p${i + 1}`, { team: sets.map(set => ({ level: 50, ...set })) });
	}
	return battle;
}

function close(actual, expected) {
	assert(Math.abs(actual - expected) < 0.001, `${actual} is not ${expected}`);
}

function fields() {
	return Object.keys(battle.field.pseudoWeather).filter(id => battle.dex.conditions.get(id).mimicry);
}

function record(event, value = function () { return this.event.modifier; }) {
	const seen = [];
	battle.onEvent(event, battle.format, -100, function (...args) {
		seen.push(value.apply(this, args));
	});
	return seen;
}

function messages() {
	return battle.log.filter(line => line.startsWith('|-message|')).map(line => line.slice(10));
}

function full(pokemon) {
	pokemon.hp = pokemon.maxhp;
}

describe('Rejuvenation fields', () => {
	afterEach(() => {
		battle.destroy();
	});

	describe('field layer', () => {
		it('should keep one field at a time and announce changes as silent field lines', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Blissey', moves: ['softboiled'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			assert.deepEqual(fields(), ['chessboard']);
			assert(battle.log.includes('|-fieldstart|Chess Board|[silent]'));
			assert(battle.log.includes('|-message|Opening variation set.'));
			battle.field.addPseudoWeather('mountain', battle.p1.active[0]);
			assert.deepEqual(fields(), ['mountain']);
			assert(battle.log.indexOf('|-fieldend|Chess Board|[silent]') < battle.log.indexOf('|-fieldstart|Mountain|[silent]'));
		});

		it('should start a random complete field with Random Terrain, and none without it', () => {
			createBattle(['Random Terrain'], [
				[{ species: 'Blissey', moves: ['softboiled'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			assert.equal(fields().length, 1);
			assert(!battle.dex.conditions.get(fields()[0]).isNonstandard);
			battle.destroy();
			createBattle(['Random Terrain', '!Random Terrain'], [
				[{ species: 'Blissey', moves: ['softboiled'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			assert.deepEqual(fields(), []);
		});

		it('should reject an Initial Field that is not a field', () => {
			createBattle([], [
				[{ species: 'Blissey', moves: ['softboiled'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			const format = new Dex.Format({
				name: 'Bad Field', mod: battle.dex.currentMod, effectType: 'Format', ruleset: ['Initial Field = Tackle'],
			});
			assert.throws(() => battle.dex.formats.getRuleTable(format), /Unknown field/);
		});

		it('should use the field for Nature Power, Secret Power and Camouflage, and the terrain over it', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Pichu', moves: ['naturepower', 'secretpower', 'camouflage', 'electricterrain'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const secondaries = record('ModifyMove', move => move.id === 'secretpower' && move.secondaries);
			battle.makeChoices('move naturepower', 'move softboiled');
			assert(battle.log.some(line => line.startsWith('|move|p1a: Pichu|Ancient Power|')));
			battle.makeChoices('move secretpower', 'move softboiled');
			battle.makeChoices('move camouflage', 'move softboiled');
			assert.deepEqual(battle.p1.active[0].getTypes(), ['Psychic']);
			battle.makeChoices('move electricterrain', 'move softboiled');
			battle.makeChoices('move secretpower', 'move softboiled');
			const [chess, terrain] = secondaries.filter(Boolean).map(moveSecondaries => moveSecondaries[0]);
			assert.deepEqual(chess.boosts, { def: -1 });
			assert.equal(terrain.status, 'par');
		});
	});

	describe('generated fields', () => {
		it('should start every field and play Nature Power and Secret Power on it', () => {
			const dex = fusedEngine(Dex, 'championsgen9rejuvenation');
			const ids = Object.keys(dex.data.Conditions).filter(id => dex.conditions.get(id).mimicry);
			assert.equal(ids.length, 56);
			for (const id of ids) {
				createBattle([`Initial Field = ${dex.conditions.get(id).name}`], [
					[{ species: 'Mew', moves: ['naturepower', 'secretpower'] }],
					[{ species: 'Blissey', moves: ['softboiled'] }],
				]);
				battle.makeChoices('move secretpower', 'move softboiled');
				assert.deepEqual(fields(), [id]);
				battle.makeChoices('move naturepower', 'move softboiled');
				battle.makeChoices('default', 'default');
				assert.equal(fields().length, 1, id);
				if (id !== ids[ids.length - 1]) battle.destroy();
			}
		});

		it('should add a type to every move of a type with typeAddOns', () => {
			createBattle(['Initial Field = Corrosive Field'], [
				[{ species: 'Pichu', level: 5, moves: ['energyball'] }],
				[{ species: 'Sylveon', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move energyball', 'move softboiled');
			assert(battle.log.includes('|-supereffective|p2a: Sylveon|1'));
		});

		it('should boost moves by flag instead of by type with flagBoosts', () => {
			createBattle(['Initial Field = Cave'], [
				[{ species: 'Pichu', level: 5, moves: ['hypervoice'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const basePower = record('BasePower');
			battle.makeChoices('move hypervoice', 'move softboiled');
			assert.deepEqual(basePower, [1.5]);
			assert(messages().includes('ECHO-Echo-echo!'));
		});

		it('should let the listed Protect moves block status moves with statusShields', () => {
			createBattle(['Initial Field = Fairy Tale Field'], [
				[{ species: 'Aegislash', ability: 'stancechange', moves: ['kingsshield'] }],
				[{ species: 'Machamp', moves: ['toxic'] }],
			]);
			battle.makeChoices('move kingsshield', 'move toxic');
			assert.equal(battle.p1.active[0].status, '');
			assert(battle.log.includes('|-activate|p1a: Aegislash|move: Protect'));
		});

		it('should fail moves and move types the field multiplies by 0, with the message', () => {
			createBattle(['Initial Field = Sky Field'], [
				[{ species: 'Pichu', moves: ['earthquake', 'spikes'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const blissey = battle.p2.active[0];
			battle.makeChoices('move earthquake', 'move softboiled');
			assert.fullHP(blissey);
			battle.makeChoices('move spikes', 'move softboiled');
			assert.false(battle.p2.sideConditions['spikes']);
			assert.deepEqual(messages().slice(-2), ['But there is no solid ground!', 'But there is no solid ground!']);
			battle.destroy();
			createBattle(['Initial Field = Water Surface'], [
				[{ species: 'Pichu', moves: ['mudslap'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move mudslap', 'move softboiled');
			assert.fullHP(battle.p2.active[0]);
			assert(messages().includes('...But there was no solid ground to attack from!'));
		});

		it('should raise the user\'s defenses and evasion with Secret Power on Flower Garden', () => {
			createBattle(['Initial Field = Flower Garden 5'], [
				[{ species: 'Mew', moves: ['secretpower'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const secondaries = record('ModifyMove', move => move.id === 'secretpower' && move.secondaries);
			battle.makeChoices('move secretpower', 'move softboiled');
			const [secondary] = secondaries.find(Boolean);
			assert.deepEqual(secondary.self.boosts, { def: 2, spd: 2, evasion: 2 });
			assert.equal(secondary.boosts, undefined);
		});

		it('should end the field when a move breaks it', () => {
			createBattle(['Initial Field = Misty Terrain Field'], [
				[{ species: 'Pichu', moves: ['defog'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move defog', 'move softboiled');
			assert.deepEqual(fields(), []);
			assert(battle.log.includes('|-fieldend|Misty Terrain Field|[silent]'));
		});
	});

	describe('field counters and conditions', () => {
		it('should boost a type only while its type condition holds', () => {
			createBattle(['Initial Field = Volcanic Field'], [
				[{ species: 'Arcanine', moves: ['flamethrower'] }, { species: 'Charizard', moves: ['flamethrower'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const basePower = record('BasePower');
			battle.makeChoices('move flamethrower', 'move softboiled');
			battle.makeChoices('switch 2', 'move softboiled');
			battle.makeChoices('move flamethrower', 'move softboiled');
			assert.deepEqual(basePower, [1.5, 1]);
			assert.equal(messages().filter(message => message === 'The blaze amplified the attack!').length, 1);
			battle.destroy();
			createBattle(['Initial Field = Cave'], [
				[{ species: 'Pidgeot', moves: ['airslash', 'wingattack'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const cave = record('BasePower');
			battle.makeChoices('move airslash', 'move softboiled');
			battle.makeChoices('move wingattack', 'move softboiled');
			assert.deepEqual(cave, [0.5, 1]);
		});

		it('should leave the listed moves out of a type boost', () => {
			createBattle(['Initial Field = Volcanic Top'], [
				[{ species: 'Vaporeon', moves: ['waterpulse', 'scald'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const basePower = record('BasePower');
			battle.makeChoices('move waterpulse', 'move softboiled');
			battle.makeChoices('move scald', 'move softboiled');
			close(basePower[0], 0.9);
			close(basePower[1], 1.5);
		});

		it('should count uses toward a field change, boosting only the use that changes it', () => {
			createBattle(['Initial Field = Cave'], [
				[{ species: 'Typhlosion', moves: ['heatwave'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const damage = record('ModifyDamage');
			battle.makeChoices('move heatwave', 'move softboiled');
			assert.deepEqual(fields(), ['cave']);
			assert.equal(messages().pop(), 'The cave is heating up...');
			battle.makeChoices('move heatwave', 'move softboiled');
			assert.deepEqual(fields(), ['volcanicfield']);
			assert(messages().includes('The flame ignited the cave!'));
			assert.equal(damage.filter(modifier => modifier !== 1).length, 1);
			close(damage.filter(modifier => modifier !== 1)[0], 1.3);
		});

		it('should start counting again on a new field', () => {
			createBattle(['Initial Field = Crystal Cavern'], [
				[{ species: 'Golem', moves: ['earthquake'] }],
				[{ species: 'Skarmory', moves: ['roost'] }],
			]);
			battle.makeChoices('move earthquake', 'move roost');
			battle.field.addPseudoWeather('cave', battle.p1.active[0]);
			battle.field.addPseudoWeather('crystalcavern', battle.p1.active[0]);
			battle.makeChoices('move earthquake', 'move roost');
			assert.deepEqual(fields(), ['crystalcavern']);
			battle.makeChoices('move earthquake', 'move roost');
			assert.deepEqual(fields(), ['cave']);
		});

		for (const [start, move, expected] of [['Crystal Cavern', 'darkpulse', ['crystalcavern']], ['Mountain', 'blizzard', []]]) {
			it(`should ${expected.length ? '' : 'not '}keep the old field as backup after ${move} on ${start}`, () => {
				createBattle([`Initial Field = ${start}`], [
					[{ species: 'Mew', moves: [move, 'defog'] }],
					[{ species: 'Blissey', moves: ['softboiled'] }],
				]);
				battle.makeChoices(`move ${move}`, 'move softboiled');
				battle.field.addPseudoWeather('mistyterrainfield', battle.p1.active[0]);
				battle.makeChoices('move defog', 'move softboiled');
				assert.deepEqual(fields(), expected);
			});
		}
	});

	describe('hook events', () => {
		for (const [field, target] of [['Colosseum', 'Snorlax'], ['Mountain', 'Chansey']]) {
			it(`should ${field === 'Colosseum' ? '' : 'not '}let switches wait for their speed among moves on ${field}`, () => {
				createBattle([`Initial Field = ${field}`], [
					[{ species: 'Snorlax', moves: ['rest'] }, { species: 'Chansey', moves: ['softboiled'] }],
					[{ species: 'Jolteon', moves: ['tackle'] }],
				]);
				battle.makeChoices('switch 2', 'move tackle');
				assert(battle.log.includes(`|move|p2a: Jolteon|Tackle|p1a: ${target}`));
			});
		}

		for (const [field, rolls, modifier] of [['Concert Venue 1', 0, 0.85], ['Concert Venue 4', 0, 1], ['Mountain', 1, 1]]) {
			it(`should roll damage ${rolls} times with a ${modifier}x modifier on ${field}`, () => {
				createBattle([`Initial Field = ${field}`], [
					[{ species: 'Alakazam', moves: ['swift'] }],
					[{ species: 'Snorlax', moves: ['rest'] }],
				]);
				const randomizer = battle.randomizer;
				let rolled = 0;
				battle.randomizer = function (damage) {
					rolled++;
					return randomizer.call(this, damage);
				};
				const damage = record('ModifyDamage');
				battle.makeChoices('move swift', 'move rest');
				assert.equal(rolled, rolls);
				close(damage.reduce((product, value) => product * value, 1), modifier);
			});
		}

		it('should float the Deep Earth abilities through its permanent gravity', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[{ species: 'Spinda', ability: 'contrary', moves: ['rest'] }, { species: 'Pidgeot', moves: ['roost'] }],
				[{ species: 'Golem', level: 5, moves: ['earthquake'] }],
			]);
			assert.equal(battle.field.pseudoWeather['gravity'].duration, 0);
			battle.makeChoices('move rest', 'move earthquake');
			assert(battle.log.includes('|-immune|p1a: Spinda'));
			battle.makeChoices('switch 2', 'move earthquake');
			assert(battle.p1.active[0].hp < battle.p1.active[0].maxhp);
			battle.makeChoices('move roost', 'move earthquake');
			assert(battle.field.pseudoWeather['gravity']);
		});

		it('should bring Deep Earth\'s gravity in and out with the field', () => {
			createBattle(['Initial Field = Sky Field'], [
				[{ species: 'Pichu', moves: ['gravity', 'softboiled'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.field.addPseudoWeather('deepearth', battle.p1.active[0]);
			assert.equal(battle.field.pseudoWeather['gravity'].duration, 0);
			battle.field.addPseudoWeather('mountain', battle.p1.active[0]);
			assert.false(battle.field.pseudoWeather['gravity']);
		});
	});

	describe('Chess Board', () => {
		it('should assign pieces at battle start', () => {
			createBattle([], [[
				{ species: 'Blissey', moves: ['softboiled'] },
				{ species: 'Shuckle', moves: ['softboiled'] },
				{ species: 'Alakazam', moves: ['softboiled'] },
				{ species: 'Jolteon', moves: ['softboiled'] },
				{ species: 'Snorlax', item: 'kingsrock', moves: ['softboiled'] },
				{ species: 'Mew', moves: ['softboiled'] },
			], [
				{ species: 'Blissey', moves: ['softboiled'] },
				{ species: 'Steelix', moves: ['softboiled'] },
				{ species: 'Pichu', moves: ['softboiled'] },
				{ species: 'Mew', moves: ['softboiled'] },
			]], { exact: true });
			assert.deepEqual(battle.p1.pokemon.map(pokemon => pokemon.m.piece), ['pawn', 'rook', 'bishop', 'knight', 'king', 'queen']);
			assert.deepEqual(battle.p2.pokemon.map(pokemon => pokemon.m.piece), ['pawn', 'rook', 'king', 'queen']);
		});

		it('should boost pieces and Stall or Stance Change users as they enter', () => {
			createBattle(['Initial Field = Chess Board'], [[
				{ species: 'Sableye', ability: 'stall', moves: ['softboiled'] },
				{ species: 'Pichu', moves: ['softboiled'] },
				{ species: 'Alakazam', moves: ['softboiled'] },
				{ species: 'Aegislash', ability: 'stancechange', moves: ['shadowsneak', 'kingsshield'] },
			], [
				{ species: 'Blissey', moves: ['softboiled'] },
			]]);
			assert.statStage(battle.p1.active[0], 'def', 1);
			assert(messages().includes('Sableye is playing defensively!'));
			battle.makeChoices('switch 3', 'move softboiled');
			assert(messages().includes('Alakazam became a Bishop and took the diagonal!'));
			assert.statStage(battle.p1.active[0], 'atk', 1);
			assert.statStage(battle.p1.active[0], 'spa', 1);
			battle.makeChoices('switch 4', 'move softboiled');
			const aegislash = battle.p1.active[0];
			assert(messages().includes('Aegislash became a Rook and took the open file!'));
			assert.statStage(aegislash, 'def', 2);
			assert.statStage(aegislash, 'spd', 1);
			battle.makeChoices('move shadowsneak', 'move softboiled');
			assert.statStage(aegislash, 'atk', 1);
			assert.statStage(aegislash, 'def', 1);
			battle.makeChoices('move kingsshield', 'move softboiled');
			assert.statStage(aegislash, 'atk', 0);
			assert.statStage(aegislash, 'def', 2);
		});

		it('should boost chess moves, add Rock to them, and scale them by the target', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Pichu', level: 5, moves: ['strength', 'barrage', 'feint'] }],
				[{ species: 'Charizard', ability: 'blaze', moves: ['sleeptalk'] }, { species: 'Porygon', ability: 'adaptability', moves: ['sleeptalk'] }],
			]);
			const basePower = record('BasePower');
			battle.makeChoices('move strength', 'move sleeptalk');
			assert(battle.log.includes('|-supereffective|p2a: Charizard|2'));
			assert(messages().includes('The chess piece slammed forward!'));
			full(battle.p2.active[0]);
			battle.makeChoices('move barrage', 'move sleeptalk');
			full(battle.p2.active[0]);
			battle.p2.active[0].addVolatile('confusion');
			battle.makeChoices('move strength', 'move sleeptalk');
			assert.deepEqual(basePower.slice(0, 2), [1.5, 2]);
			assert.equal(basePower[basePower.length - 1], 3);
			battle.makeChoices('move feint', 'switch 2');
			assert(messages().includes('En passant!'));
			battle.makeChoices('move strength', 'move sleeptalk');
			assert.equal(basePower[basePower.length - 1], 0.75);
		});

		it('should give the Queen 1.5x and a Knight 3x against the Queen', () => {
			createBattle(['Initial Field = Chess Board'], [
				[
					{ species: 'Blissey', moves: ['softboiled'] }, { species: 'Snorlax', item: 'kingsrock', moves: ['tackle'] },
					{ species: 'Jolteon', moves: ['tackle'] }, { species: 'Pichu', moves: ['tackle'] },
				],
				[{ species: 'Blissey', moves: ['softboiled'] }, { species: 'Shuckle', moves: ['tackle'] }],
			], { exact: true });
			const basePower = record('BasePower');
			battle.makeChoices('switch 4', 'switch 2');
			battle.makeChoices('move tackle', 'move tackle');
			assert.deepEqual(basePower, [1.5, 1.5]);
			assert(messages().includes('The Queen is dominating the board!'));
			battle.makeChoices('switch 3', 'move tackle');
			basePower.length = 0;
			battle.makeChoices('move tackle', 'move tackle');
			assert.deepEqual(basePower, [3, 1.5]);
			assert(messages().includes('An unblockable attack on the Queen!'));
		});

		it('should move the King first, and let a Pawn hang on once and ignore OHKO moves', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Shuckle', moves: ['tackle'] }, { species: 'Pichu', level: 100, moves: ['tackle', 'sheercold', 'closecombat'] }],
				[{ species: 'Jolteon', moves: ['splash'] }],
			]);
			battle.makeChoices('switch 2', 'move splash');
			battle.makeChoices('move tackle', 'move splash');
			const order = battle.log.filter(line => line.startsWith('|move|')).slice(-2);
			assert(order[0].startsWith('|move|p1a: Pichu|'));
			battle.makeChoices('move sheercold', 'move splash');
			assert(battle.log.includes('|-immune|p2a: Jolteon'));
			const jolteon = battle.p2.active[0];
			full(jolteon);
			battle.p1.active[0].boostBy({ atk: 6 });
			battle.makeChoices('move closecombat', 'move splash');
			assert.equal(jolteon.hp, 1);
			assert(messages().includes('Jolteon hung on the edge of the board!'));
			battle.makeChoices('move tackle', 'move splash');
			assert.fainted(jolteon);
		});

		it('should make King\'s Shield block status moves and lower both attacking stats', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Aegislash', ability: 'stancechange', moves: ['kingsshield', 'softboiled'] }],
				[{ species: 'Machamp', moves: ['toxic', 'tackle'] }],
			]);
			battle.makeChoices('move kingsshield', 'move toxic');
			assert.equal(battle.p1.active[0].status, '');
			assert(battle.log.includes('|-activate|p1a: Aegislash|move: Protect'));
			battle.makeChoices('move softboiled', 'move tackle');
			battle.makeChoices('move kingsshield', 'move tackle');
			assert.statStage(battle.p2.active[0], 'atk', -1);
			assert.statStage(battle.p2.active[0], 'spa', -1);
		});

		it('should let Kowtow Cleave through Protect at a quarter of the damage', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Kingambit', moves: ['kowtowcleave'] }],
				[{ species: 'Blissey', moves: ['protect'] }],
			]);
			battle.makeChoices('move kowtowcleave', 'move protect');
			assert(battle.log.includes('|-zbroken|p2a: Blissey'));
			assert(battle.p2.active[0].hp < battle.p2.active[0].maxhp);
		});

		it('should let Kowtow Cleave through priority-blocking abilities at a quarter of the damage', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Kingambit', moves: ['kowtowcleave'] }],
				[{ species: 'Tsareena', ability: 'queenlymajesty', moves: ['sleeptalk'] }],
			]);
			battle.p1.active[0].m.piece = 'king';
			battle.makeChoices('move kowtowcleave', 'move sleeptalk');
			assert(!battle.log.some(line => line.startsWith('|cant|')));
			assert(battle.log.includes('|-zbroken|p2a: Tsareena'));
			assert(battle.p2.active[0].hp < battle.p2.active[0].maxhp);
		});

		it('should boost Calm Mind, Nasty Plot, No Retreat and Trick Room', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Mew', moves: ['calmmind', 'nastyplot', 'noretreat', 'trickroom'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const mew = battle.p1.active[0];
			battle.makeChoices('move calmmind', 'move softboiled');
			assert.statStage(mew, 'spa', 2);
			assert.statStage(mew, 'spd', 2);
			battle.makeChoices('move nastyplot', 'move softboiled');
			assert.statStage(mew, 'spa', 5);
			battle.makeChoices('move noretreat', 'move softboiled');
			assert.deepEqual([mew.boosts.atk, mew.boosts.def, mew.boosts.spa, mew.boosts.spd, mew.boosts.spe], [2, -1, 6, 1, 2]);
			assert(!mew.volatiles['noretreat']);
			battle.makeChoices('move trickroom', 'move softboiled');
			assert.equal(battle.field.pseudoWeather.trickroom.duration, 7);
		});

		it('should fail chess moves for Klutz users, and taunt with False Surrender', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Lopunny', ability: 'klutz', moves: ['strength', 'falsesurrender'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move strength', 'move softboiled');
			assert(messages().includes('It was too much of a klutz to move the chess piece.'));
			assert.fullHP(battle.p2.active[0]);
			battle.makeChoices('move falsesurrender', 'move softboiled');
			assert(battle.p2.active[0].volatiles['taunt']);
		});

		it('should let Poltergeist hit a target without an item', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Pichu', moves: ['poltergeist'] }],
				[{ species: 'Alakazam', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move poltergeist', 'move sleeptalk');
			assert(messages().includes('The Chess piece came to life!'));
			assert(battle.p2.active[0].hp < battle.p2.active[0].maxhp);
		});

		it('should modify attacking stats and crit ratio by ability', () => {
			createBattle(['Initial Field = Chess Board'], [
				[{ species: 'Toxapex', ability: 'merciless', moves: ['tackle'] }, { species: 'Milotic', ability: 'competitive', moves: ['surf'] }],
				[{ species: 'Blissey', moves: ['growl'] }, { species: 'Staraptor', ability: 'reckless', moves: ['tackle'] }],
			]);
			const critRatio = record('ModifyCritRatio', critRatio => critRatio);
			const blissey = battle.p2.active[0];
			blissey.hp = Math.floor(blissey.maxhp / 2);
			battle.makeChoices('move tackle', 'move growl');
			assert.equal(critRatio[0], 3);
			battle.makeChoices('switch 2', 'move growl');
			const milotic = battle.p1.active[0];
			assert.statStage(milotic, 'atk', -1);
			assert.statStage(milotic, 'spa', 0);
			milotic.hp = Math.floor(milotic.maxhp / 2);
			const spa = record('ModifySpA');
			battle.makeChoices('move surf', 'switch 2');
			close(spa[0], 1 + (1 - milotic.hp / milotic.maxhp) / 0.8);
			assert.equal(critRatio[critRatio.length - 1], 2);
		});

		it('should fork with a Knight in doubles and castle once per side', () => {
			createBattle(['Initial Field = Chess Board'], [[
				{ species: 'Blissey', moves: ['softboiled'] },
				{ species: 'Chansey', moves: ['softboiled'] },
				{ species: 'Jolteon', moves: ['rockslide', 'allyswitch'] },
				{ species: 'Snorlax', item: 'kingsrock', moves: ['softboiled'] },
				{ species: 'Mew', moves: ['softboiled'] },
			], [
				{ species: 'Blissey', moves: ['softboiled'] },
				{ species: 'Chansey', moves: ['softboiled'] },
				{ species: 'Mew', moves: ['softboiled'] },
			]], { gameType: 'doubles', exact: true });
			battle.makeChoices('switch 3, move softboiled', 'move softboiled, move softboiled');
			const spread = record('SpreadHit', () => true);
			const damage = record('ModifyDamage');
			battle.makeChoices('move rockslide, move softboiled', 'move softboiled, move softboiled');
			assert.deepEqual(spread, []);
			assert.deepEqual(damage, [1.25, 1.25]);
			assert.equal(messages().filter(message => message === 'The knight forked the opponents!').length, 1);
			const [jolteon, chansey] = battle.p1.active;
			battle.makeChoices('move allyswitch, move softboiled', 'move softboiled, move softboiled');
			assert(messages().includes('O-O!'));
			assert(messages().includes('Jolteon castled with Chansey!'));
			assert.statStage(jolteon, 'def', 1);
			assert.statStage(jolteon, 'spd', 1);
			assert.statStage(chansey, 'atk', 1);
			assert.statStage(chansey, 'spa', 1);
			battle.makeChoices('move softboiled, move rockslide', 'move softboiled, move softboiled');
			battle.makeChoices('move softboiled, move allyswitch', 'move softboiled, move softboiled');
			assert.equal(battle.p1.active[0], jolteon);
			assert.equal(messages().filter(message => message.includes('castled')).length, 1);
			assert.statStage(jolteon, 'def', 1);
		});
	});

	describe('Mountain', () => {
		it('should boost listed moves, Rock and Flying moves, with messages', () => {
			createBattle(['Initial Field = Mountain'], [
				[{ species: 'Pichu', moves: ['hypervoice', 'vitalthrow', 'rockslide'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const basePower = record('BasePower');
			battle.makeChoices('move hypervoice', 'move softboiled');
			battle.makeChoices('move vitalthrow', 'move softboiled');
			battle.makeChoices('move rockslide', 'move softboiled');
			assert.deepEqual(basePower, [1.5, 1.5, 1.5]);
			assert.deepEqual(messages().slice(-3), [
				'Yodelayheehoo~', 'Blissey was thrown partway down the mountain!', 'The mountain strengthened the attack!',
			]);
		});

		it('should make Thunder never miss and boost Aerilate, Long Reach and Rocky Payload', () => {
			createBattle(['Initial Field = Mountain'], [
				[
					{ species: 'Pichu', moves: ['thunder'] }, { species: 'Pinsir', ability: 'aerilate', moves: ['return'] },
					{ species: 'Decidueye', ability: 'longreach', moves: ['leafblade'] }, { species: 'Garganacl', ability: 'rockypayload', moves: ['rockslide'] },
				],
				[{ species: 'Shuckle', moves: ['sleeptalk'] }],
			]);
			const accuracy = record('ModifyMove', move => move.id === 'thunder' && move.accuracy);
			battle.makeChoices('move thunder', 'move sleeptalk');
			assert.deepEqual(accuracy.filter(Boolean), [true]);
			const basePower = record('BasePower');
			battle.makeChoices('switch 2', 'move sleeptalk');
			battle.makeChoices('move return', 'move sleeptalk');
			assert.equal(basePower[0], 2.25);
			const atk = record('ModifyAtk');
			full(battle.p2.active[0]);
			battle.makeChoices('switch 3', 'move sleeptalk');
			battle.makeChoices('move leafblade', 'move sleeptalk');
			assert.equal(atk[0], 1.5);
			full(battle.p2.active[0]);
			battle.makeChoices('switch 4', 'move sleeptalk');
			battle.makeChoices('move rockslide', 'move sleeptalk');
			assert.equal(atk[1], 2);
		});

		it('should turn into Snowy Mountain, Sky Field or Volcanic Top on the listed moves, boosting them 1.3x', () => {
			createBattle(['Initial Field = Mountain'], [
				[{ species: 'Pichu', moves: ['blizzard', 'fly', 'eruption'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move blizzard', 'move softboiled');
			assert.deepEqual(fields(), ['snowymountain']);
			assert(messages().includes('The mountain was covered in snow!'));
			battle.field.addPseudoWeather('mountain', battle.p1.active[0]);
			battle.makeChoices('move fly', 'move softboiled');
			assert.deepEqual(fields(), ['mountain']);
			battle.makeChoices('move fly', 'move softboiled');
			assert.deepEqual(fields(), ['skyfield']);
			assert(messages().includes('The battle was taken to the skies!'));
			battle.field.addPseudoWeather('mountain', battle.p1.active[0]);
			const damage = record('ModifyDamage');
			battle.makeChoices('move eruption', 'move softboiled');
			close(damage[0], 1.3);
			assert.deepEqual(fields(), ['volcanictop']);
			assert(messages().includes('The mountain erupted!'));
		});

		it('should turn into Snowy Mountain after three turns of snow', () => {
			createBattle(['Initial Field = Mountain'], [
				[{ species: 'Mew', moves: ['snowscape', 'softboiled'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move snowscape', 'move softboiled');
			battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), ['mountain']);
			battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), ['snowymountain']);
		});

		it('should lengthen Tailwind and Sunny Day, and add strong winds', () => {
			createBattle(['Initial Field = Mountain'], [
				[
					{ species: 'Talonflame', ability: 'galewings', moves: ['tailwind', 'gust', 'roost', 'sunnyday'] },
					{ species: 'Kilowattrel', ability: 'windrider', moves: ['softboiled'] },
				],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move tailwind', 'move softboiled');
			assert.equal(battle.p1.sideConditions.tailwind.duration, 5);
			assert(battle.field.isWeather('deltastream'));
			assert.equal(battle.field.weatherState.duration, 5);
			assert(battle.log.includes('|-weather|DeltaStream'));
			const basePower = record('BasePower');
			battle.makeChoices('move gust', 'move softboiled');
			assert.equal(basePower[0], 3.375);
			assert(messages().includes('The windy weather strengthened the attack!'));
			const talonflame = battle.p1.active[0];
			talonflame.hp = talonflame.maxhp - 1;
			const priority = record('ModifyPriority', (priority, pokemon, target, move) => move.id === 'roost' && priority);
			battle.makeChoices('move roost', 'move softboiled');
			assert.equal(priority.filter(value => value !== false)[0], 1);
			battle.makeChoices('switch 2', 'move softboiled');
			const entry = battle.log.lastIndexOf('|-ability|p1a: Kilowattrel|Wind Rider|boost');
			const residual = battle.log.indexOf('|-weather|DeltaStream|[upkeep]', entry);
			assert(entry > 0 && residual > entry);
			assert.equal(battle.log.indexOf('|-boost|p1a: Kilowattrel|atk|1', residual), residual + 1);
			assert.statStage(battle.p1.active[0], 'atk', 2);
			battle.field.clearWeather();
			battle.makeChoices('switch 2', 'move softboiled');
			battle.makeChoices('move sunnyday', 'move softboiled');
			assert.equal(battle.field.weatherState.duration, 7);
		});
	});

	describe('Snowy Mountain', () => {
		it('should strengthen Refrigerate, Ice defense in hail, Slush Rush, Snow Cloak and Ice Scales', () => {
			createBattle(['Initial Field = Snowy Mountain'], [
				[
					{ species: 'Aurorus', level: 1, ability: 'refrigerate', moves: ['return'] },
					{ species: 'Frosmoth', ability: 'icescales', moves: ['sleeptalk'] },
				],
				[
					{ species: 'Beartic', level: 1, ability: 'slushrush', moves: ['smackdown'] },
					{ species: 'Glaceon', ability: 'snowcloak', moves: ['sleeptalk'] },
				],
			]);
			const basePower = record('BasePower');
			battle.makeChoices('move return', 'move smackdown');
			close(basePower[1], 2.25);
			const beartic = battle.p2.active[0];
			assert.equal(beartic.getStat('spe'), beartic.storedStats.spe * 2);
			battle.makeChoices('switch 2', 'move smackdown');
			assert(battle.log.some(line => line.startsWith('|-supereffective|p1a: Frosmoth')));
			assert.equal(battle.p1.active[0].runEffectiveness(battle.dex.getActiveMove('smackdown')), 1);
			const defense = battle.p1.active[0].getStat('def');
			battle.field.setWeather('hail', 'debug');
			assert.equal(battle.p1.active[0].getStat('def'), Math.floor(defense * 1.5));
			battle.field.clearWeather();
			const accuracy = record('ModifyAccuracy');
			battle.makeChoices('switch 2', 'switch 2');
			battle.makeChoices('move return', 'move sleeptalk');
			close(accuracy[0], 0.8);
		});

		it('should lengthen sun, hail and snow, and change Aurora Veil, Bitter Malice, Matcha Gotcha and Ice Body', () => {
			createBattle(['Initial Field = Snowy Mountain'], [
				[{ species: 'Mew', moves: ['snowscape', 'auroraveil', 'bittermalice', 'matchagotcha'] }],
				[{ species: 'Glalie', ability: 'icebody', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move snowscape', 'move sleeptalk');
			assert.equal(battle.field.weatherState.duration, 7);
			battle.field.clearWeather();
			battle.makeChoices('move auroraveil', 'move sleeptalk');
			assert(battle.p1.sideConditions['auroraveil']);
			const secondaries = record('ModifyMove', move => move.id === 'bittermalice' && move.secondaries);
			battle.makeChoices('move bittermalice', 'move sleeptalk');
			assert.deepEqual(secondaries.find(Boolean).map(secondary => secondary.status || ''), ['', 'frz']);
			assert(battle.log.some(line => line.startsWith('|-heal|p2a: Glalie|') && line.endsWith('|[from] ability: Ice Body')));
			battle.p1.active[0].hp = 1;
			const drain = record('ModifyMove', move => move.id === 'matchagotcha' && move.drain);
			battle.makeChoices('move matchagotcha', 'move sleeptalk');
			assert.deepEqual(drain.find(Boolean), [13, 20]);
			assert(messages().includes('Warm tea tastes best in the cold!'));
		});
	});

	describe('Volcanic Top', () => {
		it('should melt hail and snow', () => {
			createBattle(['Initial Field = Mountain'], [
				[{ species: 'Mew', moves: ['snowscape', 'eruption'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move snowscape', 'move softboiled');
			battle.makeChoices('move eruption', 'move softboiled');
			assert.deepEqual(fields(), ['volcanictop']);
			assert(messages().includes('The snow melted away!'));
			assert.equal(battle.field.weather, '');
			battle.makeChoices('move snowscape', 'move softboiled');
			assert(messages().includes('The snow melted away.'));
			assert.equal(battle.field.weather, '');
		});

		it('should erupt after a quake move, hurting by Fire effectiveness, waking sleepers and clearing hazards', () => {
			createBattle(['Initial Field = Volcanic Top'], [
				[{ species: 'Golem', ability: 'rockhead', moves: ['earthpower'] }],
				[{ species: 'Skarmory', ability: 'keeneye', moves: ['sleeptalk'] }, { species: 'Blaziken', ability: 'blaze', moves: ['flamethrower'] }],
			]);
			const [golem, skarmory] = [battle.p1.active[0], battle.p2.active[0]];
			skarmory.setStatus('slp');
			battle.p1.addSideCondition('spikes', 'debug');
			battle.makeChoices('move earthpower', 'move sleeptalk');
			assert(messages().includes('The volcano is going to erupt!'));
			assert.equal(skarmory.maxhp - skarmory.hp, Math.floor(skarmory.maxhp / 4));
			assert.equal(golem.maxhp - golem.hp, Math.floor(golem.maxhp / 16));
			assert.equal(skarmory.status, '');
			assert.false(battle.p1.sideConditions['spikes']);
			assert(messages().includes('The eruption removed all hazards from the field!'));
			battle.makeChoices('move earthpower', 'switch 2');
			assert(messages().includes('Blaziken is immune to the eruption!'));
			assert(battle.p2.active[0].volatiles['blazed']);
			const atk = record('ModifySpA');
			battle.makeChoices('move earthpower', 'move flamethrower');
			close(atk[0], 1.5);
		});

		it('should raise steam on water moves, fatigue thrashing moves at once, and power up Poison Gas and Smokescreen', () => {
			createBattle(['Initial Field = Volcanic Top'], [
				[{ species: 'Mew', level: 20, moves: ['surf', 'outrage', 'ragingfury', 'poisongas'] }],
				[{ species: 'Blissey', moves: ['softboiled', 'smokescreen'] }],
			], { forceRandomChance: true });
			battle.makeChoices('move surf', 'move softboiled');
			assert(messages().includes('Steam shot up from the field!'));
			assert.statStage(battle.p1.active[0], 'accuracy', -1);
			assert.statStage(battle.p2.active[0], 'accuracy', -1);
			battle.makeChoices('move outrage', 'move smokescreen');
			assert(battle.p1.active[0].volatiles['confusion']);
			assert.false(battle.p1.active[0].volatiles['lockedmove']);
			assert.statStage(battle.p1.active[0], 'accuracy', -3);
			battle.p1.active[0].removeVolatile('confusion');
			battle.makeChoices('move ragingfury', 'move softboiled');
			assert.false(battle.p1.active[0].volatiles['confusion']);
			assert.false(battle.p1.active[0].volatiles['lockedmove']);
			const status = record('ModifyMove', move => move.id === 'poisongas' && move.status);
			battle.makeChoices('move poisongas', 'move softboiled');
			assert.equal(status.find(Boolean), 'tox');
		});

		it('should make Magma Armor immune to Fire, and Stealth Rock Fire-type', () => {
			createBattle(['Initial Field = Volcanic Top'], [
				[{ species: 'Camerupt', ability: 'magmaarmor', moves: ['sleeptalk'] }],
				[{ species: 'Charizard', moves: ['flamethrower', 'stealthrock'] }, { species: 'Pidgeot', moves: ['roost'] }],
			]);
			battle.makeChoices('move sleeptalk', 'move flamethrower');
			assert.fullHP(battle.p1.active[0]);
			assert(battle.log.includes('|-immune|p1a: Camerupt|[from] ability: Magma Armor'));
			battle.p2.addSideCondition('stealthrock', 'debug');
			battle.makeChoices('move sleeptalk', 'switch 2');
			battle.makeChoices('move sleeptalk', 'switch 2');
			const charizard = battle.p2.active[0];
			assert.equal(charizard.maxhp - charizard.hp, Math.floor(charizard.maxhp / 16));
		});
	});

	describe('Sky Field', () => {
		it('should clear grounded hazards on switch-in, and raise Big Pecks and Levitate on entry', () => {
			createBattle(['Initial Field = Sky Field'], [
				[
					{ species: 'Pidgeot', ability: 'bigpecks', moves: ['roost'] },
					{ species: 'Blissey', moves: ['softboiled'] },
					{ species: 'Bronzong', ability: 'levitate', moves: ['rest'] },
				],
				[{ species: 'Charizard', moves: ['roost'] }],
			]);
			assert.equal(battle.p1.active[0].boosts.def, 1);
			for (const hazard of ['spikes', 'toxicspikes', 'stickyweb', 'stealthrock']) {
				battle.p1.addSideCondition(hazard, 'debug');
			}
			battle.makeChoices('switch 2', 'move roost');
			const blissey = battle.p1.active[0];
			assert.deepEqual(Object.keys(battle.p1.sideConditions), ['stealthrock']);
			assert.equal(blissey.status, '');
			assert.equal(blissey.boosts.spe, 0);
			assert.equal(blissey.maxhp - blissey.hp, Math.floor(blissey.maxhp / 8));
			battle.makeChoices('switch 3', 'move roost');
			assert.equal(battle.p1.active[0].boosts.spe, 1);
		});

		it('should lengthen weather and Tailwind, and let Cloud Nine block and end weather', () => {
			createBattle(['Initial Field = Sky Field'], [
				[{ species: 'Pidgeot', moves: ['tailwind', 'sunnyday'] }],
				[{ species: 'Charizard', moves: ['raindance'] }, { species: 'Golduck', ability: 'cloudnine', moves: ['calmmind'] }],
			]);
			battle.makeChoices('move tailwind', 'move raindance');
			assert.equal(battle.p1.sideConditions['tailwind'].duration, 7);
			assert.equal(battle.field.weather, 'raindance');
			assert.equal(battle.field.weatherState.duration, 7);
			battle.makeChoices('move sunnyday', 'switch 2');
			assert.equal(battle.field.weather, '');
			assert(battle.log.includes('|-activate|p2a: Golduck|ability: Cloud Nine'));
			battle.field.clearWeather();
			battle.makeChoices('move sunnyday', 'move calmmind');
			assert.equal(battle.field.weather, '');
			assert(battle.log.includes('|-ability|p2a: Golduck|Cloud Nine'));
			assert(battle.log.some(line => line.startsWith('|-fail|p1a: Pidgeot|Sunny Day')));
		});

		it('should give Weather Ball Flying in strong winds, and power up Aerilate, Long Reach and Gale Wings', () => {
			createBattle(['Initial Field = Sky Field'], [
				[{ species: 'Talonflame', ability: 'galewings', moves: ['weatherball', 'return', 'tailwind', 'roost'] }],
				[{ species: 'Skarmory', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move tailwind', 'move sleeptalk');
			const weatherBall = record('ModifyMove', move => move.id === 'weatherball' && [move.type, move.basePower]);
			battle.makeChoices('move weatherball', 'move sleeptalk');
			assert.deepEqual(weatherBall.find(Boolean), ['Flying', 100]);
			const talonflame = battle.p1.active[0];
			talonflame.hp = 1;
			const priority = record('ModifyPriority', (priority, source, target, move) => move.id === 'roost' && priority);
			battle.makeChoices('move roost', 'move sleeptalk');
			assert.equal(priority.find(Number.isInteger), 1);
			talonflame.setAbility('aerilate');
			const basePower = record('BasePower');
			battle.makeChoices('move return', 'move sleeptalk');
			close(basePower[0], 2.25);
			talonflame.setAbility('longreach');
			const attack = record('ModifyAtk');
			battle.makeChoices('move return', 'move sleeptalk');
			close(attack[0], 1.5);
		});

		it('should make Bonemerang and Long Reach super effective on Flying, and Flying Press ignore Flying resists', () => {
			createBattle(['Initial Field = Sky Field'], [
				[
					{ species: 'Marowak', moves: ['bonemerang'] },
					{ species: 'Decidueye', ability: 'longreach', moves: ['leafage'] },
					{ species: 'Hawlucha', moves: ['flyingpress'] },
				],
				[
					{ species: 'Togekiss', ability: 'shellarmor', moves: ['calmmind'] },
					{ species: 'Magnezone', ability: 'shellarmor', moves: ['calmmind'] },
				],
			], { forceRandomChance: true });
			battle.makeChoices('move bonemerang', 'move calmmind');
			assert(battle.log.some(line => line.startsWith('|-supereffective|p2a: Togekiss')));
			full(battle.p2.active[0]);
			battle.makeChoices('switch 2', 'move calmmind');
			battle.makeChoices('move leafage', 'move calmmind');
			assert.equal(battle.log.filter(line => line.startsWith('|-supereffective|p2a: Togekiss')).length, 3);
			battle.makeChoices('switch 3', 'switch 2');
			battle.makeChoices('move flyingpress', 'move calmmind');
			assert(battle.log.some(line => line.startsWith('|-supereffective|p2a: Magnezone')));
		});

		it('should make charge moves take one turn, Mirror Move raise attacks and Speed, and Early Bird block sleep', () => {
			createBattle(['Initial Field = Sky Field'], [
				[{ species: 'Pidgeot', item: 'powerherb', moves: ['fly', 'mirrormove', 'spore'] }],
				[{ species: 'Dodrio', ability: 'earlybird', moves: ['peck'] }],
			]);
			const dodrio = battle.p2.active[0];
			battle.makeChoices('move fly', 'move peck');
			assert.false.fullHP(dodrio);
			assert.equal(battle.p1.active[0].item, 'powerherb');
			assert.false(battle.p1.active[0].volatiles['fly']);
			full(dodrio);
			battle.makeChoices('move mirrormove', 'move peck');
			assert.deepEqual(battle.p1.active[0].boosts, { atk: 1, def: 0, spa: 1, spd: 0, spe: 1, accuracy: 0, evasion: 0 });
			battle.makeChoices('move spore', 'move peck');
			assert.equal(dodrio.status, '');
			assert(battle.log.includes('|-immune|p2a: Dodrio|[from] ability: Early Bird'));
		});
	});

	describe('Cave', () => {
		it('should let Ground moves hit airborne Pokémon, make Fly one turn, double Stealth Rock and boost Punk Rock', () => {
			createBattle(['Initial Field = Cave'], [
				[{ species: 'Garchomp', moves: ['earthpower', 'hypervoice'] }],
				[{ species: 'Pidgeot', item: 'airballoon', moves: ['fly'] }, { species: 'Blissey', moves: ['softboiled'] }],
			]);
			const garchomp = battle.p1.active[0];
			battle.makeChoices('move earthpower', 'move fly');
			assert.false.fullHP(battle.p2.active[0]);
			assert.false.fullHP(garchomp);
			assert.false(battle.p2.active[0].volatiles['fly']);
			battle.p2.addSideCondition('stealthrock', 'debug');
			battle.makeChoices('move earthpower', 'switch 2');
			const blissey = battle.p2.active[0];
			const hp = blissey.maxhp - Math.floor(blissey.maxhp / 4);
			assert(battle.log.includes(`|-damage|p2a: Blissey|${hp}/${blissey.maxhp}|[from] Stealth Rock`));
			garchomp.setAbility('punkrock');
			const basePower = record('BasePower');
			battle.makeChoices('move hypervoice', 'move softboiled');
			close(basePower[0], 2.25);
		});

		it('should collapse the ceiling on the second quake move, sparing and softening by ability and protection', () => {
			createBattle(['Initial Field = Cave'], [
				[{ species: 'Shuckle', ability: 'shellarmor', moves: ['bulldoze'] }],
				[{ species: 'Tangrowth', moves: ['sleeptalk', 'protect'] }],
			]);
			const shuckle = battle.p1.active[0];
			const tangrowth = battle.p2.active[0];
			battle.makeChoices('move bulldoze', 'move sleeptalk');
			assert(messages().includes('Bits of rock fell from the crumbling ceiling!'));
			assert.fullHP(shuckle);
			battle.makeChoices('move bulldoze', 'move protect');
			assert(messages().includes('The quake collapsed the ceiling!'));
			assert.equal(shuckle.hp, shuckle.maxhp - Math.floor(shuckle.maxhp / 2));
			assert.false(tangrowth.fainted);
			shuckle.setAbility('sturdy');
			full(shuckle);
			tangrowth.setAbility('rockhead');
			battle.makeChoices('move bulldoze', 'move sleeptalk');
			battle.makeChoices('move bulldoze', 'move sleeptalk');
			assert.equal(messages().filter(message => message === 'The quake collapsed the ceiling!').length, 2);
			assert.equal(shuckle.hp, 1);
			assert.false(tangrowth.fainted);
		});
	});

	describe('Crystal Cavern', () => {
		it('should add a rolling type to Rock moves and Stealth Rock, and let a Psychic roll miss Dark types', () => {
			createBattle(['Initial Field = Crystal Cavern'], [
				[{ species: 'Pichu', moves: ['rockthrow'] }],
				[{ species: 'Venusaur', moves: ['sleeptalk'] }, { species: 'Umbreon', moves: ['sleeptalk'] }],
			], { forceRandomChance: true });
			const types = record('ModifyMove', move => move.rolledType);
			const venusaur = battle.p2.active[0];
			battle.makeChoices('move rockthrow', 'move sleeptalk');
			assert(battle.log.some(line => line.startsWith('|-supereffective|p2a: Venusaur')));
			battle.makeChoices('move rockthrow', 'move sleeptalk');
			battle.makeChoices('move rockthrow', 'move sleeptalk');
			battle.makeChoices('move rockthrow', 'switch 2');
			assert.deepEqual(types.filter(Boolean), ['Fire', 'Water', 'Grass', 'Psychic']);
			assert(battle.log.includes('|-immune|p2a: Umbreon'));
			full(venusaur);
			battle.p2.addSideCondition('stealthrock', 'debug');
			battle.makeChoices('move rockthrow', 'switch 2');
			const hp = venusaur.maxhp - Math.floor(venusaur.maxhp / 4);
			assert(battle.log.includes(`|-damage|p2a: Venusaur|${hp}/${venusaur.maxhp}|[from] Stealth Rock`));
			assert.equal(types.filter(Boolean)[4], 'Water');
		});

		it('should boost Rock Polish, Teraform Zero, Prism Armor and Tera Shell, allow Aurora Veil and camouflage to the roll', () => {
			createBattle(['Initial Field = Crystal Cavern'], [
				[{ species: 'Necrozma', ability: 'prismarmor', moves: ['rockpolish', 'auroraveil', 'camouflage', 'tackle'] }],
				[
					{ species: 'Smeargle', ability: 'teraformzero', moves: ['tackle'] },
					{ species: 'Terapagos', ability: 'terashift', moves: ['tackle'] },
				],
			]);
			const necrozma = battle.p1.active[0];
			assert.equal(battle.p2.active[0].boosts.spa, 1);
			const defense = record('ModifyDef');
			battle.makeChoices('move rockpolish', 'move tackle');
			close(defense[0], 1.33);
			assert.deepEqual(necrozma.boosts, { atk: 1, def: 0, spa: 1, spd: 0, spe: 2, accuracy: 0, evasion: 0 });
			battle.makeChoices('move auroraveil', 'move tackle');
			assert(battle.p1.sideConditions['auroraveil']);
			battle.makeChoices('move camouflage', 'switch 2');
			assert.deepEqual(necrozma.getTypes(), ['Fire']);
			const damage = record('ModifyDamage', function (damage, source, target) {
				return target.species.name === 'Terapagos-Terastal' && this.event.modifier;
			});
			battle.makeChoices('move tackle', 'move tackle');
			close(damage.find(Boolean), 0.5);
		});
	});

	describe('Corrupted Cave', () => {
		it('should poison grounded Pokémon each turn, hurt foliage and Dry Skin, and heal Poison Heal and Poison Dry Skin', () => {
			createBattle(['Initial Field = Corrupted Cave'], [
				[{ species: 'Blissey', moves: ['softboiled'] }, { species: 'Muk', ability: 'poisonheal', moves: ['sleeptalk'] }],
				[
					{ species: 'Tangrowth', ability: 'leafguard', moves: ['sleeptalk'] },
					{ species: 'Toxicroak', ability: 'dryskin', moves: ['sleeptalk'] },
					{ species: 'Pidgeot', moves: ['sleeptalk'] },
				],
			]);
			const blissey = battle.p1.active[0];
			const tangrowth = battle.p2.active[0];
			battle.makeChoices('move softboiled', 'move sleeptalk');
			assert(messages().includes('The Pokémon were poisoned!'));
			assert(messages().includes('Tangrowth\'s foliage caused harm!'));
			assert.equal(blissey.status, 'psn');
			assert.equal(tangrowth.status, 'psn');
			assert.equal(tangrowth.hp, tangrowth.maxhp - 2 * Math.floor(tangrowth.maxhp / 8));
			battle.makeChoices('switch 2', 'switch 2');
			const muk = battle.p1.active[0];
			const toxicroak = battle.p2.active[0];
			muk.hp = toxicroak.hp = 1;
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(muk.hp, 1 + Math.floor(muk.maxhp / 8));
			assert.equal(toxicroak.hp, 1 + Math.floor(toxicroak.maxhp / 8));
			assert.equal(muk.status, '');
			battle.makeChoices('move sleeptalk', 'switch 3');
			assert.equal(battle.p2.active[0].status, '');
		});

		it('should make Stealth Rock Poison-type, double Black Sludge and make Ingrain hurt', () => {
			createBattle(['Initial Field = Corrupted Cave'], [
				[
					{ species: 'Muk', item: 'blacksludge', moves: ['sleeptalk'] },
					{ species: 'Skarmory', moves: ['sleeptalk'] },
					{ species: 'Tangrowth', moves: ['sleeptalk'] },
				],
				[{ species: 'Blissey', item: 'blacksludge', moves: ['ingrain'] }],
			]);
			const muk = battle.p1.active[0];
			const blissey = battle.p2.active[0];
			muk.hp = 1;
			battle.makeChoices('move sleeptalk', 'move ingrain');
			assert.equal(muk.hp, 1 + Math.floor(muk.maxhp / 8));
			assert(messages().includes('Blissey absorbed foul nutrients with its roots!'));
			const loss = Math.floor(blissey.maxhp / 16) + Math.floor(blissey.maxhp / 4) + Math.floor(blissey.maxhp / 8);
			assert.equal(blissey.hp, blissey.maxhp - loss);
			battle.p1.addSideCondition('stealthrock', 'debug');
			battle.makeChoices('switch 2', 'move ingrain');
			assert.fullHP(battle.p1.active[0]);
			battle.makeChoices('switch 3', 'move ingrain');
			const tangrowth = battle.p1.active[0];
			const hp = tangrowth.maxhp - Math.floor(tangrowth.maxhp / 4);
			assert(battle.log.includes(`|-damage|p1a: Tangrowth|${hp}/${tangrowth.maxhp}|[from] Stealth Rock`));
		});

		it('should badly poison with Toxic Thread, poison with Tar Shot, and boost Corrosion and Liquid Ooze', () => {
			createBattle(['Initial Field = Corrupted Cave'], [
				[{ species: 'Mew', ability: 'corrosion', moves: ['toxicthread', 'tarshot', 'tackle', 'gigadrain'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }, { species: 'Tentacruel', ability: 'liquidooze', moves: ['sleeptalk'] }],
			]);
			const mew = battle.p1.active[0];
			battle.makeChoices('move toxicthread', 'move softboiled');
			assert.equal(battle.p2.active[0].status, 'tox');
			const status = record('ModifyMove', move => move.id === 'tarshot' && move.status);
			battle.makeChoices('move tarshot', 'move softboiled');
			assert.equal(status.find(Boolean), 'psn');
			assert.equal(mew.status, 'psn');
			const attack = record('ModifyAtk');
			battle.makeChoices('move tackle', 'move softboiled');
			close(attack[0], 1.5);
			battle.makeChoices('move tackle', 'switch 2');
			full(mew);
			const tentacruel = battle.p2.active[0];
			full(tentacruel);
			battle.makeChoices('move gigadrain', 'move sleeptalk');
			const drained = Math.round((tentacruel.maxhp - tentacruel.hp) / 2);
			const hp = mew.maxhp - 2 * drained;
			assert(battle.log.includes(`|-damage|p1a: Mew|${hp}/${mew.maxhp} psn|[from] ability: Liquid Ooze|[of] p2a: Tentacruel`));
		});

		it('should give Poison Point, Poison Touch and Effect Spore a second chance', () => {
			createBattle(['Initial Field = Corrupted Cave'], [
				[{ species: 'Pidgeot', ability: 'poisontouch', moves: ['wingattack'] }],
				[
					{ species: 'Skarmory', ability: 'poisonpoint', moves: ['sleeptalk'] },
					{ species: 'Snorlax', moves: ['sleeptalk'] },
					{ species: 'Breloom', ability: 'effectspore', moves: ['sleeptalk'] },
				],
			]);
			battle.randomChance = (numerator, denominator) => numerator === denominator || denominator === 7;
			battle.makeChoices('move wingattack', 'move sleeptalk');
			assert.equal(battle.p1.active[0].status, 'psn');
			assert(battle.log.includes('|-status|p1a: Pidgeot|psn|[from] ability: Poison Point|[of] p2a: Skarmory'));
			battle.makeChoices('move wingattack', 'switch 2');
			assert(battle.log.includes('|-status|p2a: Snorlax|psn|[from] ability: Poison Touch|[of] p1a: Pidgeot'));
			battle.p1.active[0].cureStatus();
			battle.makeChoices('move wingattack', 'switch 3');
			assert(battle.log.some(line => line.startsWith('|-status|p1a: Pidgeot|') && line.includes('[from] ability: Effect Spore')));
		});
	});

	describe('Volcanic Field', () => {
		it('should burn grounded Pokémon by Fire effectiveness, and power Flash Fire, Well-Baked Body and Thermal Exchange', () => {
			createBattle(['Initial Field = Volcanic Field'], [
				[
					{ species: 'Venusaur', ability: 'leafguard', moves: ['sleeptalk'] },
					{ species: 'Arcanine', ability: 'flashfire', moves: ['sleeptalk'] },
				],
				[
					{ species: 'Blissey', moves: ['sleeptalk'] },
					{ species: 'Dachsbun', ability: 'wellbakedbody', moves: ['sleeptalk'] },
					{ species: 'Baxcalibur', ability: 'thermalexchange', moves: ['sleeptalk'] },
				],
			]);
			const venusaur = battle.p1.active[0];
			const blissey = battle.p2.active[0];
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert(messages().includes('The Pokémon were burned by the field!'));
			assert.equal(venusaur.hp, venusaur.maxhp - Math.floor(venusaur.maxhp / 2));
			assert.equal(blissey.hp, blissey.maxhp - Math.floor(blissey.maxhp / 8));
			battle.makeChoices('switch 2', 'switch 2');
			assert(battle.p1.active[0].volatiles['flashfire']);
			assert.fullHP(battle.p2.active[0]);
			assert.equal(battle.p2.active[0].boosts.def, 1);
			battle.makeChoices('move sleeptalk', 'switch 3');
			const baxcalibur = battle.p2.active[0];
			assert.equal(baxcalibur.hp, baxcalibur.maxhp - Math.floor(baxcalibur.maxhp / 8));
			assert.equal(baxcalibur.boosts.atk, 1);
		});

		it('should power Blaze and Flare Boost, raise Magma Armor and Steam Engine, break Ice Face and prevent freezing', () => {
			createBattle(['Initial Field = Volcanic Field'], [
				[
					{ species: 'Camerupt', ability: 'magmaarmor', moves: ['ember'] },
					{ species: 'Coalossal', ability: 'steamengine', moves: ['sleeptalk'] },
				],
				[{ species: 'Eiscue', ability: 'iceface', moves: ['sleeptalk'] }, { species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			const camerupt = battle.p1.active[0];
			assert.equal(camerupt.boosts.def, 1);
			assert.equal(battle.p2.active[0].species.name, 'Eiscue-Noice');
			camerupt.setAbility('blaze');
			const attack = record('ModifySpA');
			battle.makeChoices('move ember', 'switch 2');
			close(attack[0], 1.5);
			camerupt.setAbility('flareboost');
			const basePower = record('BasePower');
			battle.makeChoices('move ember', 'move sleeptalk');
			close(basePower[0], 2.25);
			battle.makeChoices('switch 2', 'move sleeptalk');
			const coalossal = battle.p1.active[0];
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(coalossal.boosts.spe, 1);
			assert.false(coalossal.setStatus('frz'));
		});

		it('should melt snow, strengthen Smokescreen and Fire Spin, spare Raging Fury from confusion and snuff out in rain', () => {
			createBattle(['Initial Field = Volcanic Field'], [
				[{ species: 'Mew', moves: ['snowscape', 'smokescreen', 'firespin', 'raindance'] }],
				[{ species: 'Blissey', moves: ['softboiled', 'ragingfury'] }],
			], { forceRandomChance: true });
			const blissey = battle.p2.active[0];
			battle.makeChoices('move snowscape', 'move softboiled');
			assert(messages().includes('The snow melted away.'));
			assert.equal(battle.field.weather, '');
			battle.makeChoices('move smokescreen', 'move softboiled');
			assert.equal(blissey.boosts.accuracy, -2);
			const trap = record('Damage', (damage, target, source, effect) => effect.id === 'partiallytrapped' && damage);
			battle.makeChoices('move firespin', 'move softboiled');
			assert.equal(trap.find(Boolean), blissey.baseMaxhp / 6);
			do {
				battle.makeChoices('move smokescreen', 'move ragingfury');
			} while (blissey.volatiles['lockedmove']);
			assert.false(blissey.volatiles['confusion']);
			battle.makeChoices('move raindance', 'move softboiled');
			assert(messages().includes('The rain snuffed out the flame!'));
			assert.deepEqual(fields(), ['cave']);
		});
	});

	describe('Pledges', () => {
		it('should combine two different pledges into a temporary field, and fan it with another', () => {
			createBattle(['Initial Field = Mountain'], [
				[{ species: 'Blissey', moves: ['firepledge', 'grasspledge', 'waterpledge', 'softboiled'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move firepledge', 'move softboiled');
			assert(messages().includes('The Fire Pledge lingers in the air...'));
			assert.deepEqual(fields(), ['mountain']);
			battle.makeChoices('move grasspledge', 'move softboiled');
			assert(messages().includes('The pledges combined and set the field ablaze!'));
			assert.deepEqual(fields(), ['volcanicfield']);
			battle.makeChoices('move firepledge', 'move softboiled');
			assert(messages().includes('The pledges combined and fanned the flames!'));
			for (let turn = 4; turn <= 5; turn++) battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), ['volcanicfield']);
			battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), ['mountain']);
			battle.makeChoices('move waterpledge', 'move softboiled');
			assert(messages().includes('The pledges combined to form a rainbow!'));
			assert.deepEqual(fields(), ['rainbowfield']);
		});
	});

	describe('Mimicry', () => {
		it('should take the field\'s type, a terrain\'s type over it, and the new field\'s type after a change', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Stunfisk-Galar', ability: 'mimicry', moves: ['electricterrain', 'earthquake', 'sleeptalk'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const stunfisk = battle.p1.active[0];
			assert.deepEqual(stunfisk.getTypes(), ['Dark']);
			battle.makeChoices('move electricterrain', 'move softboiled');
			assert.deepEqual(stunfisk.getTypes(), ['Electric']);
			for (let turn = 2; turn <= 5; turn++) battle.makeChoices('move sleeptalk', 'move softboiled');
			assert.deepEqual(stunfisk.getTypes(), ['Dark']);
			battle.makeChoices('move earthquake', 'move softboiled');
			assert.deepEqual(fields(), ['cave']);
			assert.deepEqual(stunfisk.getTypes(), ['Rock']);
			assert(battle.log.includes('|-start|p1a: Stunfisk|typechange|Rock|[from] ability: Mimicry'));
		});

		it('should return to its own types when the field is broken', () => {
			createBattle(['Initial Field = Misty Terrain Field'], [
				[{ species: 'Stunfisk-Galar', ability: 'mimicry', moves: ['defog'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const stunfisk = battle.p1.active[0];
			assert.deepEqual(stunfisk.getTypes(), ['Fairy']);
			battle.makeChoices('move defog', 'move softboiled');
			assert.deepEqual(fields(), []);
			assert.deepEqual(stunfisk.getTypes(), ['Ground', 'Steel']);
		});

		it('should follow the Crystal Cavern roll each turn', () => {
			createBattle(['Initial Field = Crystal Cavern'], [
				[{ species: 'Stunfisk-Galar', ability: 'mimicry', moves: ['sleeptalk'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const stunfisk = battle.p1.active[0];
			assert.deepEqual(stunfisk.getTypes(), ['Fire']);
			battle.makeChoices('move sleeptalk', 'move softboiled');
			assert.deepEqual(stunfisk.getTypes(), ['Water']);
			battle.makeChoices('move sleeptalk', 'move softboiled');
			assert.deepEqual(stunfisk.getTypes(), ['Grass']);
			assert.equal(battle.formatData.roll, 3);
		});
	});

	describe('Swamp Field', () => {
		const sum = pokemon => Object.values(pokemon.boosts).reduce((a, b) => a + b, 0);

		it('should sink grounded Speed, heal Dry Skin, compact water, sap sleepers and rattle on entry', () => {
			createBattle(['Initial Field = Swamp Field'], [
				[
					{ species: 'Toxicroak', ability: 'dryskin', moves: ['sleeptalk'] },
					{ species: 'Palossand', ability: 'watercompaction', moves: ['sleeptalk'] },
				],
				[
					{ species: 'Pidgeot', moves: ['sleeptalk'] }, { species: 'Sudowoodo', ability: 'rattled', moves: ['sleeptalk'] },
				],
			]);
			const toxicroak = battle.p1.active[0];
			toxicroak.hp = 1;
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.statStage(toxicroak, 'spe', -1);
			assert.statStage(battle.p2.active[0], 'spe', 0);
			assert.equal(toxicroak.hp, 1 + Math.floor(toxicroak.maxhp / 16));
			assert(messages().includes('The Pokémon\'s Speed sank...'));
			battle.makeChoices('switch 2', 'switch 2');
			assert.statStage(battle.p2.active[0], 'spe', 0);
			assert.statStage(battle.p1.active[0], 'def', 2);
			const palossand = battle.p1.active[0];
			palossand.setStatus('slp');
			palossand.statusState.time = 5;
			full(palossand);
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert(messages().includes('Palossand\'s strength is sapped by the swamp!'));
			assert.equal(palossand.hp, palossand.maxhp - Math.floor(palossand.maxhp / 16));
		});

		it('should change Mud Shot, Struggle Bug, String Shot, Attack Order, Shelter, Roar and Gooey', () => {
			createBattle(['Initial Field = Swamp Field'], [
				[{ species: 'Vespiquen', level: 1, moves: ['mudshot', 'strugglebug', 'stringshot', 'attackorder', 'bugbite'] }],
				[{ species: 'Goodra', ability: 'gooey', item: 'heavydutyboots', moves: ['shelter', 'sleeptalk', 'roar'] }],
			], { forceRandomChance: true });
			const vespiquen = battle.p1.active[0];
			const goodra = battle.p2.active[0];
			battle.makeChoices('move mudshot', 'move shelter');
			assert.statStage(goodra, 'spe', -2);
			assert.statStage(goodra, 'def', 3);
			goodra.clearBoosts();
			battle.makeChoices('move strugglebug', 'move sleeptalk');
			assert.statStage(goodra, 'spa', -2);
			goodra.clearBoosts();
			battle.makeChoices('move stringshot', 'move sleeptalk');
			assert.equal(sum(goodra), -3);
			assert(goodra.boosts.spe <= -2);
			goodra.clearBoosts();
			battle.makeChoices('move attackorder', 'move sleeptalk');
			assert.equal(sum(goodra), -1);
			battle.makeChoices('move bugbite', 'move sleeptalk');
			assert.statStage(vespiquen, 'spe', -2);
			battle.makeChoices('move bugbite', 'move roar');
			assert(messages().includes('What are ya doin\' in my swamp?!'));
		});

		it('should drop a random stat on draining and trapping, double Aqua Ring and keep Cramorant gulping', () => {
			createBattle(['Initial Field = Swamp Field'], [
				[{ species: 'Cramorant', ability: 'gulpmissile', moves: ['gigadrain', 'infestation', 'aquaring', 'surf'] }],
				[{ species: 'Blissey', item: 'heavydutyboots', moves: ['sleeptalk', 'spiderweb'] }],
			], { forceRandomChance: true });
			const cramorant = battle.p1.active[0];
			const blissey = battle.p2.active[0];
			battle.makeChoices('move gigadrain', 'move sleeptalk');
			assert.equal(sum(blissey), -1);
			blissey.clearBoosts();
			battle.makeChoices('move infestation', 'move sleeptalk');
			assert.equal(sum(blissey), -1);
			cramorant.hp = 1;
			battle.makeChoices('move aquaring', 'move spiderweb');
			assert.equal(cramorant.hp, 1 + 2 * Math.floor(cramorant.baseMaxhp / 16));
			assert.equal(sum(cramorant), -1);
			battle.makeChoices('move surf', 'move sleeptalk');
			assert.equal(cramorant.species.id, 'cramorantgulping');
			assert.equal(sum(cramorant), -2);
		});
	});

	describe('Dark Crystal Cavern', () => {
		it('should raise Dark and Ghost defenses and Prism Armor, and shield Shadow Shield from super effective hits', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Pichu', moves: ['tackle', 'shadowball'] }],
				[
					{ species: 'Umbreon', moves: ['sleeptalk'] }, { species: 'Necrozma', ability: 'prismarmor', moves: ['sleeptalk'] },
					{ species: 'Lunala', ability: 'shadowshield', moves: ['sleeptalk'] },
				],
			]);
			const def = record('ModifyDef');
			battle.makeChoices('move tackle', 'move sleeptalk');
			assert.equal(def[0], 1.5);
			battle.makeChoices('move tackle', 'switch 2');
			close(def[1], 1.33);
			battle.makeChoices('move tackle', 'switch 3');
			const lunala = battle.p2.active[0];
			lunala.hp = lunala.maxhp - 1;
			const damage = record('ModifyDamage');
			battle.makeChoices('move shadowball', 'move sleeptalk');
			assert.equal(damage[0], 0.75);
		});

		it('should boost listed moves with messages, give Tera Starstorm Dark and make Dark Void hit', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Pichu', level: 5, moves: ['shadowball', 'prismaticlaser', 'terastarstorm', 'darkvoid'] }],
				[{ species: 'Cresselia', moves: ['sleeptalk'] }],
			]);
			const basePower = record('BasePower');
			const accuracy = record('ModifyMove', move => move.id === 'darkvoid' && move.accuracy);
			battle.makeChoices('move shadowball', 'move sleeptalk');
			full(battle.p2.active[0]);
			battle.makeChoices('move terastarstorm', 'move sleeptalk');
			assert(battle.log.includes('|-supereffective|p2a: Cresselia|1'));
			full(battle.p2.active[0]);
			battle.makeChoices('move darkvoid', 'move sleeptalk');
			assert.deepEqual(accuracy.filter(Boolean), [100]);
			battle.makeChoices('move prismaticlaser', 'move sleeptalk');
			assert.deepEqual(basePower, [1.5, 1.5, 2]);
			assert.deepEqual(messages().slice(-3), [
				'The darkness strengthened the attack!', 'The crystals\' light strengthened the attack!', 'The crystal split the attack!',
			]);
		});

		it('should change healing, Flash, Aurora Veil and Solar Beam', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Cresselia', moves: ['moonlight', 'synthesis', 'flash', 'auroraveil'] }],
				[{ species: 'Venusaur', moves: ['solarbeam', 'sunnyday'] }],
			]);
			const cresselia = battle.p1.active[0];
			cresselia.hp = 1;
			battle.makeChoices('move moonlight', 'move solarbeam');
			assert.equal(cresselia.hp, 1 + battle.modify(cresselia.maxhp, 0.75));
			assert(!battle.log.some(line => line.startsWith('|-prepare|')));
			assert(battle.log.includes('|-fail|p2a: Venusaur'));
			cresselia.hp = 1;
			battle.makeChoices('move synthesis', 'move solarbeam');
			assert.equal(cresselia.hp, 1 + battle.modify(cresselia.maxhp, 0.25));
			battle.makeChoices('move flash', 'move solarbeam');
			assert.statStage(battle.p2.active[0], 'accuracy', -2);
			battle.makeChoices('move auroraveil', 'move sunnyday');
			assert(battle.p1.sideConditions.auroraveil);
		});

		it('should light up into a Crystal Cavern while the sun lasts', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Mew', moves: ['sunnyday', 'softboiled'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move sunnyday', 'move softboiled');
			assert.deepEqual(fields(), ['crystalcavern']);
			assert(messages().includes('The sun lit up the crystal cavern!'));
			for (let turn = 2; turn <= 4; turn++) {
				battle.makeChoices('move softboiled', 'move softboiled');
				assert.deepEqual(fields(), ['crystalcavern']);
			}
			battle.makeChoices('move softboiled', 'move softboiled');
			assert(!battle.field.weather);
			assert.deepEqual(fields(), ['darkcrystalcavern']);
			assert(messages().includes('The terrain returned to normal.'));
		});

		it('should keep the Crystal Cavern roll for the whole battle', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Mew', moves: ['sunnyday', 'rockthrow', 'softboiled'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			], { forceRandomChance: true });
			const types = record('ModifyMove', move => move.rolledType);
			battle.makeChoices('move sunnyday', 'move softboiled');
			battle.makeChoices('move rockthrow', 'move softboiled');
			for (let turn = 3; turn <= 5; turn++) battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), ['darkcrystalcavern']);
			battle.makeChoices('move sunnyday', 'move softboiled');
			battle.makeChoices('move rockthrow', 'move softboiled');
			assert.deepEqual(types.filter(Boolean), ['Fire', 'Water']);
		});

		it('should shatter into a Cave on Earthquake, boosting it 1.3x', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Pichu', moves: ['earthquake'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const damage = record('ModifyDamage');
			battle.makeChoices('move earthquake', 'move softboiled');
			close(damage[0], 1.3);
			assert.deepEqual(fields(), ['cave']);
			assert(messages().includes('The dark crystals were shattered!'));
		});

		it('should shatter even when Earthquake is protected against, as the game changes fields after any executed move', () => {
			createBattle(['Initial Field = Dark Crystal Cavern'], [
				[{ species: 'Pichu', moves: ['earthquake'] }],
				[{ species: 'Blissey', moves: ['protect'] }],
			]);
			battle.makeChoices('move earthquake', 'move protect');
			assert(battle.log.includes('|-activate|p2a: Blissey|move: Protect'));
			assert.deepEqual(fields(), ['cave']);
		});

		it('should give Crystal Cavern\'s Secret Power a burn, freeze, sleep or confusion', () => {
			createBattle(['Initial Field = Crystal Cavern'], [
				[{ species: 'Pichu', level: 5, moves: ['secretpower'] }],
				[{ species: 'Blissey', moves: ['softboiled'] }],
			]);
			const blissey = battle.p2.active[0];
			for (let turn = 0; turn < 20 && !blissey.status && !blissey.volatiles['confusion']; turn++) {
				battle.makeChoices('move secretpower', 'move softboiled');
			}
			assert(['brn', 'frz', 'slp'].includes(blissey.status) || blissey.volatiles['confusion']);
		});
	});

	describe('Rainbow Field', () => {
		it('should appear when sun and rain swap, last as long as the weather and end with its own message', () => {
			createBattle([], [
				[{ species: 'Blissey', moves: ['sunnyday', 'raindance', 'softboiled'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move sunnyday', 'move softboiled');
			assert.deepEqual(fields(), []);
			battle.makeChoices('move raindance', 'move softboiled');
			assert(messages().includes('The weather created a rainbow!'));
			assert.deepEqual(fields(), ['rainbowfield']);
			assert.equal(battle.field.pseudoWeather['rainbowfield'].temp, 4);
			battle.makeChoices('move sunnyday', 'move softboiled');
			assert(messages().includes('The weather refreshed the rainbow!'));
			for (let turn = 4; turn <= 6; turn++) battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), ['rainbowfield']);
			battle.makeChoices('move softboiled', 'move softboiled');
			assert.deepEqual(fields(), []);
			assert(messages().includes('The rainbow disappeared.'));
		});

		it('should be an overlay over another field, and as a permanent field not refresh and break in a sandstorm', () => {
			createBattle(['Initial Field = Mountain'], [
				[{ species: 'Blissey', moves: ['sunnyday', 'raindance', 'sandstorm'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move sunnyday', 'move softboiled');
			battle.makeChoices('move raindance', 'move softboiled');
			assert.deepEqual(fields(), ['mountain']);
			assert(battle.field.pseudoWeather['rainbowoverlay']);
			battle.makeChoices('move sandstorm', 'move softboiled');
			assert(battle.field.pseudoWeather['rainbowoverlay']);
			battle.destroy();
			createBattle(['Initial Field = Rainbow Field'], [
				[{ species: 'Blissey', moves: ['sunnyday', 'raindance', 'sandstorm'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move sunnyday', 'move softboiled');
			battle.makeChoices('move raindance', 'move softboiled');
			assert(!messages().includes('The weather refreshed the rainbow!'));
			battle.makeChoices('move sandstorm', 'move softboiled');
			assert(messages().includes('The weather blocked out the rainbow!'));
			assert.deepEqual(fields(), []);
		});

		it('should double secondary chances, stacking with Serene Grace except on flinching moves', () => {
			const chances = (ability, item, move) => {
				createBattle(['Initial Field = Rainbow Field'], [
					[{ species: 'Togekiss', ability, item, moves: [move] }],
					[{ species: 'Blissey', moves: ['softboiled'] }],
				]);
				const seen = record('ModifyMove', used => used.secondaries?.map(secondary => secondary.chance));
				battle.makeChoices('move ' + move, 'move softboiled');
				battle.destroy();
				return seen[0];
			};
			assert.deepEqual(chances('hustle', '', 'secretpower'), [60]);
			assert.deepEqual(chances('hustle', '', 'airslash'), [60]);
			assert.deepEqual(chances('serenegrace', '', 'airslash'), [60]);
			assert.deepEqual(chances('serenegrace', '', 'flamethrower'), [40]);
			assert.deepEqual(chances('hustle', 'kingsrock', 'flamethrower'), [20, 20]);
			assert.deepEqual(chances('serenegrace', 'kingsrock', 'flamethrower'), [40, 20]);
			assert.deepEqual(chances('serenegrace', '', 'firefang'), [20, 20]);
			createBattle([], [[{ species: 'Blissey', moves: ['softboiled'] }], [{ species: 'Chansey', moves: ['softboiled'] }]]);
		});

		it('should give special Normal moves a random second type and 1.5x', () => {
			createBattle(['Initial Field = Rainbow Field'], [
				[{ species: 'Blissey', moves: ['hypervoice', 'bodyslam', 'flamethrower'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			const types = record('ModifyMove', move => move.rolledType);
			const power = record('BasePower');
			for (let turn = 0; turn < 6; turn++) battle.makeChoices('move hypervoice', 'move softboiled');
			battle.makeChoices('move bodyslam', 'move softboiled');
			battle.makeChoices('move flamethrower', 'move softboiled');
			assert.equal(types.filter(Boolean).length, 6);
			assert(types.slice(0, 12).filter(Boolean).every(type => !['Normal', 'Stellar'].includes(type)));
			assert(new Set(types.filter(Boolean)).size > 1);
			close(power[0], 1.5);
			close(power.at(-2), 1);
			assert(messages().includes('The rainbow energized the attack!'));
		});

		it('should heal sleepers, stop Nightmare and Bad Dreams, and boost Cloud Nine each turn', () => {
			createBattle(['Initial Field = Rainbow Field'], [
				[{ species: 'Darkrai', ability: 'baddreams', moves: ['nightmare', 'sleeptalk'] }],
				[{ species: 'Golduck', ability: 'cloudnine', moves: ['sleeptalk'] }],
			]);
			const golduck = battle.p2.active[0];
			golduck.setStatus('slp');
			golduck.statusState.time = 5;
			golduck.hp = 1;
			battle.makeChoices('move nightmare', 'move sleeptalk');
			assert(golduck.volatiles['nightmare']);
			assert.equal(golduck.hp, 1 + Math.floor(golduck.maxhp / 16));
			assert(messages().includes('Golduck recovered health in its peaceful sleep!'));
			assert.equal(Object.values(golduck.boosts).reduce((a, b) => a + b, 0), 1);
		});

		it('should change Wonder Skin, Marvel Scale, Soul-Heart, Pastel Veil and Prism Armor', () => {
			createBattle(['Initial Field = Rainbow Field'], [
				[
					{ species: 'Magearna', ability: 'soulheart', moves: ['thunderwave', 'sludgebomb', 'tackle'] },
					{ species: 'Pichu', moves: ['sleeptalk'] },
				],
				[
					{ species: 'Sigilyph', ability: 'wonderskin', moves: ['sleeptalk'] },
					{ species: 'Milotic', ability: 'marvelscale', moves: ['sleeptalk'] },
					{ species: 'Ponyta-Galar', ability: 'pastelveil', moves: ['sleeptalk'] },
				],
			], { exact: true });
			const magearna = battle.p1.active[0];
			battle.makeChoices('move thunderwave', 'move sleeptalk');
			assert.equal(battle.p2.active[0].status, '');
			battle.makeChoices('move tackle', 'switch 2');
			const def = record('ModifyDef');
			const damage = record('ModifyDamage');
			battle.makeChoices('move tackle', 'move sleeptalk');
			close(def[0], 1.5);
			battle.makeChoices('move tackle', 'switch 3');
			battle.p2.active[0].hp = 1;
			battle.makeChoices('move sludgebomb', 'move sleeptalk');
			close(damage.pop(), 0.5);
			assert.statStage(magearna, 'spa', 1);
			assert.statStage(magearna, 'spd', 1);
		});

		it('should change Meditate, Cosmic Power, Sonic Boom, Weather Ball, Solar Beam, Wish and Life Dew', () => {
			createBattle(['Initial Field = Rainbow Field'], [
				[{ species: 'Mew', moves: ['meditate', 'cosmicpower', 'sonicboom', 'weatherball', 'solarbeam', 'wish', 'lifedew'] }],
				[{ species: 'Goodra', moves: ['sleeptalk'] }],
			]);
			const mew = battle.p1.active[0];
			const goodra = battle.p2.active[0];
			const power = record('BasePower', basePower => basePower);
			battle.makeChoices('move meditate', 'move sleeptalk');
			battle.makeChoices('move cosmicpower', 'move sleeptalk');
			assert.statStage(mew, 'atk', 3);
			assert.statStage(mew, 'def', 2);
			assert.statStage(mew, 'spd', 2);
			battle.makeChoices('move sonicboom', 'move sleeptalk');
			assert.equal(goodra.hp, goodra.maxhp - 140);
			assert(messages().includes('It\'s a Sonic Rainboom!'));
			full(goodra);
			battle.makeChoices('move weatherball', 'move sleeptalk');
			assert.equal(power[0], 100);
			full(goodra);
			battle.makeChoices('move solarbeam', 'move sleeptalk');
			assert(!mew.volatiles['twoturnmove']);
			assert.equal(power.length, 2);
			mew.hp = 1;
			battle.makeChoices('move wish', 'move sleeptalk');
			battle.makeChoices('move meditate', 'move sleeptalk');
			assert.equal(mew.hp, 1 + Math.floor(mew.maxhp * 0.75));
			mew.hp = 1;
			battle.makeChoices('move lifedew', 'move sleeptalk');
			assert.equal(mew.hp, 1 + 2 * Math.round(mew.maxhp / 4));
		});
	});

	describe('Icy Field', () => {
		it('should melt into a Cave, or back to the water under the ice', () => {
			createBattle(['Initial Field = Icy Field'], [
				[{ species: 'Blissey', moves: ['heatwave'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move heatwave', 'move softboiled');
			assert(messages().includes('The ice melted away!'));
			assert.deepEqual(fields(), ['cave']);
			battle.destroy();
			createBattle(['Initial Field = Water Surface'], [
				[{ species: 'Blissey', moves: ['blizzard', 'heatwave'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move blizzard', 'move softboiled');
			assert.deepEqual(fields(), ['icyfield']);
			battle.makeChoices('move heatwave', 'move softboiled');
			assert.deepEqual(fields(), ['watersurface']);
		});

		it('should break into spikes on a quake, or reveal the water under the ice', () => {
			createBattle(['Initial Field = Icy Field'], [
				[{ species: 'Blissey', moves: ['bulldoze'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move bulldoze', 'move softboiled');
			assert(messages().includes('The quake broke up the ice into spiky pieces!'));
			assert.deepEqual(fields(), ['icyfield']);
			assert.equal(battle.p1.sideConditions['spikes'].layers, 1);
			assert.equal(battle.p2.sideConditions['spikes'].layers, 1);
			battle.destroy();
			createBattle(['Initial Field = Water Surface'], [
				[{ species: 'Blissey', moves: ['blizzard', 'bulldoze'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move blizzard', 'move softboiled');
			battle.makeChoices('move bulldoze', 'move softboiled');
			assert(messages().includes('The quake broke up the ice and revealed the water beneath!'));
			assert.deepEqual(fields(), ['watersurface']);
			assert(!battle.p1.sideConditions['spikes']);
		});

		it('should let Dive break the ice from underneath when there is water under it', () => {
			createBattle(['Initial Field = Murkwater Surface'], [
				[{ species: 'Blissey', moves: ['blizzard', 'dive'] }],
				[{ species: 'Chansey', moves: ['softboiled'] }],
			]);
			battle.makeChoices('move blizzard', 'move softboiled');
			assert.deepEqual(fields(), ['icyfield']);
			battle.makeChoices('move dive', 'move softboiled');
			assert(messages().includes('Blissey made a hole in the ice!'));
			assert.deepEqual(fields(), ['icyfield']);
			battle.makeChoices('move dive', 'move softboiled');
			assert(messages().includes('The ice was broken from underneath!'));
			assert.deepEqual(fields(), ['murkwatersurface']);
		});

		it('should give grounded users of contact priority moves and the listed moves momentum', () => {
			createBattle(['Initial Field = Icy Field'], [
				[{ species: 'Blissey', moves: ['quickattack', 'defensecurl', 'tackle', 'watershuriken'] }],
				[{ species: 'Pidgeot', moves: ['quickattack'] }],
			]);
			const blissey = battle.p1.active[0];
			battle.makeChoices('move quickattack', 'move quickattack');
			assert.statStage(blissey, 'spe', 1);
			assert.statStage(battle.p2.active[0], 'spe', 0);
			assert(messages().includes('Blissey gained momentum on the ice!'));
			battle.makeChoices('move defensecurl', 'move quickattack');
			assert.statStage(blissey, 'spe', 2);
			battle.makeChoices('move tackle', 'move quickattack');
			battle.makeChoices('move watershuriken', 'move quickattack');
			assert.statStage(blissey, 'spe', 2);
		});

		it('should halve burn damage, turn Liquid Voice to Ice, heal Ice Body and keep hail for 8 turns', () => {
			createBattle(['Initial Field = Icy Field'], [
				[{ species: 'Primarina', ability: 'liquidvoice', moves: ['hypervoice', 'hail'] }],
				[{ species: 'Glalie', ability: 'icebody', moves: ['sleeptalk'] }],
			]);
			const primarina = battle.p1.active[0];
			const glalie = battle.p2.active[0];
			const types = record('BasePower', (basePower, source, target, move) => move.type);
			primarina.setStatus('brn');
			battle.makeChoices('move hypervoice', 'move sleeptalk');
			assert.deepEqual(types, ['Ice']);
			assert.equal(primarina.hp, primarina.maxhp - Math.floor(primarina.maxhp / 32));
			glalie.hp = 1;
			battle.makeChoices('move hail', 'move sleeptalk');
			assert.equal(glalie.hp, 1 + 2 * Math.floor(glalie.maxhp / 16));
			assert.equal(battle.field.weatherState.duration, 7);
		});
	});

	describe('Dragon\'s Den', () => {
		it('should melt hail, block status for Amulet Coin holders and boost Magma Armor and Shell Armor on entry', () => {
			createBattle(['Initial Field = Dragon\'s Den'], [
				[{ species: 'Camerupt', ability: 'magmaarmor', item: 'amuletcoin', moves: ['hail', 'sleeptalk'] }],
				[{ species: 'Torkoal', ability: 'shellarmor', moves: ['toxic', 'flamethrower'] }],
			]);
			const camerupt = battle.p1.active[0];
			assert.statStage(camerupt, 'def', 1);
			assert.statStage(camerupt, 'spd', 1);
			assert.statStage(battle.p2.active[0], 'def', 1);
			battle.makeChoices('move hail', 'move toxic');
			assert(!battle.field.weather);
			assert(messages().includes('The hail is melting in the heat...'));
			assert.equal(camerupt.status, '');
			assert(messages().includes('The Amulet Coin prevents Camerupt from being inflicted with status on Dragon\'s Den!'));
			battle.makeChoices('move sleeptalk', 'move flamethrower');
			assert.fullHP(camerupt);
		});

		it('should boost Dragon defenses and Dragon\'s Maw, and remove Multiscale\'s Dragon weaknesses', () => {
			createBattle(['Initial Field = Dragon\'s Den'], [
				[{ species: 'Regidrago', ability: 'dragonsmaw', moves: ['dragonclaw', 'strength', 'bounce'] }],
				[{ species: 'Dragonite', ability: 'multiscale', moves: ['sleeptalk'] }],
			]);
			const dragonite = battle.p2.active[0];
			const atk = record('ModifyAtk');
			const def = record('ModifyDef');
			const types = record('BasePower', (basePower, source, target, move) => move.type);
			battle.makeChoices('move dragonclaw', 'move sleeptalk');
			close(atk[0], 2);
			close(def[0], 1.3);
			assert(!battle.log.some(line => line.startsWith('|-supereffective|')));
			battle.makeChoices('move strength', 'move sleeptalk');
			assert.equal(types[1], 'Rock');
			full(dragonite);
			battle.makeChoices('move bounce', 'move sleeptalk');
			assert(!battle.p1.active[0].volatiles['twoturnmove']);
			assert(dragonite.hp < dragonite.maxhp);
		});

		it('should boost Dragon Dance, Coil, Noble Roar, Clangorous Soul, Scale Shot, Dragon Cheer and Berserk', () => {
			createBattle(['Initial Field = Dragon\'s Den'], [
				[{ species: 'Kommo-o', level: 1, moves: ['dragondance', 'coil', 'nobleroar', 'clangoroussoul', 'scaleshot'] }],
				[{ species: 'Drampa', ability: 'berserk', moves: ['sleeptalk'] }],
			]);
			const kommoo = battle.p1.active[0];
			const drampa = battle.p2.active[0];
			battle.makeChoices('move dragondance', 'move sleeptalk');
			assert.statStage(kommoo, 'atk', 2);
			assert.statStage(kommoo, 'spe', 2);
			kommoo.clearBoosts();
			battle.makeChoices('move coil', 'move sleeptalk');
			assert.statStage(kommoo, 'accuracy', 2);
			kommoo.clearBoosts();
			battle.makeChoices('move nobleroar', 'move sleeptalk');
			assert.statStage(drampa, 'atk', -2);
			assert.statStage(drampa, 'spa', -2);
			drampa.clearBoosts();
			battle.makeChoices('move clangoroussoul', 'move sleeptalk');
			assert.statStage(kommoo, 'spd', 2);
			assert.equal(kommoo.hp, kommoo.maxhp - Math.floor(kommoo.maxhp / 2));
			battle.makeChoices('move clangoroussoul', 'move sleeptalk');
			assert.statStage(kommoo, 'spd', 2);
			kommoo.clearBoosts();
			drampa.hp = Math.floor(drampa.maxhp / 2) + 1;
			battle.makeChoices('move scaleshot', 'move sleeptalk');
			assert.statStage(kommoo, 'def', 0);
			assert.statStage(kommoo, 'spe', 1);
			assert.statStage(drampa, 'spa', 2);
			battle.destroy();
			createBattle(['Initial Field = Dragon\'s Den'], [
				[{ species: 'Kommo-o', moves: ['dragoncheer'] }, { species: 'Blissey', moves: ['pound'] }],
				[{ species: 'Chansey', moves: ['sleeptalk'] }, { species: 'Chansey', moves: ['sleeptalk'] }],
			], { gameType: 'doubles', exact: true });
			const crit = record('ModifyCritRatio', critRatio => critRatio);
			battle.makeChoices('move dragoncheer -2, move pound 1', 'move sleeptalk, move sleeptalk');
			assert.equal(crit.pop(), 3);
		});

		it('should always shed skin with a heal and stat changes, and strengthen Magma Storm\'s trap', () => {
			createBattle(['Initial Field = Dragon\'s Den'], [
				[{ species: 'Dragonair', ability: 'shedskin', moves: ['sleeptalk'] }],
				[{ species: 'Heatran', level: 1, moves: ['magmastorm', 'sleeptalk'] }],
			], { forceRandomChance: true });
			const dragonair = battle.p1.active[0];
			dragonair.setStatus('par');
			dragonair.hp = 1;
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(dragonair.status, '');
			assert(messages().includes('Dragonair\'s scaled sheen glimmers brightly!'));
			assert.equal(dragonair.hp, 1 + Math.floor(dragonair.maxhp / 4));
			assert.statStage(dragonair, 'spe', 1);
			assert.statStage(dragonair, 'spd', -1);
			full(dragonair);
			battle.makeChoices('move sleeptalk', 'move magmastorm');
			full(dragonair);
			const before = dragonair.hp;
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(before - dragonair.hp, Math.floor(dragonair.maxhp / 6));
		});
	});

	describe('Deep Earth', () => {
		it('should change Heavy Metal, Light Metal, Slow Start, Iron Ball and Magnet on entry', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[
					{ species: 'Aggron', ability: 'heavymetal', item: 'ironball', moves: ['sleeptalk'] },
					{ species: 'Regigigas', ability: 'slowstart', item: 'magnet', moves: ['sleeptalk'] },
				],
				[{ species: 'Scizor', ability: 'lightmetal', moves: ['sleeptalk'] }],
			]);
			const aggron = battle.p1.active[0];
			assert.statStage(aggron, 'def', 1);
			assert.statStage(aggron, 'spe', -3);
			assert.equal(aggron.getStat('spe', true), aggron.storedStats.spe);
			assert.statStage(battle.p2.active[0], 'spe', 1);
			battle.makeChoices('switch 2', 'move sleeptalk');
			const regigigas = battle.p1.active[0];
			assert.statStage(regigigas, 'atk', 1);
			assert.statStage(regigigas, 'spe', -6);
			assert.statStage(regigigas, 'evasion', -6);
			assert.statStage(regigigas, 'spa', 1);
			assert(messages().includes('Slow but powerful!'));
			assert.equal(regigigas.getStat('atk', true), regigigas.storedStats.atk);
		});

		it('should double weight, halve Ground moves against Ground types and scale power with priority', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[{ species: 'Zygarde', level: 1, moves: ['earthquake', 'extremespeed', 'coreenforcer', 'heavyslam'] }],
				[{ species: 'Sandslash', moves: ['sleeptalk'] }],
			]);
			const zygarde = battle.p1.active[0];
			const sandslash = battle.p2.active[0];
			assert.equal(zygarde.getWeight(), zygarde.weighthg * 2);
			const power = record('BasePower');
			battle.makeChoices('move earthquake', 'move sleeptalk');
			assert(battle.log.some(line => line.startsWith('|-resisted|')));
			close(power[0], 1);
			full(sandslash);
			battle.makeChoices('move extremespeed', 'move sleeptalk');
			close(power[1], 0.7);
			assert(messages().includes('The intense pull slowed the attack...'));
			full(sandslash);
			battle.makeChoices('move coreenforcer', 'move sleeptalk');
			close(power[2], 2 * 1.3);
			assert(messages().includes('Slow and heavy!'));
			full(sandslash);
			const heavy = record('BasePower', basePower => basePower);
			battle.makeChoices('move heavyslam', 'move sleeptalk');
			assert.equal(heavy[0], 120);
		});

		it('should make Gravity a move that halves HP and Topsy-Turvy a weight-based Ground attack', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[{ species: 'Malamar', moves: ['gravity', 'topsyturvy', 'swordsdance'] }],
				[{ species: 'Snorlax', moves: ['sleeptalk', 'curse'] }, { species: 'Umbreon', moves: ['sleeptalk'] }],
			]);
			const snorlax = battle.p2.active[0];
			battle.makeChoices('move gravity', 'move sleeptalk');
			assert.equal(snorlax.hp, snorlax.maxhp - Math.floor(snorlax.maxhp / 2));
			full(snorlax);
			const power = record('BasePower', (basePower, source, target, move) => [basePower, move.type, move.category]);
			battle.makeChoices('move swordsdance', 'move curse');
			battle.makeChoices('move topsyturvy', 'move sleeptalk');
			assert.deepEqual(power[0], [120, 'Ground', 'Physical']);
			assert.statStage(snorlax, 'atk', -1);
			assert.statStage(snorlax, 'spe', 1);
			battle.makeChoices('move swordsdance', 'switch 2');
			battle.makeChoices('move gravity', 'move sleeptalk');
			assert.fullHP(battle.p2.active[0]);
			assert.deepEqual(fields(), ['deepearth']);
			assert(battle.field.pseudoWeather['gravity']);
		});

		it('should let Magnet Rise raise Speed, and change Seismic Toss, Gyro Ball, Geomancy, Autotomize and Eerie Impulse', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[{ species: 'Mew', moves: ['magnetrise', 'seismictoss', 'gyroball', 'geomancy', 'autotomize', 'eerieimpulse'] }],
				[{ species: 'Blissey', ability: 'pressure', moves: ['sleeptalk'] }],
			]);
			const mew = battle.p1.active[0];
			const blissey = battle.p2.active[0];
			battle.makeChoices('move magnetrise', 'move sleeptalk');
			assert.statStage(mew, 'spe', 2);
			assert(!mew.volatiles['magnetrise']);
			assert(messages().includes('Mew uses electromagnetism to move faster!'));
			mew.clearBoosts();
			battle.makeChoices('move seismictoss', 'move sleeptalk');
			assert.equal(blissey.hp, blissey.maxhp - 75);
			assert.equal(mew.getMoveData('seismictoss').pp, mew.getMoveData('seismictoss').maxpp - 3);
			const power = record('BasePower', basePower => basePower);
			battle.makeChoices('move gyroball', 'move sleeptalk');
			assert.equal(power[0], 150);
			battle.makeChoices('move geomancy', 'move sleeptalk');
			assert.statStage(mew, 'spa', 2);
			mew.clearBoosts();
			battle.makeChoices('move autotomize', 'move sleeptalk');
			assert.statStage(mew, 'spe', 3);
			battle.makeChoices('move eerieimpulse', 'move sleeptalk');
			assert.statStage(blissey, 'spa', -3);
		});

		it('should boost every stat when Power Construct activates', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[{ species: 'Zygarde', ability: 'powerconstruct', moves: ['sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			const zygarde = battle.p1.active[0];
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.statStage(zygarde, 'atk', 0);
			zygarde.hp = Math.floor(zygarde.maxhp / 2);
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(zygarde.species.id, 'zygardecomplete');
			assert(messages().includes('The Core\'s energy empowered Zygarde!'));
			assert.statStage(zygarde, 'atk', 1);
			assert.statStage(zygarde, 'spe', 1);
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.statStage(zygarde, 'atk', 1);
		});

		it('should let Mold Breaker Ground moves hit the floating abilities', () => {
			createBattle(['Initial Field = Deep Earth'], [
				[{ species: 'Excadrill', ability: 'moldbreaker', moves: ['earthquake'] }],
				[{ species: 'Magnezone', ability: 'magnetpull', moves: ['sleeptalk'] }],
			]);
			assert(messages().includes('The strong magnetism causes Magnezone to float!'));
			battle.makeChoices('move earthquake', 'move sleeptalk');
			assert(battle.p2.active[0].hp < battle.p2.active[0].maxhp);
		});
	});

	describe('Fixed fields', () => {
		it('should stop terrains and pledge fields on Underwater', () => {
			createBattle(['Initial Field = Underwater'], [
				[{ species: 'Blastoise', moves: ['electricterrain', 'waterpledge', 'grasspledge'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move electricterrain', 'move sleeptalk');
			assert.equal(battle.field.terrain, '');
			battle.makeChoices('move waterpledge', 'move sleeptalk');
			battle.makeChoices('move grasspledge', 'move sleeptalk');
			assert.deepEqual(fields(), ['underwater']);
			assert(messages().includes('The terrain disappeared in the water!'));
		});
	});

	describe('Terrains', () => {
		it('should make a terrain the full field when no field is up, and an overlay otherwise', () => {
			createBattle([], [
				[{ species: 'Raichu', moves: ['electricterrain', 'sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move electricterrain', 'move sleeptalk');
			assert.deepEqual(fields(), ['electricterrainfield']);
			for (let i = 0; i < 4; i++) battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.deepEqual(fields(), []);
			assert.equal(battle.field.terrain, '');
			createBattle(['Initial Field = Forest Field'], [
				[{ species: 'Raichu', moves: ['electricterrain'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move electricterrain', 'move sleeptalk');
			assert.deepEqual(fields(), ['forestfield']);
			assert.equal(battle.field.terrain, 'electricterrain');
		});

		it('should run the overlay effects with the terrain, and let Ion Deluge make a 3-turn terrain', () => {
			createBattle(['Initial Field = Forest Field'], [
				[{ species: 'Raichu', moves: ['iondeluge', 'grassyterrain', 'sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move iondeluge', 'move sleeptalk');
			assert.equal(battle.field.terrain, 'electricterrain');
			assert(battle.field.pseudoWeather['electricterrainoverlay']);
			battle.makeChoices('move grassyterrain', 'move sleeptalk');
			assert(!battle.field.pseudoWeather['electricterrainoverlay']);
			assert(battle.field.pseudoWeather['grassyterrainoverlay']);
			battle.destroy();
			createBattle(['Initial Field = Forest Field'], [
				[{ species: 'Raichu', moves: ['iondeluge', 'sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move iondeluge', 'move sleeptalk');
			for (let i = 0; i < 2; i++) battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(battle.field.terrain, '');
			assert(!battle.field.pseudoWeather['electricterrainoverlay']);
		});

		it('should keep a terrain field\'s own terrain up and restore it after an overlay', () => {
			createBattle(['Initial Field = Electric Terrain Field'], [
				[{ species: 'Raichu', moves: ['grassyterrain', 'sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			assert.equal(battle.field.terrain, 'electricterrain');
			battle.makeChoices('move grassyterrain', 'move sleeptalk');
			assert.equal(battle.field.terrain, 'grassyterrain');
			for (let i = 0; i < 5; i++) battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(battle.field.terrain, 'electricterrain');
			assert.deepEqual(fields(), ['electricterrainfield']);
		});
	});

	describe('Sim hooks', () => {
		it('should let a field switch an ability off, even one that can\'t be suppressed', () => {
			createBattle(['Initial Field = Frozen Dimensional Field'], [
				[{ species: 'Camerupt', ability: 'magmaarmor', moves: ['sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			assert(!battle.p1.active[0].hasAbility('magmaarmor'));
			assert(battle.p1.active[0].trySetStatus('frz'));
			battle.destroy();
			createBattle(['Initial Field = Beach'], [
				[{ species: 'Darmanitan', ability: 'zenmode', moves: ['sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.equal(battle.p1.active[0].species.name, 'Darmanitan-Zen');
			assert.equal(battle.log.filter(line => line.startsWith('|-formechange|')).length, 1);
		});

		it('should revive at 3/4 HP on Blessed Field', () => {
			createBattle(['Initial Field = Blessed Field'], [
				[{ species: 'Pikachu', level: 1, moves: ['sleeptalk'] }, { species: 'Pawmot', moves: ['revivalblessing'] }],
				[{ species: 'Garchomp', moves: ['earthquake', 'sleeptalk'] }],
			]);
			battle.makeChoices('move sleeptalk', 'move earthquake');
			battle.choose('p1', 'switch 2');
			battle.makeChoices('move revivalblessing', 'move sleeptalk');
			battle.choose('p1', 'switch 2');
			const pikachu = battle.p1.pokemon.find(pokemon => pokemon.species.name === 'Pikachu');
			assert.equal(pikachu.hp, Math.floor(pikachu.maxhp * 3 / 4));
		});

		it('should short Electric Terrain Field out for Mud Sport\'s 5 turns', () => {
			createBattle(['Initial Field = Electric Terrain Field'], [
				[{ species: 'Swampert', moves: ['mudsport', 'sleeptalk'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			battle.makeChoices('move mudsport', 'move sleeptalk');
			assert.deepEqual(fields(), []);
			assert.equal(battle.field.terrain, '');
			for (let i = 0; i < 4; i++) battle.makeChoices('move sleeptalk', 'move sleeptalk');
			assert.deepEqual(fields(), ['electricterrainfield']);
			assert.equal(battle.field.terrain, 'electricterrain');
		});
	});

	describe('Staged fields', () => {
		it('should not repeat entry effects when the stage changes', () => {
			createBattle(['Initial Field = Concert Venue 1'], [
				[{ species: 'Exploud', ability: 'soundproof', moves: ['howl'] }],
				[{ species: 'Blissey', moves: ['sleeptalk'] }],
			]);
			assert.equal(battle.p1.active[0].boosts.def, 1);
			battle.makeChoices('move howl', 'move sleeptalk');
			assert.deepEqual(fields(), ['concertvenue2']);
			assert.equal(battle.p1.active[0].boosts.def, 1);
		});
	});
});
