import { BattleActions } from '../../../sim/battle-actions';
import { Rulesets } from '../../pokeathlon-rulesets';

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	engineRules: ['Rejuvenation Fields', 'Rejuvenation Mega Mod'],
	engineSkips: ['statModify', 'calculatePP', 'Moves.pp', 'actions.canTerastallize'],
	init() {
		Object.assign(this.data.Rulesets, Rulesets);
	},
	pokemon: {
		getStatus(this: Pokemon) {
			if (this.species.id === 'suicune' && this.hasItem('suicunecrest')) return this.battle.dex.conditions.get('');
			return this.battle.dex.conditions.getByID(this.status);
		},
	} as ModdedBattlePokemon,
	actions: {
		canTerastallize(pokemon) {
			if (!['Ogerpon', 'Terapagos'].includes(pokemon.baseSpecies.baseSpecies)) return null;
			return BattleActions.prototype.canTerastallize.call(this, pokemon);
		},
	},
};
