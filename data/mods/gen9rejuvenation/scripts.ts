import { Rulesets } from '../../pokeathlon-rulesets';

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	engineRules: ['Rejuvenation Fields'],
	engineSkips: ['statModify', 'calculatePP', 'Moves.pp'],
	init() {
		Object.assign(this.data.Rulesets, Rulesets);
	},
};
