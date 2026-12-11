export const Conditions: import('../../../sim/dex-conditions').ModdedConditionDataTable = {
	partiallytrapped: {
		inherit: true,
		durationCallback(target, source, effect) {
			if (effect?.id === 'greatbind') return source?.hasItem('gripclaw') ? 5 : 4;
			if (source?.hasItem('gripclaw')) return 8;
			return this.random(5, 7);
		},
	},
};
