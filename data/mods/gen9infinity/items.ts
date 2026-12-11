export const Items: import('../../../sim/dex-items').ModdedItemDataTable = {
	luckypunch: {
		inherit: true,
		onModifyCritRatio(critRatio, user) {
			if (user.baseSpecies.name.includes('Chansey')) {
				return critRatio + 2;
			}
		},
		itemUser: ["Chansey", "Chansey-Egho"],
	},
	longclub: {
		name: "Long Club",
		spritenum: -4,
		fling: {
			basePower: 150,
		},
		onModifyCritRatio(critRatio, user) {
			if (['Terathwack', 'Ogremon'].includes(user.baseSpecies.baseSpecies)) {
				return critRatio + 2;
			}
		},
		itemUser: ["Terathwack", "Ogremon"],
		gen: 6,
		shortDesc: "If held by a Terathwack or Ogremon, its critical hit ratio is raised by 2 stages.",
	},
	typelessplate: {
		name: "Typeless Plate",
		spritenum: 282,
		onPlate: '???',
		onBasePowerPriority: 15,
		onBasePower(basePower, user, target, move) {
			if (move.type === '???') {
				return this.chainModify([4915, 4096]);
			}
		},
		onTakeItem(item, pokemon, source) {
			if ((source?.baseSpecies.num === 493) || pokemon.baseSpecies.num === 493) {
				return false;
			}
			return true;
		},
		forcedForme: "Arceus-Typeless",
		shortDesc: "Holder's ???-type attacks have 1.2x power. Judgment is ??? type.",
		num: 301,
		gen: 4,
	},
	wok: {
		name: "Wok",
		spritenum: -5,
		itemUser: ["Ludicolo-Egho"],
		onSwitchInPriority: -1,
		onSwitchIn(pokemon) {
			if (pokemon.isActive && pokemon.baseSpecies.name === 'Ludicolo-Egho' && !pokemon.transformed) {
				pokemon.formeChange('Ludicolo-Egho-Mega', this.effect, true);
			}
		},
		onTakeItem(item, source) {
			if (source.baseSpecies.baseSpecies === 'Ludicolo-Egho') return false;
			return true;
		},
		shortDesc: "If held by a Ludicolo-Egho, this item allows it to Mega Evolve in battle.",
		num: 0,
		gen: 6,
	},
	digimushroom: {
		name: "Digi Mushroom",
		spritenum: 319,
		isBerry: true,
		naturalGift: {
			basePower: 60,
			type: "Fairy",
		},
		onUpdate(pokemon) {
			if (pokemon.hp <= pokemon.maxhp / 2) {
				pokemon.eatItem();
			}
		},
		onTryEatItem(item, pokemon) {
			if (!this.runEvent('TryHeal', pokemon, null, this.effect, 35)) return false;
		},
		onEat(pokemon) {
			this.heal(35);
		},
		shortDesc: "Restores 35 HP when at 1/2 max HP or less. Single use.",
		num: 0,
		gen: 6,
	},
	corrupteddata: {
		name: "Corrupted Data",
		spritenum: -5,
		itemUser: ["MissingNo."],
		onSwitchInPriority: -1,
		onSwitchIn(pokemon) {
			if (pokemon.isActive && pokemon.baseSpecies.name === 'MissingNo.' && !pokemon.transformed) {
				pokemon.formeChange('MissingNo.-Mega', this.effect, true);
			}
		},
		onTakeItem(item, source) {
			if (source.baseSpecies.baseSpecies === 'MissingNo.') return false;
			return true;
		},
		shortDesc: "If held by a MissingNo., this item allows it to Mega Evolve in battle.",
		num: 0,
		gen: 6,
	},
};
