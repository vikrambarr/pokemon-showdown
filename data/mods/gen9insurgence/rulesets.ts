const megaEeveeMoves = [
	'fireblast', 'flareblitz', 'thunderbolt', 'voltswitch', 'hydropump', 'scald', 'foulplay', 'pursuit',
	'psychic', 'psyshock', 'leafblade', 'gigadrain', 'icebeam', 'blizzard', 'moonblast', 'dazzlinggleam',
];

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	insurgencemod: {
		effectType: 'Rule',
		name: 'Insurgence Mod',
		desc: "Eevee's evolutions can't keep the moves Eevee learns for Mega Eevee.",
		onValidateSet(set) {
			const species = this.dex.species.get(set.species);
			if (species.prevo !== 'Eevee') return;
			const learnset = this.dex.species.getLearnsetData(species.id).learnset || {};
			const problems = [];
			for (const moveName of set.moves) {
				const move = this.dex.moves.get(moveName);
				if (megaEeveeMoves.includes(move.id) && !learnset[move.id]) {
					problems.push(`${species.name} can't learn ${move.name}.`);
				}
			}
			return problems;
		},
	},
};
