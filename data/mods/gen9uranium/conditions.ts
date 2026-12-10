export const Conditions: import('../../../sim/dex-conditions').ModdedConditionDataTable = {
	dramsama: {
		name: 'Dramsama',
		onMega(relayVar, pokemon, source, effect) {
			if (!pokemon.illusion) return;
			this.singleEvent('End', this.dex.abilities.get('Illusion'), pokemon.abilityState, pokemon);
			this.add('-mega', pokemon, pokemon.species.baseSpecies, pokemon.species.requiredItem);
			return false;
		},
	},
	thunderstorm: {
		name: 'Thunderstorm',
		effectType: 'Weather',
		duration: 5,
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-weather', 'Thunderstorm', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-weather', 'Thunderstorm');
			}
		},
		onWeatherModifyDamage(damage, attacker, defender, move) {
			if (move.type === 'Electric') {
				this.debug('Thunderstorm electric boost');
				return this.chainModify(1.5);
			}
		},
		onModifyMove(move) {
			if (move.id === 'weatherball') move.basePower *= 2;
		},
		onBasePower(basePower, source, target, move) {
			if (['solarbeam', 'solarblade'].includes(move.id)) return this.chainModify(0.5);
		},
		onTryHeal(damage, target, source, effect) {
			if (['moonlight', 'morningsun', 'synthesis'].includes(effect.id)) return this.modify(target.maxhp, 0.25);
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			this.add('-weather', 'Thunderstorm', '[upkeep]');
			if (this.field.isWeather('thunderstorm')) this.eachEvent('Weather');
		},
		onWeather(target) {
			if (this.effectState.duration && this.effectState.duration % 2 === 0) {
				if (target.hasType('Electric') || target.hasAbility(['voltabsorb', 'motordrive'])) return;
				if (target.volatiles['dig'] || target.volatiles['dive']) return;
				const typeMod = this.clampIntRange(target.runEffectiveness(this.dex.getActiveMove('thunderstorm')), -6, 6);
				if (target.runImmunity('Electric')) this.damage(target.maxhp * 2 ** typeMod / 8);
			}
		},
		onFieldEnd() {
			this.add('-weather', 'none');
		},
	},
	fallout: {
		name: 'Fallout',
		effectType: 'Weather',
		duration: 5,
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-weather', 'Fallout', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-weather', 'Fallout');
			}
		},
		onSetWeather(target, source, weather) {
			if (!['desolateland', 'primordialsea', 'deltastream'].includes(weather.id)) return false;
		},
		onEffectivenessPriority: -1,
		onEffectiveness(typeMod, target, type, move) {
			if (move?.effectType === 'Move' && move.category !== 'Status' && type === 'Nuclear' && typeMod > 0) return 0;
		},
		onModifyMove(move) {
			if (move.id === 'weatherball') move.basePower *= 2;
		},
		onBasePower(basePower, source, target, move) {
			if (['solarbeam', 'solarblade'].includes(move.id)) return this.chainModify(0.5);
		},
		onTryHeal(damage, target, source, effect) {
			if (['moonlight', 'morningsun', 'synthesis'].includes(effect.id)) return this.modify(target.maxhp, 0.25);
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			this.add('-weather', 'Fallout', '[upkeep]');
			if (this.field.isWeather('fallout')) this.eachEvent('Weather');
		},
		onWeather(target) {
			if (this.effectState.duration && this.effectState.duration % 2 === 0) {
				if (target.hasAbility('chernobyl') || target.volatiles['dig'] || target.volatiles['dive']) return;
				const typeMod = this.clampIntRange(target.runEffectiveness(this.dex.getActiveMove('fallout')), -6, 6);
				this.damage(target.maxhp * 2 ** typeMod / 8);
			}
		},
		onFieldEnd() {
			this.add('-weather', 'none');
		},
	},
};
