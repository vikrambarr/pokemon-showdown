import { copyEngine, EFFECT_TABLES } from '../../../sim/dex-custom';
import { Scripts as Parent } from '../gen9insurgence/scripts';

export const Scripts: ModdedBattleScriptsData = {
	inherit: 'gen6',
	gen: 6,
	engineRules: Parent.engineRules,
	megaEeveeMoves: Parent.megaEeveeMoves,
	formeLinks: Parent.formeLinks,
	init() {
		Parent.init!.call(this);
		copyEngine(this, 'gen9insurgence', EFFECT_TABLES);
		this.data.Rulesets.insurgencemod = this.mod('gen9insurgence').data.Rulesets.insurgencemod;
	},
};
