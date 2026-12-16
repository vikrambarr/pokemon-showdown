import type { FieldEventMethods } from '../../../sim/dex-conditions';

declare module '../../../sim/dex-formats' {
	interface FormatData extends FieldEventMethods {
		onPseudoWeatherChangePriority?: number;
		onTerrainChangePriority?: number;
		onBreakField?: (this: Battle, source: Pokemon, target: null, effect?: Effect) => void;
	}
}

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	rejuvenationfields: {
		effectType: 'Rule',
		name: 'Rejuvenation Fields',
		desc: "Rejuvenation field effects: one field at a time, and a temporary field returns to the field it covered when it ends.",
		onBattleStart() {
			for (const side of this.sides) {
				const team = side.pokemon;
				team[team.length - 1].m.piece = 'queen';
				for (const pokemon of team.filter(ally => ally.hp).slice(0, side.active.length)) {
					pokemon.m.piece ||= 'pawn';
				}
				const king = [...team].sort((a, b) => +!!a.m.piece - +!!b.m.piece ||
					+(a.ability !== 'supremeoverlord') - +(b.ability !== 'supremeoverlord') ||
					+(a.item !== 'kingsrock') - +(b.item !== 'kingsrock') || a.maxhp - b.maxhp)[0];
				king.m.piece ||= 'king';
				for (const pokemon of team) {
					const stat = pokemon.getBestStat(true, true);
					pokemon.m.piece ||= ['atk', 'spa'].includes(stat) ? 'bishop' : ['def', 'spd'].includes(stat) ? 'rook' : 'knight';
				}
			}
		},
		onPseudoWeatherChangePriority: 1,
		onPseudoWeatherChange(target, source, status) {
			if (!status.mimicry) return;
			const state = this.field.pseudoWeather[status.id];
			if (this.effectState.temp) {
				state.temp = this.effectState.temp;
				this.effectState.temp = 0;
			}
			const old = this.field.pseudoWeather[this.effectState.field];
			if (this.effectState.blank) {
				this.effectState.blank = 0;
				if (!state.temp) this.effectState.backup = '';
			}
			if (old) {
				if (status.id === this.effectState.backup) {
					this.effectState.backup = '';
				} else if (!old.temp) {
					if (state.temp) this.effectState.backup = old.id;
				} else if (!old.permanentOnChange) {
					state.temp ||= old.temp;
				}
				this.add('-fieldend', this.dex.conditions.get(old.id).name, '[silent]');
				this.field.removePseudoWeather(old.id);
			}
			this.effectState.field = status.id;
			this.add('-fieldstart', status.name, '[silent]');
			if (status.id === 'rainbowfield' || status.fixedMessage) delete this.field.pseudoWeather['rainbowoverlay'];
			const terrain = old && this.dex.conditions.get(old.id).terrain;
			if (terrain && this.field.isTerrain(terrain) && !this.field.terrainState.duration) this.field.clearTerrain();
			if (status.terrain) {
				if (!this.field.terrain) this.field.setTerrain(status.terrain, source || this.sides[0].pokemon[0]);
				if (this.field.isTerrain(status.terrain)) this.field.terrainState.duration = 0;
			}
			if (old?.id.replace(/\d$/, '') !== status.id.replace(/\d$/, '')) {
				for (const pokemon of this.getAllActive()) this.singleEvent('Entry', status, state, pokemon);
			}
			for (const pokemon of this.getAllActive()) {
				if (status.seed !== pokemon.item || pokemon.ignoringItem() || !pokemon.useItem()) continue;
				if (status.seedBoosts) this.boost(status.seedBoosts, pokemon, pokemon, this.dex.items.get(status.seed));
				this.singleEvent('Seed', status, state, pokemon);
			}
			this.eachEvent('TerrainChange');
		},
		onSwitchInPriority: -2,
		onSwitchIn(pokemon) {
			const field = this.dex.conditions.get(this.effectState.field);
			this.singleEvent('Entry', field, this.field.pseudoWeather[field.id], pokemon);
			if (field.seed === pokemon.item && !pokemon.ignoringItem() && pokemon.useItem()) {
				if (field.seedBoosts) this.boost(field.seedBoosts, pokemon, pokemon, this.dex.items.get(field.seed));
				this.singleEvent('Seed', field, this.field.pseudoWeather[field.id], pokemon);
			}
			this.runEvent('TerrainChange', pokemon);
		},
		onTerrainChangePriority: 1,
		onTerrainChange(pokemon) {
			const field = this.dex.conditions.get(this.effectState.field);
			if (this.field.terrain && field.fixedMessage) {
				this.add('-message', field.fixedMessage);
				this.field.clearTerrain();
				return;
			}
			for (const id in this.field.pseudoWeather) {
				if (id.endsWith('overlay') && id !== `${this.field.terrain}overlay` &&
					(id !== 'rainbowoverlay' || (this.field.terrain && field.terrain !== this.field.terrain))) {
					this.field.removePseudoWeather(id);
				}
			}
			if (this.dex.conditions.get(`${this.field.terrain}overlay`).exists) {
				this.field.addPseudoWeather(`${this.field.terrain}overlay`, pokemon);
			}
			const state = this.field.pseudoWeather[field.id];
			if (this.field.terrain && !state && this.dex.conditions.get(`${this.field.terrain}field`).terrain) {
				this.effectState.temp = this.field.terrainState.duration;
				this.field.addPseudoWeather(`${this.field.terrain}field`, this.field.terrainState.source);
			}
			if (!this.field.terrain && field.terrain && state?.temp) {
				this.add('-message', field.endMessage || "The terrain returned to normal.");
				this.singleEvent('BreakField', this.effect, this.effectState, state.source);
				return;
			}
			if (!this.field.terrain && field.terrain && state) {
				this.field.setTerrain(field.terrain, state.source || pokemon);
				this.field.terrainState.duration = 0;
			}
			if (this.field.terrain || !field.mimicry || !pokemon.hasAbility('mimicry')) return;
			const type = this.singleEvent('Mimicry', field, this.field.pseudoWeather[field.id], pokemon, null, null, field.mimicry);
			if (pokemon.getTypes().join() !== type && pokemon.setType(type)) {
				this.add('-start', pokemon, 'typechange', type, '[from] ability: Mimicry');
			}
			return false;
		},
		onWeatherChange(pokemon) {
			const weather = this.field.weather.replace('desolateland', 'sunnyday').replace('primordialsea', 'raindance');
			const previous = this.effectState.weather;
			this.effectState.weather = weather;
			if (![weather + previous, previous + weather].includes('sunnydayraindance')) return;
			if (this.dex.conditions.get(this.effectState.field).fixedMessage) return;
			const state = this.field.pseudoWeather['rainbowfield'];
			const duration = this.field.weatherState.duration ||
				(this.field.weatherState.source?.hasItem(weather === 'sunnyday' ? 'heatrock' : 'damprock') ? 8 : 5);
			const overlay = this.field.pseudoWeather['rainbowoverlay'];
			if (overlay) {
				this.add('-message', "The weather refreshed the rainbow!");
				overlay.duration = Math.max(overlay.duration!, duration);
			} else if (!state && this.effectState.field) {
				this.add('-message', "The weather created a rainbow!");
				if (this.field.terrain !== this.dex.conditions.get(this.effectState.field).terrain) this.field.clearTerrain();
				this.field.addPseudoWeather('rainbowoverlay', pokemon);
				this.field.pseudoWeather['rainbowoverlay'].duration = duration;
			} else if (!state) {
				this.add('-message', "The weather created a rainbow!");
				this.effectState.temp = duration;
				this.field.addPseudoWeather('rainbowfield', pokemon);
			} else if (state.temp) {
				this.add('-message', "The weather refreshed the rainbow!");
				state.temp = Math.max(state.temp, duration);
			}
		},
		onBreakField(source, target, effect) {
			if (this.effectState.backup && !this.effectState.blank) {
				this.field.addPseudoWeather(this.effectState.backup, source, effect);
			} else {
				const field = this.dex.conditions.get(this.effectState.field);
				this.effectState.field = '';
				this.add('-fieldend', field.name, '[silent]');
				this.field.removePseudoWeather(field.id);
				if (field.terrain && this.field.isTerrain(field.terrain) && !this.field.terrainState.duration) {
					this.field.clearTerrain();
				}
				this.eachEvent('TerrainChange');
			}
		},
		onFieldResidualOrder: 27,
		onFieldResidualSubOrder: 6,
		onFieldResidual() {
			if (this.effectState.blank && !--this.effectState.blank) {
				const backup = this.dex.conditions.get(this.effectState.backup);
				this.effectState.backup = '';
				this.add('-message', backup.returnMessage || "The terrain returned to normal.");
				this.field.addPseudoWeather(backup, this.getAllActive()[0]);
				return;
			}
			const state = this.field.pseudoWeather[this.effectState.field];
			if (!state?.temp || --state.temp) return;
			this.add('-message', this.dex.conditions.get(state.id).endMessage ||
			this.dex.conditions.get(this.effectState.backup).returnMessage || "The terrain returned to normal.");
			this.singleEvent('BreakField', this.effect, this.effectState, state.source);
		},
		onTryMove(source, target, move) {
			const field = this.dex.conditions.get(this.effectState.field);
			let message;
			if (this.dex.countsAs('Moves', move.id, field.damageMods?.['0'] || [])) {
				message = Object.keys(field.moveMessages || {})
					.find(key => this.dex.countsAs('Moves', move.id, field.moveMessages![key]));
			} else if (field.typeBoosts?.['0']?.includes(move.type)) {
				message = Object.keys(field.typeMessages || {}).find(key => field.typeMessages![key].includes(move.type));
			} else {
				return;
			}
			if (message) this.add('-message', message);
			return null;
		},
		onBasePower(basePower, source, target, move) {
			const field = this.dex.conditions.get(this.effectState.field);
			if (field.weatherBlocksBoosts && this.field.effectiveWeather() && !this.field.isWeather('deltastream')) return;
			const multiplier = Object.keys(field.damageMods || {})
				.find(key => this.dex.countsAs('Moves', move.id, field.damageMods![key]));
			const flags = Object.keys(field.flagBoosts || {})
				.filter(key => field.flagBoosts![key].some(flag => move.flags[flag as keyof ActiveMove['flags']]));
			let boost = flags.length ? String(Math.max(...flags.map(Number))) :
				Object.keys(field.typeBoosts || {}).find(key => field.typeBoosts![key].includes(move.type));
			const condition = Object.keys(field.typeConditions || {}).find(key => field.typeConditions![key].includes(move.type));
			if (!flags.length && (this.dex.countsAs('Moves', move.id, field.typeExceptions?.[move.type] || []) ||
				(condition === 'grounded' && !source.isGrounded()) || (condition === 'targetGrounded' && !target.isGrounded()) ||
				(condition === 'special' && move.category !== 'Special') ||
				(condition === 'physical' && move.category !== 'Physical') ||
				(condition === 'noncontact' && this.checkMoveMakesContact(move, source, target)) ||
				(condition === 'nonGroundTarget' && target.hasType('Ground')))) {
				boost = undefined;
			}
			const messages = [
				...Object.keys(field.moveMessages || {})
					.filter(key => multiplier && this.dex.countsAs('Moves', move.id, field.moveMessages![key])),
				...flags.length ?
					Object.keys(field.flagMessages || {})
						.filter(key => field.flagMessages![key].some(flag => move.flags[flag as keyof ActiveMove['flags']])) :
					Object.keys(field.typeMessages || {}).filter(key => boost && field.typeMessages![key].includes(move.type)),
			];
			for (const message of messages) {
				if (!message.includes('{1}') && move.fieldMessages?.includes(message)) continue;
				(move.fieldMessages ||= []).push(message);
				this.add('-message', message.replace('{1}', target.name).replace('{2}', source.name));
			}
			if (multiplier) this.chainModify(Number(multiplier));
			if (boost) this.chainModify(Number(boost));
			const overlay = this.field.pseudoWeather['rainbowoverlay'] ? this.dex.conditions.get('rainbowfield').overlay :
				field.terrain === this.field.terrain ? undefined : this.dex.conditions.get(`${this.field.terrain}field`).overlay;
			if (!overlay) return;
			const overlayMultiplier = Object.keys(overlay.damageMods || {})
				.find(key => this.dex.countsAs('Moves', move.id, overlay.damageMods![key]));
			if (!overlayMultiplier) return;
			const overlayMessage = Object.keys(overlay.moveMessages || {})
				.find(key => this.dex.countsAs('Moves', move.id, overlay.moveMessages![key]));
			if (overlayMessage && !move.fieldMessages?.includes(overlayMessage)) {
				(move.fieldMessages ||= []).push(overlayMessage);
				this.add('-message', overlayMessage);
			}
			this.chainModify(Number(overlayMultiplier));
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.category === 'Status') return;
			const field = this.dex.conditions.get(this.effectState.field);
			const overlay = this.field.pseudoWeather['rainbowoverlay'] ? this.dex.conditions.get('rainbowfield').overlay :
				field.terrain === this.field.terrain ? undefined : this.dex.conditions.get(`${this.field.terrain}field`).overlay;
			let types = move.rolledType ? [move.rolledType] : Object.keys({ ...field.typeMods, ...overlay?.typeMods })
				.filter(key => this.dex.countsAs('Moves', move.id, [
					...field.typeMods?.[key] || [], ...overlay?.typeMods?.[key] || [],
				]));
			if (!types.length) {
				types = Object.keys(field.typeAddOns || {}).filter(key => field.typeAddOns![key].includes(move.type));
			}
			if (types.length) return types.reduce((sum, added) => sum + this.dex.getEffectiveness(added, type), typeMod);
		},
		onModifyMove(move) {
			const field = this.dex.conditions.get(this.effectState.field);
			const accuracy = Object.keys(field.accuracyMods || {})
				.find(key => this.dex.countsAs('Moves', move.id, field.accuracyMods![key]));
			if (accuracy) move.accuracy = Number(accuracy) || true;
			if (!this.field.isTerrain('')) return;
			if (field.mimicry && this.dex.countsAs('Moves', move.id, 'camouflage')) {
				move.onHit = function (target) {
					if (target.getTypes().join() === field.mimicry || !target.setType(field.mimicry!)) return false;
					this.add('-start', target, 'typechange', field.mimicry);
				};
			}
			if (field.naturePower && this.dex.countsAs('Moves', move.id, 'naturepower')) {
				move.onTryHit = function (target, pokemon) {
					this.actions.useMove(field.naturePower!, pokemon, { target });
					return null;
				};
			}
			if (field.secretPower && this.dex.countsAs('Moves', move.id, 'secretpower')) {
				move.secondaries = [this.dex.deepClone(field.secretPower)];
			}
		},
		onTryHit(target, source, move) {
			const field = this.dex.conditions.get(this.effectState.field);
			if (move.rolledType && !this.dex.getImmunity(move.rolledType, target)) {
				this.add('-immune', target);
				return null;
			}
			if (move.category !== 'Status' || target === source || !field.statusShields?.some(id => target.volatiles[id])) return;
			if (this.checkMoveBypassesProtect(move, source, target)) return;
			this.add('-activate', target, 'move: Protect');
			return this.NOT_FAIL;
		},
		onModifyDamage(damage, source, target, move) {
			const field = this.dex.conditions.get(this.effectState.field);
			const change = Object.keys(field.fieldChange || {})
				.find(key => this.dex.countsAs('Moves', move.id, field.fieldChange![key]));
			const state = this.field.pseudoWeather[field.id];
			if (!change || !this.singleEvent('FieldChange', field, state, source, target, move, change)) return;
			if (field.changeCounter?.[change]) {
				const increase = Object.keys(field.counterIncreases || {})
					.find(key => this.dex.countsAs('Moves', move.id, field.counterIncreases![key]));
				if ((state[change] || 0) + Number(increase || 0) < field.changeCounter[change]) return;
			}
			return this.chainModify(1.3);
		},
		onAfterMove(source, target, move) {
			const terrain = this.dex.countsAs('Moves', move.id, ['iondeluge', 'plasmafists']) ? 'electricterrain' :
				this.dex.countsAs('Moves', move.id, 'mist') ? 'mistyterrain' : '';
			if (terrain && !source.hasItem('everstone') && this.lastSuccessfulMoveThisTurn === move.id &&
				this.field.setTerrain(terrain, source, move)) {
				const temporary = this.field.pseudoWeather[`${terrain}field`];
				if (temporary?.temp) {
					temporary.temp = source.hasItem('amplifieldrock') ? 6 : 3;
				} else if (this.field.terrainState.duration) {
					this.field.terrainState.duration = source.hasItem('amplifieldrock') ? 6 : 3;
				}
			}
			const field = this.dex.conditions.get(this.effectState.field);
			if (field.gulpMissile && ['cramorantgulping', 'cramorantgorging'].includes(source.species.id) &&
				source.species.id !== field.gulpMissile && this.dex.countsAs('Moves', move.id, ['surf', 'dive'])) {
				source.formeChange(field.gulpMissile, move);
			}
			if (source.volatiles['twoturnmove'] && source.volatiles[move.id]) return;
			const change = Object.keys(field.fieldChange || {})
				.find(key => this.dex.countsAs('Moves', move.id, field.fieldChange![key]));
			if (!change) return;
			const state = this.field.pseudoWeather[field.id];
			if (field.changeCounter?.[change]) {
				const increase = Object.keys(field.counterIncreases || {})
					.find(key => this.dex.countsAs('Moves', move.id, field.counterIncreases![key]));
				state[change] = (state[change] || 0) + Number(increase || 0);
				if (state[change] < field.changeCounter[change]) {
					const counterMessage = Object.keys(field.counterMessages || {})
						.find(key => this.dex.countsAs('Moves', move.id, field.counterMessages![key]));
					if (counterMessage) this.add('-message', counterMessage);
					return;
				}
			}
			const destination = this.singleEvent('FieldChange', field, state, source, target, move, change);
			if (!destination) return;
			if (!state.temp && this.dex.countsAs('Moves', move.id, field.keepBackup || [])) this.effectState.backup = field.id;
			const message = Object.keys(field.changeMessage || {})
				.find(key => this.dex.countsAs('Moves', move.id, field.changeMessage![key]));
			if (message) this.add('-message', message);
			if (destination !== 'none') {
				this.field.addPseudoWeather(destination, source, move);
			} else {
				this.singleEvent('BreakField', this.effect, this.effectState, source, null, move);
			}
		},
		onAfterMoveSecondarySelf(source, target, move) {
			const conversion = ['conversion', 'conversion2'].find(id => this.dex.countsAs('Moves', move.id, id));
			const glitch = this.field.pseudoWeather['glitchfield'];
			if (conversion && !source.hasItem('everstone') && (!glitch || glitch.temp) &&
				!this.dex.conditions.get(this.effectState.field).fixedMessage) {
				const last = this.effectState.conversion;
				this.effectState.conversion = conversion;
				if (!last || last === conversion) {
					this.add('-message', "Some rogue data remains...");
				} else {
					this.add('-message', "TH~ R0GUE DAa/ta cor$upt?@####");
					if (glitch) {
						glitch.temp = Math.max(glitch.temp, source.hasItem('amplifieldrock') ? 8 : 5);
					} else {
						this.effectState.temp = source.hasItem('amplifieldrock') ? 8 : 5;
						this.field.addPseudoWeather('glitchfield', source, move);
					}
				}
			}
			const pledge = ['firepledge', 'grasspledge', 'waterpledge'].find(id => this.dex.countsAs('Moves', move.id, id));
			if (!pledge) return;
			const previous = this.effectState.pledge;
			this.effectState.pledge = pledge;
			if (!previous || previous === pledge) {
				this.add('-message', `The ${this.dex.moves.get(pledge).name} lingers in the air...`);
				return;
			}
			const fixed = this.dex.conditions.get(this.effectState.field).fixedMessage;
			if (fixed) {
				this.add('-message', fixed);
				return;
			}
			const pair = [previous, pledge];
			const change = !pair.includes('firepledge') ? 'swampfield' :
				!pair.includes('grasspledge') ? 'rainbowfield' : 'volcanicfield';
			const duration = source.hasItem('amplifieldrock') ? 7 : 4;
			const state = this.field.pseudoWeather[change];
			if (!state) {
				this.add('-message', {
					swampfield: "The pledges combined and formed a swamp!",
					rainbowfield: "The pledges combined to form a rainbow!",
					volcanicfield: "The pledges combined and set the field ablaze!",
				}[change]);
				this.effectState.temp = duration;
				this.field.addPseudoWeather(change, source, move);
			} else if (!state.temp) {
				this.add('-message', "The pledges combined!");
			} else {
				this.add('-message', {
					swampfield: "The pledges combined and reinforced the swamp!",
					rainbowfield: "The pledges combined to refresh the rainbow!",
					volcanicfield: "The pledges combined and fanned the flames!",
				}[change]);
				state.temp = Math.max(state.temp, duration);
			}
		},
	},
	rejuvenationmegamod: {
		effectType: 'Rule',
		name: 'Rejuvenation Mega Mod',
		desc: "Mega Evolution and Terastallization share one use per battle.",
		onAfterMega(pokemon) {
			for (const ally of pokemon.side.pokemon) ally.canTerastallize = null;
		},
		onAfterTerastallization(pokemon) {
			for (const ally of pokemon.side.pokemon) ally.canMegaEvo = null;
		},
	},
	randomterrain: {
		effectType: 'Rule',
		name: 'Random Terrain',
		desc: "A random Rejuvenation field is set at the start of the battle.",
		onBattleStart() {
			if (this.ruleTable.valueRules.has('initialfield')) return;
			const fields = Object.keys(this.dex.data.Conditions).map(id => this.dex.conditions.get(id))
				.filter(field => field.mimicry && !field.isNonstandard);
			const field = this.sample(fields);
			this.field.addPseudoWeather(field, null, this.dex.formats.get('randomterrain'));
			if (field.introMessage) this.add('-message', field.introMessage);
		},
	},
	initialfield: {
		effectType: 'Rule',
		name: 'Initial Field',
		desc: `Sets this Rejuvenation field at the start of the battle. Usage: Initial Field = [Field], e.g. "Initial Field = Chess Board"`,
		hasValue: true,
		onValidateRule(value) {
			const field = this.dex.conditions.get(value);
			if (!field.mimicry) throw new Error(`Unknown field "${value}"`);
			return field.name;
		},
		onBattleStart() {
			const field = this.dex.conditions.get(this.ruleTable.valueRules.get('initialfield'));
			this.field.addPseudoWeather(field, null, this.dex.formats.get('initialfield'));
			if (field.introMessage) this.add('-message', field.introMessage);
		},
	},
};
