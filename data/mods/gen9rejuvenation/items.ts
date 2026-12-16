export const Items: import('../../../sim/dex-items').ModdedItemDataTable = {
	blackprism: {
		name: "Black Prism",
		onTakeItem: false,
		desc: "Cannot be removed from its holder in battle.",
	},
	unknownmemory: {
		name: "Unknown Memory",
		onMemory: '???',
		onTakeItem(item, pokemon, source) {
			if ((source?.baseSpecies.num === 773) || pokemon.baseSpecies.num === 773) {
				return false;
			}
			return true;
		},
		forcedForme: "Silvally-Unknown",
		itemUser: ["Silvally-Unknown"],
		desc: "Changes Silvally and Multi-Attack to the ??? type.",
	},
	aevianampharoscrest: {
		name: "Aevian Ampharos Crest",
		onBasePower(basePower, source, target, move) {
			if (source.species.id !== 'ampharosaevian') return;
			if (move.id === source.moveSlots[0].id) {
				return this.chainModify(source.hasType(move.type) ? 1.2 : 1.5);
			}
		},
		onSourceModifyDamage(damage, source, target, move) {
			if (target.species.id !== 'ampharosaevian') return;
			if (target.getMoveHitData(move).typeMod > 0) {
				return this.chainModify(0.70);
			}
		},
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Ampharos-Aevian"],
		desc: "Aevian Ampharos's first move gains 20% power if it matches its type, 50% otherwise. Takes 30% less damage from super effective attacks.",
	},
	ariadoscrest: {
		name: "Ariados Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpePriority: 5,
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id === 'ariados') {
				return this.chainModify(1.5);
			}
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'ariados') return;
			if (target && target !== source) {
				if (target.boosts.spe < 0 || ['tox', 'psn'].includes(target.status)) {
					move.willCrit = true;
				}
			}
		},
		onTryBoost(boost, target, source) {
			if (target.species.id === 'ariados' && boost.spe && boost.spe < 0) delete boost.spe;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Ariados"],
		desc: "If held by an Ariados, x1.5 Speed. Speed cannot be lowered. Always lands critical hits against slowed or poisoned foes.",
	},
	bastiodoncrest: {
		name: "Bastiodon Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onDamagingHitOrder: 2,
		onDamagingHit(damage, target, source, move) {
			if (target.species.id !== 'bastiodon') return;
			if (source === target) return;
			const recoil = this.damage(damage / 2, source, target);
			if (recoil) this.heal(recoil, target);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Bastiodon"],
		desc: "If held by a Bastiodon, foe takes 50% recoil from hit, and user heals for the same value.",
	},
	beheeyemcrest: {
		name: "Beheeyem Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onDamagingHit(damage, target, source, move) {
			if (target.species.id !== 'beheeyem') return;
			if (source.volatiles['disable']) return;
			if (!move.isMax && !move.flags['futuremove'] && move.id !== 'struggle') {
				source.addVolatile('disable', this.effectState.target);
			}
		},
		onSourceModifyDamage(damage, source, target, move) {
			if (target.species.id !== 'beheeyem') return;
			if (!target.moveThisTurn) {
				return this.chainModify(0.67);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Beheeyem"],
		desc: "If held by a Beheeyem, takes x0.67 damage if it hasn't moved yet. Disables moves that hit the user.",
	},
	boltundcrest: {
		name: "Boltund Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBasePowerPriority: 19,
		onBasePower(basePower, attacker, defender, move) {
			if (attacker.species.id !== 'boltund') return;
			if (move.flags['bite'] && !defender.moveThisTurn) {
				return this.chainModify(1.5);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Boltund"],
		desc: "If held by a Boltund, x1.5 power to biting moves if user moves before foe.",
	},
	castformcrest: {
		name: "Castform Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.baseSpecies.baseSpecies !== 'Castform') return;
			const slot = pokemon.moveSlots.find(moveSlot => (
				['sunnyday', 'raindance', 'sandstorm', 'hail', 'snowscape'].includes(moveSlot.id)
			));
			if (slot && this.field.setWeather(this.dex.moves.get(slot.id).weather!, pokemon)) {
				this.field.weatherState.duration = 5;
			}
		},
		onUpdate(pokemon) {
			if (!pokemon.hp || pokemon.baseSpecies.baseSpecies !== 'Castform' || pokemon.transformed) return;
			if (pokemon.itemState.crestForme === pokemon.species.name) return;
			pokemon.itemState.crestForme = pokemon.species.name;
			const stats = { ...pokemon.species.baseStats };
			if (pokemon.species.name === 'Castform-Rainy') {
				stats.hp = 100;
				stats.def = stats.spd = 80;
			} else if (pokemon.species.name === 'Castform-Sunny') {
				stats.spa = 90;
				stats.spe = 100;
			} else if (pokemon.species.name === 'Castform-Snowy') {
				stats.spa = 100;
				stats.spe = 90;
			}
			const spread = this.spreadModify(stats, pokemon.set);
			for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) pokemon.storedStats[stat] = spread[stat];
			pokemon.hp = Math.max(1, Math.ceil(pokemon.hp * spread.hp / pokemon.maxhp));
			pokemon.baseMaxhp = pokemon.maxhp = spread.hp;
			this.add('-heal', pokemon, pokemon.getHealth, '[silent]');
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, pokemon) {
			if (pokemon.species.name === 'Castform-Sunny' && ['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) {
				return this.chainModify(1.5);
			}
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.species.name === 'Castform-Snowy' && this.field.isWeather(['hail', 'snowscape'])) {
				return this.chainModify(2);
			}
		},
		onWeather(target, source, effect) {
			if (target.species.name === 'Castform-Sunny' && ['sunnyday', 'desolateland'].includes(effect.id)) {
				this.damage(target.baseMaxhp / 8, target, target);
			} else if (target.species.name === 'Castform-Rainy' && ['raindance', 'primordialsea'].includes(effect.id)) {
				this.heal(target.baseMaxhp / 16);
			}
		},
		onImmunity(type, pokemon) {
			if (type === 'hail' && pokemon.species.name === 'Castform-Snowy') return false;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Castform", "Castform-Rainy", "Castform-Sunny", "Castform-Snowy"],
		desc: "If held by a Castform, summons first known weather move, changes form based on weather.",
	},
	cherrimcrest: {
		name: "Cherrim Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onUpdate(pokemon) {
			if (pokemon.species.id === 'cherrim' && pokemon.hasAbility('flowergift') && !pokemon.transformed) {
				pokemon.formeChange('Cherrim-Sunshine', this.effect, false, '0', '[msg]');
			}
		},
		onAllyModifyAtkPriority: 3,
		onAllyModifyAtk(atk, pokemon) {
			const holder = this.effectState.target;
			if (holder.species.baseSpecies !== 'Cherrim' || !holder.hasAbility('flowergift')) return;
			if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) return this.chainModify(1.5);
		},
		onAllyModifySpDPriority: 4,
		onAllyModifySpD(spd, pokemon) {
			const holder = this.effectState.target;
			if (holder.species.baseSpecies !== 'Cherrim' || !holder.hasAbility('flowergift')) return;
			if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) return this.chainModify(1.5);
		},
		onAllyModifySpA(spa, pokemon) {
			if (this.effectState.target.species.baseSpecies === 'Cherrim') return this.chainModify(1.5);
		},
		onAllyModifyDef(def, pokemon) {
			if (this.effectState.target.species.baseSpecies === 'Cherrim') return this.chainModify(1.5);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Cherrim", "Cherrim-Sunshine"],
		desc: "Cherrim's Flower Gift is always active and also boosts Defense and Sp. Atk.",
	},
	cinccinocrest: {
		name: "Cinccino Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMovePriority: 1,
		onModifyMove(move, pokemon, target) {
			if (pokemon.species.id !== 'cinccino') return;
			if (move.multihit || move.category === 'Status' || move.isZ || move.ohko || move.flags.charge || [
				'finalgambit', 'explosion', 'selfdestruct', 'rollout', 'iceball', 'uproar', 'fling', 'endeavor', 'beatup',
			].includes(move.id)) return;
			if (move.target === 'allAdjacent' && pokemon.adjacentAllies().length) return;
			if (['allAdjacent', 'allAdjacentFoes'].includes(move.target) && pokemon.adjacentFoes().length > 1) return;
			move.multihit = pokemon.hasAbility('skilllink') ? 5 : this.sample([2, 2, 3, 3, 4, 5]);
		},
		onBasePowerPriority: 31,
		onBasePower(basePower, pokemon, target, move) {
			if (pokemon.species.id !== 'cinccino') return;
			if (move.multihit && !this.dex.moves.get(move.id).multihit) return this.chainModify(0.4);
		},
		onSourceModifySecondaries(secondaries, target, source, move) {
			if (source.species.id === 'cinccino' && !this.dex.moves.get(move.id).multihit && move.hit > 2) return [];
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Cinccino"],
		desc: "If held by a Cinccino, turns single-hit attacks into multihit at 40% BP.",
	},
	claydolcrest: {
		name: "Claydol Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id === 'claydol') pokemon.storedStats.spa = pokemon.storedStats.def;
		},
		onBasePower(basePower, pokemon, target, move) {
			if (pokemon.species.id !== 'claydol') return;
			if ([
				'signalbeam', 'chargebeam', 'solarbeam', 'icebeam', 'aurorabeam', 'hyperbeam', 'psybeam', 'flashcannon',
				'bubblebeam', 'fleurcannon', 'moongeistbeam', 'dynamaxcannon', 'eternabeam', 'steelbeam', 'meteorbeam',
			].includes(move.id)) {
				return this.chainModify(1.5);
			}
		},
		onChargeMove(pokemon, target, move) {
			if (pokemon.species.id === 'claydol' && ['solarbeam', 'meteorbeam'].includes(move.id)) return false;
		},
		onAfterMove(source, target, move) {
			if (source.species.id !== 'claydol') return;
			if (['hyperbeam', 'prismaticlaser', 'eternabeam'].includes(move.id)) source.removeVolatile('mustrecharge');
		},
		onModifyMovePriority: -1,
		onModifyMove(move, pokemon, target) {
			if (pokemon.species.id !== 'claydol') return;
			if (move.category !== 'Special') return;
			move.overrideOffensiveStat = 'def';
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Claydol"],
		desc: "If held by a Claydol, x1.5 to beam moves. Uses Def instead of Sp.Atk in damage calculations.",
	},
	cofagriguscrest: {
		name: "Cofagrigus Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id !== 'cofagrigus') return;
			return this.chainModify(1.2);
		},
		onModifyDefPriority: 5,
		onModifyDef(spd, pokemon) {
			if (pokemon.species.id !== 'cofagrigus') return;
			return this.chainModify(1.4);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Cofagrigus"],
		desc: "If held by a Cofagrigus, x1.4 Def and x1.2 Sp.Atk.",
	},
	crabominablecrest: {
		name: "Crabominable Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyDefPriority: 5,
		onModifyDef(def, pokemon) {
			if (pokemon.species.id !== 'crabominable') return;
			return this.chainModify(1.25);
		},
		onModifySpDPriority: 5,
		onModifySpD(spd, pokemon) {
			if (pokemon.species.id !== 'crabominable') return;
			return this.chainModify(1.25);
		},
		onDamagingHitOrder: 1,
		onDamagingHit(damage, target, source, move) {
			target.itemState.CrabominableCrest = true;
		},
		onBasePower(basePower, source, target, move) {
			if (source.species.id === 'crabominable' && source.itemState.CrabominableCrest) {
				return this.chainModify(1.5);
			}
		},
		onBeforeTurn(pokemon) {
			pokemon.itemState.CrabominableCrest = false;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Crabominable"],
		desc: "If held by a Crabominable, x1.25 Def and Sp.Def. x1.5 boost if hit by an attack before moving.",
	},
	cryogonalcrest: {
		name: "Cryogonal Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpDPriority: 5,
		onModifySpD(spd, pokemon) {
			if (pokemon.species.id !== 'cryogonal') return;
			return this.chainModify(1.2);
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, pokemon) {
			if (pokemon.species.id !== 'cryogonal') return;
			return atk + Math.floor(this.modify(pokemon.storedStats.spd, 1.2) / 10);
		},
		onModifyDefPriority: 5,
		onModifyDef(def, pokemon) {
			if (pokemon.species.id !== 'cryogonal') return;
			return def + Math.floor(this.modify(pokemon.storedStats.spd, 1.2) / 10);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id !== 'cryogonal') return;
			return spa + Math.floor(this.modify(pokemon.storedStats.spd, 1.2) / 10);
		},
		onModifySpePriority: 5,
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id !== 'cryogonal') return;
			return spe + Math.floor(this.modify(pokemon.storedStats.spd, 1.2) / 10);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Cryogonal"],
		desc: "If held by a Cryogonal, x1.2 Sp.Def, rest of stats are raised by 10% of Sp.Def.",
	},
	darmanitancrest: {
		name: "Darmanitan Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onUpdate(pokemon) {
			if (pokemon.species.id === 'darmanitan' && !pokemon.transformed) {
				pokemon.formeChange('Darmanitan-Zen', this.effect);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Darmanitan", "Darmanitan-Zen"],
		desc: "If held by a Darmanitan, forces it into Zen Mode.",
	},
	dedennecrest: {
		name: "Dedenne Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id === 'dedenne') pokemon.storedStats.atk = pokemon.storedStats.spa = pokemon.storedStats.spe;
		},
		onModifyMovePriority: -1,
		onModifyMove(move, pokemon, target) {
			if (pokemon.species.id !== 'dedenne') return;
			if (move.category === 'Physical') {
				move.overrideOffensiveStat = 'spe';
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Dedenne"],
		desc: "If held by a Dedenne, uses Speed instead of Attack and Sp. Atk in damage calculation.",
	},
	delcattycrest: {
		name: "Delcatty Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id !== 'delcatty') return;
			for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
				let total = 0;
				for (const ally of pokemon.side.pokemon) {
					if (!ally.fainted && ally !== pokemon) total += ally.baseStoredStats[stat];
				}
				pokemon.storedStats[stat] = pokemon.baseStoredStats[stat] + Math.floor(total / 10);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Delcatty"],
		desc: "If held by a Delcatty, +10% of all unfainted allies' stats.",
	},
	druddigoncrest: {
		name: "Druddigon Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBasePowerPriority: 30,
		onBasePower(basePower, source, target, move) {
			if (source.species.id !== 'druddigon') return;
			if (['Dragon', 'Fire'].includes(move.type)) {
				return this.chainModify(1.3);
			}
		},
		onTryHit(target, source, move) {
			if (target.species.id !== 'druddigon') return;
			if (target !== source && move.type === 'Fire' && move.category !== 'Status' && !move.ignoreAbility) {
				if (!this.heal(target.baseMaxhp / 4)) {
					this.add('-immune', target, '[from] item: Druddigon Crest');
				}
				return null;
			}
		},
		onResidualOrder: 5,
		onResidual(pokemon) {
			if (pokemon.species.id === 'druddigon' && ['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) {
				this.heal(pokemon.baseMaxhp / 16);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Druddigon"],
		desc: "If held by a Druddigon, heals when hit by Fire-type attacks. x1.3 power to Dragon and Fire moves.",
	},
	dusknoircrest: {
		name: "Dusknoir Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'dusknoir') return;
			return this.chainModify(1.5);
		},
		onBasePowerPriority: 30,
		onBasePower(basePower, attacker, defender, move) {
			if (attacker.species.id !== 'dusknoir') return;
			if (basePower <= ([
				'factoryfield', 'concertvenue1', 'concertvenue2', 'concertvenue3', 'concertvenue4',
			].some(id => this.field.pseudoWeather[id]) ? 80 : 60)) {
				return this.chainModify(1.5);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Dusknoir"],
		desc: "If held by a Dusknoir, x1.5 attack, x1.5 power to moves of 60 BP or less, or 80 BP or less on Factory Field and Concert Venue.",
	},
	electrodecrest: {
		name: "Electrode Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onSourceModifyDef(def, target, source) {
			if (source.species.id === 'electrode') return this.chainModify(0.5);
		},
		onModifyDef(def, pokemon) {
			if (pokemon.species.id === 'electrode') return def + Math.floor(pokemon.storedStats.spe / 10);
		},
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id === 'electrode') return spa + Math.floor(pokemon.storedStats.spe / 10);
		},
		onModifySpD(spd, pokemon) {
			if (pokemon.species.id === 'electrode') return spd + Math.floor(pokemon.storedStats.spe / 10);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Electrode"],
		desc: "If held by an Electrode, halves the foe's Defense. Adds 10% of Speed to Def, Sp. Atk and Sp. Def.",
	},
	empoleoncrest: {
		name: "Empoleon Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'empoleon') return;
			if (move.type === 'Ice') {
				move.forceSTAB = true;
			}
		},
		onModifySpePriority: 5,
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id !== 'empoleon') return;
			if (this.field.isWeather(['hail', 'snowscape'])) {
				return this.chainModify(2);
			}
		},
		onImmunity(type, pokemon) {
			if (type === 'hail' && pokemon.species.id === 'empoleon') return false;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Empoleon"],
		desc: "If held by an Empoleon, gains Ice STAB. x2 speed in hail/snow and icy fields.",
	},
	fearowcrest: {
		name: "Fearow Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBasePowerPriority: 19,
		onBasePower(basePower, attacker, defender, move) {
			if (attacker.species.id !== 'fearow') return;
			if ([
				'hornattack', 'furyattack', 'poisonsting', 'twineedle', 'pinmissile', 'peck', 'drillpeck', 'megahorn',
				'poisonjab', 'needlearm', 'pluck', 'drillrun', 'hornleech', 'fellstinger', 'smartstrike', 'branchpoke',
				'falsesurrender', 'glaciallance', 'gildedarrow', 'gildedhelix',
			].includes(move.id)) {
				return this.chainModify(1.5);
			}
		},
		onModifyCritRatio(critRatio, source) {
			if (source.species.id !== 'fearow') return;
			return critRatio + 1;
		},
		onModifyMove(move, source) {
			if (source.species.id !== 'fearow') return;
			if (move.id !== 'furyattack') return;
			if (move.multihit && Array.isArray(move.multihit) && move.multihit.length) {
				move.multihit = move.multihit[1];
			}
			if (move.multiaccuracy) {
				delete move.multiaccuracy;
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Fearow"],
		desc: "If held by a Fearow, x1.5 to stabbing moves, +1 crit chance.",
	},
	furretcrest: {
		name: "Furret Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id === 'furret') this.actions.useMove('substitute', pokemon, { target: pokemon });
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Furret"],
		desc: "If held by a Furret, uses Substitute on switch-in.",
	},
	feraligatrcrest: {
		name: "Feraligatr Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBasePowerPriority: 19,
		onBasePower(basePower, attacker, defender, move) {
			if (attacker.species.id !== 'feraligatr') return;
			if (move.flags['bite']) {
				return this.chainModify(1.5);
			}
		},
		onModifyPriority(priority, pokemon, target, move) {
			if (pokemon.species.id !== 'feraligatr') return;
			if (pokemon.activeTurns <= 1 && move.category !== 'Status') return priority + 1;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Feraligatr"],
		desc: "Feraligatr's damaging moves gain +1 priority on its first turn. Biting moves have 1.5x power.",
	},
	glaceoncrest: {
		name: "Glaceon Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onEffectivenessPriority: 2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'glaceon') return;
			if (['Fighting', 'Rock'].includes(move.type)) return -1;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Glaceon"],
		desc: "If held by a Glaceon, resists Rock and Fighting-type moves.",
	},
	gothitellecrest: {
		name: "Gothitelle Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBeforeTurn(pokemon) {
			if (pokemon.species.id !== 'gothitelle') return;
			const action = this.queue.willMove(pokemon);
			if (!action || !['Dark', 'Psychic'].includes(action.move.type)) return;
			if (pokemon.getTypes().join() !== action.move.type && pokemon.setType(action.move.type)) {
				this.add('-start', pokemon, 'typechange', action.move.type, '[from] item: Gothitelle Crest');
			}
		},
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (pokemon.species.id === 'gothitelle' && pokemon.hasType('Dark') && move.totalDamage) {
				this.heal(move.totalDamage / 4, pokemon);
			}
		},
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			if (pokemon.species.id !== 'gothitelle') return;
			if (pokemon.hasType('Psychic')) this.heal(pokemon.baseMaxhp / 16);
		},
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id === 'gothitelle') return this.chainModify(1.25);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Gothitelle"],
		desc: "If held by a Gothitelle, swaps between Dark and Psychic-type depending on move used. Heals 1/16 max HP each turn while Psychic-type. 1.25x Sp. Atk.",
	},
	hypnocrest: {
		name: "Hypno Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpAPriority: 1,
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id !== 'hypno') return;
			return this.chainModify(1.5);
		},
		onSourceModifyAccuracyPriority: -2,
		onSourceModifyAccuracy(accuracy, target, source) {
			if (source.species.id !== 'hypno') return;
			if (typeof accuracy === 'number') {
				return this.chainModify(1.5);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Hypno"],
		desc: "If held by a Hypno, x1.5 Sp.Atk, x1.5 accuracy.",
	},
	infernapecrest: {
		name: "Infernape Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);

			if (pokemon.species.id !== 'infernape') return;
			pokemon.storedStats.def = pokemon.storedStats.atk;
			pokemon.storedStats.spd = pokemon.storedStats.spa;
		},
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			if (pokemon.species.id !== 'infernape') return;
			this.heal(pokemon.baseMaxhp / 16);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Infernape"],
		desc: "If held by an Infernape, recovers 1/16 Max HP at end of turn. Defense and Sp. Def match Attack and Sp. Atk, respectively.",
	},
	leafeoncrest: {
		name: "Leafeon Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onEffectivenessPriority: 2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'leafeon') return;
			if (['Fire', 'Flying'].includes(move.type)) return -1;
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id !== 'leafeon' || !pokemon.hasAbility('chlorophyll')) return;
			if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) return this.chainModify(2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Leafeon"],
		desc: "If held by a Leafeon, resists Fire and Flying-type moves.",
	},
	lediancrest: {
		name: "Ledian Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'ledian') return;
			if (move.flags.punch || move.id === 'stackingshot') {
				move.multihit = move.id === 'cometpunch' ? [8, 20] : 4;
			}
		},
		onSourceModifySecondaries(secondaries, target, source, move) {
			if (source.species.id === 'ledian' && (move.flags.punch || move.id === 'stackingshot') && move.hit > 2) return [];
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Ledian"],
		desc: "If held by a Ledian, punching moves hit 4 times in a row.",
	},
	luvdisccrest: {
		name: "Luvdisc Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBasePower(basePower, source, target, move) {
			if (source.species.id !== 'luvdisc') return;
			const power = Math.min(source.happiness, 250);
			return Array.isArray(this.dex.moves.get(move.id).multihit) ? Math.max(1, Math.floor(power / 5)) : Math.max(1, power);
		},
		onModifyMove(move, pokemon) {
			if (pokemon.species.id === 'luvdisc' && Array.isArray(move.multihit)) move.multihit = 5;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Luvdisc"],
		desc: "Luvdisc's moves use its friendship as base power, from 1 to 250. Moves with a variable number of hits always hit five times, each at one fifth of that power, rounded down (minimum 1).",
	},
	luxraycrest: {
		name: "Luxray Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'luxray') return;
			if (move.type === 'Dark') {
				move.forceSTAB = true;
			}
		},
		onEffectivenessPriority: -2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'luxray' || type !== target.getTypes()[0]) return;
			if (this.dex.getEffectiveness(move.type, 'Dark') < 0) return typeMod - 1;
		},
		onTryHit(target, source, move) {
			if (target.species.id !== 'luxray') return;
			if (target !== source && move.type === 'Psychic') {
				this.add('-immune', target, '[from] item: Luxray Crest');
				return null;
			}
		},
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			if (pokemon.species.id !== 'luxray') return;
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Electric';
				move.typeChangerBoosted = this.effect;
			}
		},
		onBasePowerPriority: 23,
		onBasePower(basePower, pokemon, target, move) {
			if (pokemon.species.id !== 'luxray') return;
			if (move.typeChangerBoosted === this.effect) return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Luxray"],
		desc: "If held by a Luxray, gains Galvanize effect, and Dark-type resistances and immunities.",
	},
	magcargocrest: {
		name: "Magcargo Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id !== 'magcargo') return;
			const stats = pokemon.storedStats;
			[stats.def, stats.spe] = [stats.spe, stats.def];
			pokemon.storedStats = stats;
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.id !== 'magcargo') return;
			return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Magcargo"],
		desc: "If held by a Magcargo, swaps Def. and Speed. x1.2 Sp.Atk.",
	},
	meganiumcrest: {
		name: "Meganium Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onAnyModifyDamage(damage, source, target, move) {
			if (this.effectState.target.species.id !== 'meganium') return;
			if (target === this.effectState.target || target.isAlly(this.effectState.target)) {
				this.debug('Meganium Crest weaken');
				return this.chainModify(0.80);
			}
		},
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			if (pokemon.species.id !== 'meganium') return;
			for (const ally of pokemon.side.active) {
				if (ally?.hp) this.heal(ally.baseMaxhp / (ally === pokemon ? 8 : 16), ally, pokemon);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Meganium"],
		desc: "If held by a Meganium, user's side takes x0.8 damage and recovers 1/16 max HP every turn.",
	},
	noctowlcrest: {
		name: "Noctowl Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onDamagingHit(damage, target, source, effect) {
			if (target.species.id !== 'noctowl') return;
			this.boost({ spd: 1 });
		},
		onModifyDefPriority: 5,
		onModifyDef(def, source, target, move) {
			if (source.species.id !== 'noctowl') return;
			return this.chainModify(1.3);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Noctowl"],
		desc: "If held by a Noctowl, raises user's Sp.Def when hit. x1.3 Def.",
	},
	oricoriocrest: {
		name: "Oricorio Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.baseSpecies !== 'Oricorio') return;
			return this.chainModify(1.25);
		},
		onModifySpe(spe, source) {
			if (source.species.baseSpecies !== 'Oricorio') return;
			return this.chainModify(1.25);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Oricorio", "Oricorio-Pom-Pom", "Oricorio-Pa'u", "Oricorio-Sensu"],
		desc: "If held by an Oricorio, x1.25 Sp.Atk and Speed.",
	},
	phionecrest: {
		name: "Phione Crest",
		onModifyDefPriority: 5,
		onModifyDef(def, source, target, move) {
			if (source.species.id !== 'phione') return;
			return this.chainModify(1.5);
		},
		onModifySpDPriority: 5,
		onModifySpD(spd, source, target, move) {
			if (source.species.id !== 'phione') return;
			return this.chainModify(1.5);
		},
		onStart(pokemon) {
			if (pokemon.species.id !== 'phione') return;
			this.add('-item', pokemon, pokemon.getItem().name);
			this.actions.useMove('aquaring', pokemon, { target: pokemon });
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Phione"],
		desc: "If held by a Phione, x1.5 Def and Sp.Def. Summons Aqua Ring on switch-in.",
	},
	probopasscrest: {
		name: "Probopass Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onAfterMoveSecondarySelf(source, target, move) {
			if (source.species.id !== 'probopass' || move.category === 'Status' || move.id === 'nosebombardment') return;
			for (let foe of move.hitTargets || []) {
				if (foe === source || !source.hp) continue;
				if (move.target === 'allAdjacent' && source.isAlly(foe)) {
					foe = source.side.foe.active[source.position] || source.foes()[0];
				}
				if (!foe?.hp) foe = foe?.allies()[0];
				if (foe) this.actions.useMove('nosebombardment', source, { target: foe });
			}
		},
		onAirborne(relayVar, pokemon) {
			if (pokemon.species.id !== 'probopass') return;
			if (this.field.pseudoWeather['gravity'] || pokemon.volatiles['ingrain'] || pokemon.volatiles['smackdown']) return;
			return true;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Probopass"],
		desc: "Probopass levitates and uses Nose Bombardment after a successful damaging move. Its mini-noses hit three times with a 20 BP special Steel, Rock, or Electric attack.",
	},
	rampardoscrest: {
		name: "Rampardos Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onDamagePriority: -40,
		onDamage(damage, target, source, effect) {
			if (target.species.id !== 'rampardos') return;
			if (effect.id === 'recoil') {
				if (!this.activeMove) return;
				if (this.activeMove.id !== 'struggle') return null;
			}
			if (!target.itemState.activated && damage >= target.hp && effect?.effectType === 'Move') {
				this.add("-activate", target, "item: Rampardos Crest");
				target.itemState.activated = true;
				return target.hp - 1;
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Rampardos"],
		desc: "If held by a Rampardos, survives at 1HP once per battle. Takes no recoil from recoil moves.",
	},
	relicanthcrest: {
		name: "Relicanth Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'relicanth') return;
			return this.chainModify(1.25);
		},
		onModifySpDPriority: 5,
		onModifySpD(spd, source) {
			if (source.species.id !== 'relicanth') return;
			return this.chainModify(1.35);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Relicanth"],
		desc: "If held by a Relicanth, x1.25 Atk, x1.35 Sp.Def.",
	},
	reunicluscrest: {
		name: "Reuniclus Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id !== 'reuniclus') return;
			pokemon.itemState.baseSpA = this.modify(pokemon.storedStats.spa, 1.25);
			pokemon.itemState.baseAtk = pokemon.storedStats.atk;
			pokemon.storedStats.spa = pokemon.itemState.baseSpA;
			const move = this.dex.moves.get(pokemon.moveSlots[0].id);
			if (move.category === 'Status') return;
			const physical = move.category === 'Physical';
			const type = physical ? 'Fighting' : 'Psychic';
			pokemon.storedStats.atk = physical ? pokemon.itemState.baseSpA : pokemon.itemState.baseAtk;
			pokemon.storedStats.spa = physical ? pokemon.itemState.baseAtk : pokemon.itemState.baseSpA;
			if (!pokemon.hasType(type) && pokemon.setType(type)) {
				this.add('-start', pokemon, 'typechange', type, '[from] item: Reuniclus Crest');
			}
		},
		onBeforeTurn(pokemon) {
			if (pokemon.species.id !== 'reuniclus') return;
			const action = this.queue.willMove(pokemon);
			if (!action) return;
			if (pokemon.transformed && !pokemon.itemState.baseSpA) {
				pokemon.itemState.baseSpA = this.modify(pokemon.storedStats.spa, 1.25);
				pokemon.itemState.baseAtk = pokemon.storedStats.atk;
			}
			const move = action.move;
			if (move.category === 'Status') return;
			const physical = move.category === 'Physical';
			const type = physical ? 'Fighting' : 'Psychic';
			pokemon.storedStats.atk = physical ? pokemon.itemState.baseSpA : pokemon.itemState.baseAtk;
			pokemon.storedStats.spa = physical ? pokemon.itemState.baseAtk : pokemon.itemState.baseSpA;
			if (!pokemon.hasType(type) && pokemon.setType(type)) {
				this.add('-start', pokemon, 'typechange', type, '[from] item: Reuniclus Crest');
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Reuniclus"],
		desc: "If held by a Reuniclus, swaps forms when using Physical or Special attacks.",
	},
	samurottcrest: {
		name: "Samurott Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'samurott') return;
			if (move.type === 'Fighting') {
				move.forceSTAB = true;
			}
			if (move.flags.slicing) {
				move.willCrit = true;
			}
		},
		onEffectivenessPriority: -2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'samurott' || type !== target.getTypes()[0]) return;
			if (this.dex.getEffectiveness(move.type, 'Fighting') < 0) return typeMod - 1;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Samurott"],
		desc: "If held by a Samurott, gains Fighting-type STAB and resistances. Slicing moves will always land a critical hit.",
	},
	sawsbuckcrest: {
		name: "Sawsbuck Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.baseSpecies !== 'Sawsbuck') return;
			switch (pokemon.species.name) {
			case 'Sawsbuck-Summer':
				pokemon.itemState.type = 'Fire';
				break;
			case 'Sawsbuck-Autumn':
				pokemon.itemState.type = 'Ground';
				break;
			case 'Sawsbuck-Winter':
				pokemon.itemState.type = 'Ice';
				break;
			default:
				pokemon.itemState.type = 'Water';
				break;
			}
			if (pokemon.setType([pokemon.itemState.type, 'Grass'])) {
				this.add('-start', pokemon, 'typechange', pokemon.getTypes().join('/'), '[from] item: Sawsbuck Crest');
			}
		},
		onBasePower(basePower, source, target, move) {
			if (source.species.baseSpecies !== 'Sawsbuck') return;
			if (move.typeChangerBoosted === this.effect) {
				return this.chainModify(1.2);
			}
		},
		onModifyType(move, pokemon) {
			if (pokemon.species.baseSpecies === 'Sawsbuck' && move.type === 'Normal' && pokemon.itemState.type) {
				move.type = pokemon.itemState.type;
				move.typeChangerBoosted = this.effect;
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Sawsbuck", "Sawsbuck-Summer", "Sawsbuck-Autumn", "Sawsbuck-Winter"],
		desc: "Sawsbuck's Normal type and Normal moves become Water, Fire, Ground or Ice by season. Converted moves gain 20% power.",
	},
	sevipercrest: {
		name: "Seviper Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id !== 'seviper') return;
			return this.chainModify(1.5);
		},
		onBasePower(basePower, source, target, move) {
			if (source.species.id !== 'seviper') return;
			const dmgMult = 1 + Math.floor(50 * target.hp / target.maxhp) / 100;
			return this.chainModify(dmgMult);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Seviper"],
		desc: "If held by a Seviper, x1.5 Speed, damage boosted by 1% for each 2% HP the foe has left.",
	},
	shiinoticcrest: {
		name: "Shiinotic Crest",
		onStart(pokemon) {
			if (pokemon.species.id !== 'shiinotic') return;
			this.add('-item', pokemon, pokemon.getItem().name);
			for (const ally of pokemon.adjacentAllies()) ally.addVolatile('spotlight', pokemon);
		},
		onModifySpDPriority: 5,
		onModifySpD(spd, pokemon) {
			if (pokemon.species.id === 'shiinotic') return this.chainModify(1.3);
		},
		onTryHeal(amount, target, source, effect) {
			if (target.species.id !== 'shiinotic') return;
			if (['drain', 'leechseed', 'strengthsap', 'ingrain', 'aquaring'].includes(effect.id)) return this.chainModify(1.3);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Shiinotic"],
		desc: "Shiinotic gains 30% Sp. Def and drain recovery, drains statused foes and draws attacks to its ally on entry.",
	},
	simipourcrest: {
		name: "Simipour Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'simipour') return;
			if (move.type === 'Grass') {
				move.forceSTAB = true;
			}
		},
		onEffectivenessPriority: -2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'simipour' || type !== target.getTypes()[0]) return;
			if (this.dex.getEffectiveness(move.type, 'Grass') < 0) return typeMod - 1;
		},
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			if (pokemon.species.id !== 'simipour') return;
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Grass';
			}
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'simipour') return;
			return this.chainModify(1.2);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.id !== 'simipour') return;
			return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Simipour"],
		desc: "If held by a Simipour, gains Grass-type STAB and resistances, Atk. and Sp.Atk are x1.2.",
	},
	simisagecrest: {
		name: "Simisage Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'simisage') return;
			if (move.type === 'Fire') {
				move.forceSTAB = true;
			}
		},
		onEffectivenessPriority: -2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'simisage' || type !== target.getTypes()[0]) return;
			if (move.type === 'Ice' && this.field.pseudoWeather['glitchfield']) return;
			if (this.dex.getEffectiveness(move.type, 'Fire') < 0) return typeMod - 1;
		},
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			if (pokemon.species.id !== 'simisage') return;
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Fire';
			}
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'simisage') return;
			return this.chainModify(1.2);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.id !== 'simisage') return;
			return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Simisage"],
		desc: "If held by a Simisage, gains Fire-type STAB and resistances, Atk. and Sp.Atk are x1.2.",
	},
	simisearcrest: {
		name: "Simisear Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, source, target) {
			if (source.species.id !== 'simisear') return;
			if (move.type === 'Water') {
				move.forceSTAB = true;
			}
		},
		onEffectivenessPriority: -2,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'simisear' || type !== target.getTypes()[0]) return;
			if (move.type === 'Water' && this.field.pseudoWeather['underwater']) return;
			if (this.dex.getEffectiveness(move.type, 'Water') < 0) return typeMod - 1;
		},
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			if (pokemon.species.id !== 'simisear') return;
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball',
			];
			if (move.type === 'Normal' && !noModifyType.includes(move.id) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Water';
			}
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'simisear') return;
			return this.chainModify(1.2);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.id !== 'simisear') return;
			return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Simisear"],
		desc: "If held by a Simisear, gains Water-type STAB and resistances, Atk. and Sp.Atk are x1.2.",
	},
	skuntankcrest: {
		name: "Skuntank Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onTryHitPriority: 1,
		onTryHit(target, source, move) {
			if (target.species.id !== 'skuntank') return;
			if (target !== source && move.type === 'Ground') {
				if (!this.boost({ atk: 1, spa: 1 })) {
					this.add('-immune', target, '[from] item: Skuntank Crest');
				}
				return null;
			}
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'skuntank') return;
			return this.chainModify(1.2);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.id !== 'skuntank') return;
			return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Skuntank"],
		desc: "If held by a Skuntank, if hit by Ground-type move raises Atk by 1 stage. Immune to Ground-type attacks. x1.2 Atk and Sp.Atk.",
	},
	spiritombcrest: {
		name: "Spiritomb Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onBasePowerPriority: 21,
		onBasePower(basePower, attacker, defender, move) {
			if (attacker.species.id !== 'spiritomb') return;
			const fallen = attacker.side.pokemon.filter(ally => ally.fainted).length;
			this.debug('Spiritomb Crest boost');
			return this.chainModify(1 + fallen / 5);
		},
		onResidualOrder: 8,
		onResidual(pokemon) {
			if (pokemon.species.id !== 'spiritomb') return;
			this.heal(pokemon.baseMaxhp * pokemon.side.foe.pokemon.filter(foe => foe.fainted).length / 16);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Spiritomb"],
		desc: "If held by a Spiritomb, +20% power boost per fainted ally. Heals 1/20th per fainted foe.",
	},
	stantlercrest: {
		name: "Stantler Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyAtkPriority: 1,
		onModifyAtk(atk, pokemon) {
			if (!['stantler', 'wyrdeer'].includes(pokemon.species.id)) return;
			return this.chainModify(1.5);
		},
		onSourceModifyAccuracyPriority: -2,
		onSourceModifyAccuracy(accuracy, target, source) {
			if (!['stantler', 'wyrdeer'].includes(source.species.id)) return;
			if (typeof accuracy === 'number') {
				return this.chainModify(1.5);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Stantler", "Wyrdeer"],
		desc: "If held by a Stantler or Wyrdeer, x1.5 Atk and x1.5 accuracy.",
	},
	swalotcrest: {
		name: "Swalot Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id === 'swalot') pokemon.ateBerry = true;
		},
		onAfterMove(source, target, move) {
			if (source.species.id !== 'swalot') return;
			if (move.id === 'belch' && source.moveThisTurnResult) {
				if (!target?.hp) target = source.adjacentFoes()[0];
				if (target) this.actions.useMove('spitup', source, { target });
			}
			if (source.volatiles['stockpile']?.layers >= 3) return;
			if (['spitup', 'swallow', 'stockpile'].includes(move.id)) return;
			this.actions.useMove('stockpile', source, { target: source });
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Swalot"],
		desc: "Swalot gains a Stockpile after moving, except on Stockpile, Swallow or Spit Up. Belch is usable and followed by Spit Up.",
	},
	thievulcrest: {
		name: "Thievul Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);

			if (pokemon.species.id !== 'thievul') return;
			for (const target of pokemon.adjacentFoes()) {
				if (target.volatiles['substitute']) {
					this.add('-immune', target);
				} else {
					this.boost({ spa: -1 }, target, pokemon, null, true);
				}
			}
			this.boost({ spa: 1 }, pokemon);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Thievul"],
		desc: "If held by a Thievul, lowers foe(s) Sp.Atk by 1 stage. Raises user's Sp.Atk by 1 stage.",
	},
	torterracrest: {
		name: "Torterra Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onEffectivenessPriority: -1,
		onEffectiveness(typeMod, target, type, move) {
			if (target?.species.id !== 'torterra') return;
			if (typeMod) return -typeMod;
		},
		onAfterMoveSecondarySelfPriority: -1,
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (pokemon.species.id !== 'torterra') return;
			if (move.totalDamage && !pokemon.forceSwitchFlag) {
				this.heal(move.totalDamage / 8, pokemon);
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Torterra"],
		desc: "If held by a Torterra, inverts type resistances and weaknesses for itself, not immunities. Gains Shell Bell effect.",
	},
	typhlosioncrest: {
		name: "Typhlosion Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id === 'typhlosion') pokemon.storedStats.atk = pokemon.storedStats.spa;
		},
		onModifyMove(move, pokemon, target) {
			if (pokemon.species.id !== 'typhlosion') return;
			if (move.target === 'allAdjacent' && pokemon.adjacentAllies().length) return;
			if (['allAdjacent', 'allAdjacentFoes'].includes(move.target) && pokemon.adjacentFoes().length > 1) return;
			if (move.flags.contact && !move.multihit && !move.flags.charge && !move.isZ && move.category !== 'Status') {
				move.multihit = 2;
			}
		},
		onBasePower(basePower, pokemon, target, move) {
			if (pokemon.species.id !== 'typhlosion') return;
			if (move.flags.contact && move.hit === 2 && !this.dex.moves.get(move.id).multihit) return this.chainModify(0.3);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Typhlosion"],
		desc: "If held by a Typhlosion, uses Sp.Atk instead of Attack in damage calculation. Contact moves hit twice.",
	},
	vespiquencrest: {
		name: "Vespiquen Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id !== 'vespiquen') return;
			this.boost({ atk: 1, spa: 1 }, pokemon);
			pokemon.itemState.stance = 'attack';
		},
		onBeforeMove(source, target, move) {
			if (source.species.id !== 'vespiquen') return;
			if (move.category === 'Status' && source.itemState.stance === 'attack') {
				this.debug('Enter defense stance');
				this.boost({ def: 1, spd: 1, atk: -1, spa: -1 }, source);
				source.itemState.stance = 'defense';
			}
			if (move.category !== 'Status' && source.itemState.stance === 'defense') {
				this.debug('Enter attack stance from defense');
				this.boost({ def: -1, spd: -1, atk: 1, spa: 1 }, source);
				source.itemState.stance = 'attack';
			}
		},
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			if (pokemon.species.id !== 'vespiquen') return;
			if (pokemon.itemState.stance !== 'defense') return;
			this.heal(pokemon.baseMaxhp / 16);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Vespiquen"],
		desc: "Vespiquen switches to Defense Stance on status moves and Attack Stance on damaging moves. Attack Order traps the target.",
	},
	whiscashcrest: {
		name: "Whiscash Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onTryHitPriority: 1,
		onTryHit(target, source, move) {
			if (target.species.id !== 'whiscash') return;
			if (target !== source && move.type === 'Grass') {
				if (!this.boost({ atk: 1, spa: 1 })) {
					this.add('-immune', target, '[from] item: Whiscash Crest');
				}
				return null;
			}
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, source, target, move) {
			if (source.species.id !== 'whiscash') return;
			return this.chainModify(1.2);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, source, target, move) {
			if (source.species.id !== 'whiscash') return;
			return this.chainModify(1.2);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Whiscash"],
		desc: "If held by a Whiscash, +1 Atk when hit by Grass-type move. Immune to Grass-type moves. x1.2 Atk and Sp.Atk.",
	},
	zangoosecrest: {
		name: "Zangoose Crest",
		onStart(pokemon) {
			if (pokemon.species.id !== 'zangoose') return;
			this.add('-item', pokemon, pokemon.getItem().name);
			pokemon.setStatus('tox', pokemon, null, true);
		},
		onDamagePriority: 1,
		onDamage(damage, target, source, effect) {
			if (target.species.id !== 'zangoose') return;
			if (effect.id === 'psn' || effect.id === 'tox') {
				this.heal(target.baseMaxhp / 8);
				return false;
			}
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Zangoose"],
		desc: "If held by a Zangoose, poisons user and restores HP if user is poisoned.",
	},
	zoroarkcrest: {
		name: "Zoroark Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onSwitchIn(pokemon) {
			delete pokemon.itemState.disguiseTypes;
			if (!pokemon.illusion || !pokemon.getItem().itemUser?.includes(pokemon.species.name)) return;
			pokemon.itemState.disguiseTypes = pokemon.illusion.getTypes();
			const ability = pokemon.illusion.ability;
			if ([
				'multitype', 'comatose', 'disguise', 'schooling', 'resuscitation', 'battlebond', 'rkssystem', 'imposter',
				'shieldsdown', 'powerofalchemy', 'receiver', 'forecast', 'flowergift', 'illusion', 'wonderguard', 'zenmode',
				'powerconstruct', 'iceface', 'asoneglastrier', 'asonespectrier', 'neutralizinggas', 'gulpmissile', 'hungerswitch',
				'zerotohero', 'commander', 'quarkdrive', 'hadronengine', 'protosynthesis', 'orichalcumpulse', 'embodyaspectteal',
				'embodyaspectwellspring', 'embodyaspecthearthflame', 'embodyaspectcornerstone', 'poisonpuppeteer', 'terashift',
				'terashell', 'teraformzero',
			].includes(ability)) return;
			pokemon.addVolatile('ability:' + ability, pokemon);
		},
		onModifyMove(move, pokemon) {
			if (pokemon.itemState.disguiseTypes?.includes(move.type)) move.forceSTAB = true;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Zoroark", "Zoroark-Hisui"],
		desc: "If held by a Zoroark, takes on ability and STAB types of Pokémon it is disguised as.",
	},
	celebicrest: {
		name: "Celebi Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (pokemon.species.id !== 'celebi' || this.effectState.twice) return;
			this.effectState.twice = true;
			this.fieldEvent('Residual');
			this.effectState.twice = false;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Celebi"],
		desc: "While Celebi is active, end-of-turn effects run twice.",
	},
	enteicrest: {
		name: "Entei Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifyMove(move, pokemon) {
			if (pokemon.species.id !== 'entei' || move.type !== 'Fire' || move.category === 'Status') return;
			move.target = 'allAdjacentFoes';
			if (move.id === 'sacredfire' && pokemon.adjacentFoes().length > 1) {
				for (const secondary of move.secondaries || []) {
					if (secondary.status === 'brn') secondary.chance = 30;
				}
			}
		},
		onBasePower(basePower, source) {
			if (source.species.id === 'entei') return this.chainModify(1.3);
		},
		onModifyDamage(damage, source, target, move) {
			if (source.species.id === 'entei' && move.type === 'Fire' && move.spreadHit) return this.chainModify([4096, 3072]);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Entei"],
		desc: "Entei boosts its moves by 30–50% based on maximum HP. Its Fire attacks hit adjacent foes.",
	},
	flygoncrest: {
		name: "Flygon Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onAllyBasePower(basePower, source, target, move) {
			if (this.effectState.target.species.id === 'flygon' && move.flags.sound) return this.chainModify(1.5);
		},
		onAllyTryHit(target, source, move) {
			if (this.effectState.target.species.id !== 'flygon') return;
			if (source !== target && target.isAlly(source) && move.flags.sound) return null;
		},
		onModifyMove(move, pokemon) {
			if (pokemon.species.id === 'flygon' && move.flags.sound) move.overrideOffensiveStat = 'atk';
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Flygon"],
		desc: "Flygon and its allies boost sound moves by 50% and avoid allied sound attacks. Flygon uses Attack for sound moves.",
	},
	minuncrest: {
		name: "Minun Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onAnyModifyDamage(damage, source, target, move) {
			const holder = this.effectState.target;
			if (holder.species.id !== 'minun' || !holder.isAlly(target)) return;
			if ((move.overrideDefensiveStat || (move.category === 'Physical' ? 'def' : 'spd')) !== 'spd') {
				return this.chainModify(0.75);
			}
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id !== 'minun' || !pokemon.hasAbility('minus')) return;
			if (!pokemon.allies().some(ally => ally.hasAbility(['minus', 'plus']))) return this.chainModify(1.5);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Minun"],
		desc: "Activates Minus. Minun and its allies take 33% less damage from physical moves.",
	},
	pluslecrest: {
		name: "Plusle Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onAllyBasePower(basePower, source, target, move) {
			const holder = this.effectState.target;
			if (holder.species.id === 'plusle' && move.category === 'Physical') return this.chainModify(1.33);
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, pokemon) {
			if (pokemon.species.id !== 'plusle' || !pokemon.hasAbility('plus')) return;
			if (!pokemon.allies().some(ally => ally.hasAbility(['minus', 'plus']))) return this.chainModify(1.5);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Plusle"],
		desc: "Activates Plus. Physical moves used by Plusle and its allies gain 33% power.",
	},
	raikoucrest: {
		name: "Raikou Crest",
		onStart(pokemon) {
			if (pokemon.species.id !== 'raikou') return;
			this.add('-item', pokemon, pokemon.getItem().name);
			if (this.field.setTerrain('electricterrain', pokemon)) this.field.terrainState.raikou = true;
		},
		onSwitchOut(pokemon) {
			if (this.field.terrainState.source === pokemon && this.field.terrainState.raikou) this.field.clearTerrain();
		},
		onFaint(pokemon) {
			if (this.field.terrainState.source === pokemon && this.field.terrainState.raikou) this.field.clearTerrain();
		},
		onAllyBasePower(basePower, source, target, move) {
			if (this.effectState.target.species.id !== 'raikou') return;
			if (this.field.isWeather(['raindance', 'primordialsea'])) return;
			if (move.type === 'Water') return this.chainModify(1.5);
			if (move.type === 'Fire') return this.chainModify(0.5);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Raikou"],
		desc: "Raikou sets Electric Terrain for 5 turns or until it leaves. Raikou and its allies act as if rain is active.",
	},
	suicunecrest: {
		name: "Suicune Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
			if (pokemon.species.id === 'suicune' && pokemon.side.addSideCondition('tailwind', pokemon)) {
				pokemon.side.sideConditions['tailwind'].duration = 1;
			}
		},
		onBeforeMovePriority: 10,
		onBeforeMove(pokemon) {
			if (pokemon.species.id !== 'suicune') return;
			if (pokemon.status === 'slp' && --pokemon.statusState.time <= 0) pokemon.cureStatus();
			if (pokemon.status === 'frz' && this.randomChance(1, 5)) pokemon.cureStatus();
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id === 'suicune' && pokemon.status === 'par') return this.chainModify(0.5);
		},
		onModifyDamage(damage, source, target, move) {
			if (source.species.id !== 'suicune' || source.status !== 'brn' || source.hasAbility('guts')) return;
			if (move.category === 'Physical' && move.id !== 'facade') return this.chainModify(2);
		},
		onTryAddVolatile(status, pokemon) {
			if (status.id === 'attract' && pokemon.species.id === 'suicune') return null;
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Suicune"],
		desc: "Suicune ignores the effects of major status and sets Tailwind for one turn on entry.",
	},
	sunfloracrest: {
		name: "Sunflora Crest",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onModifySpe(spe, pokemon) {
			if (pokemon.species.id !== 'sunflora' || !pokemon.hasAbility('chlorophyll')) return;
			if (!['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) return this.chainModify(2);
		},
		onBasePower(basePower, pokemon, target, move) {
			if (pokemon.species.id !== 'sunflora' || this.field.isWeather(['sunnyday', 'desolateland'])) return;
			if (move.type === 'Fire') return this.chainModify(1.5);
			if (move.type === 'Water') return this.chainModify(0.5);
		},
		onChargeMove(pokemon, target, move) {
			if (pokemon.species.id === 'sunflora' && ['solarbeam', 'solarblade'].includes(move.id)) return false;
		},
		onResidualOrder: 5,
		onResidual(pokemon) {
			if (pokemon.species.id === 'sunflora') this.heal(pokemon.baseMaxhp / 10);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Sunflora"],
		desc: "Sunflora acts as if sun is active and heals 10% of its max HP each turn.",
	},
	goldenapple: {
		name: "Golden Apple",
		onStart(pokemon) {
			const item = pokemon.getItem();
			if (item.itemUser?.includes(pokemon.species.name)) this.add('-item', pokemon, item.name);
		},
		onSwitchIn(pokemon) {
			if (pokemon.species.baseSpecies !== 'Zorua') return;
			const evolution = this.dex.species.get(pokemon.species.id === 'zoruahisui' ? 'Zoroark-Hisui' : 'Zoroark');
			const stats = this.spreadModify(evolution.baseStats, pokemon.set);
			for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) pokemon.storedStats[stat] = stats[stat];
			pokemon.hp = Math.ceil(pokemon.hp * stats.hp / pokemon.maxhp);
			pokemon.maxhp = pokemon.baseMaxhp = stats.hp;
			this.singleEvent('SwitchIn', this.dex.items.get('zoroarkcrest'), pokemon.itemState, pokemon);
		},
		onModifyMove(move, pokemon) {
			if (pokemon.itemState.disguiseTypes?.includes(move.type)) move.forceSTAB = true;
		},
		onModifyDef(def, pokemon) {
			if (pokemon.species.id === 'pangoro') return this.chainModify(1.3);
		},
		onModifySpD(spd, pokemon) {
			if (pokemon.species.id === 'pangoro') return this.chainModify(1.3);
		},
		onAnyBasePower(basePower, source, target, move) {
			const holder = this.effectState.target;
			if (holder.species.id !== 'pangoro' || move.type !== 'Dark' || move.category === 'Status' || source === target) return;
			if (this.getAllActive().some(p => p.hasAbility('darkaura'))) return;
			move.auraBooster ||= holder;
			if (move.auraBooster === holder) return this.chainModify([move.hasAuraBreak ? 3072 : 5448, 4096]);
		},
		onTakeItem(item, pokemon) {
			return !item.itemUser?.includes(pokemon.species.name);
		},
		itemUser: ["Zorua", "Zorua-Hisui", "Pangoro"],
		desc: "Zorua uses its evolution’s stats and copies its disguise’s ability and STAB. Pangoro gains Dark Aura and 30% higher defenses.",
	},
	elementalseed: {
		name: "Elemental Seed",
		fling: {
			basePower: 10,
		},
		desc: "Provides boost in elemental fields.",
	},
	magicalseed: {
		name: "Magical Seed",
		fling: {
			basePower: 10,
		},
		desc: "Provides boost in magical fields.",
	},
	telluricseed: {
		name: "Telluric Seed",
		fling: {
			basePower: 10,
		},
		desc: "Provides boost in telluric fields.",
	},
	syntheticseed: {
		name: "Synthetic Seed",
		fling: {
			basePower: 10,
		},
		desc: "Provides boost in synthetic fields.",
	},
};
