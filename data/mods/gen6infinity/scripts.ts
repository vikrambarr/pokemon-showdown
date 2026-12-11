import { copyEngine, EFFECT_TABLES } from '../../../sim/dex-custom';
import { Scripts as Parent } from '../gen9infinity/scripts';

export const Scripts: ModdedBattleScriptsData = {
	inherit: 'gen6',
	gen: 6,
	engineRules: Parent.engineRules,
	init() {
		Parent.init!.call(this);
		copyEngine(this, 'gen9infinity', EFFECT_TABLES);
		this.data.Rulesets.infinitymod = this.mod('gen9infinity').data.Rulesets.infinitymod;
	},
};
