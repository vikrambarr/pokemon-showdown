import { Rulesets } from '../../pokeathlon-rulesets';

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	init() {
		Object.assign(this.data.Rulesets, Rulesets);
		this.data.Conditions.zoroark = this.mod('gen9insurgence').data.Conditions.zoroark;
		this.data.Abilities.illusion = this.mod('gen9insurgence').data.Abilities.illusion;
	},
};
