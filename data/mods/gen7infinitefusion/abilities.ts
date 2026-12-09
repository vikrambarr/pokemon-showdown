export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	disguise: {
		inherit: true,
		onFormeChangeAbility(relayVar, pokemon, source, effect) {
			if (effect?.id === this.effect.id) return false;
		},
		onSwitchOut(pokemon) {
			if (this.effectState.busted) {
				this.effectState.busted = false;
				this.effectState.fusionBusted = undefined;
				const speciesid = pokemon.species.id === 'mimikyubustedtotem' ? 'Mimikyu-Totem' : 'Mimikyu';
				pokemon.formeChange(speciesid, this.effect, true);
			}
			if (this.effectState.fusionBusted) {
				this.effectState.busted = false;
				this.effectState.fusionBusted = undefined;
			}
		},
		onDamage(damage, target, source, effect) {
			if (effect?.effectType === 'Move') {
				if (
					['mimikyu', 'mimikyutotem'].includes(target.species.id) && !target.transformed
				) {
					if (["rollout", "iceball"].includes(effect.id)) {
						source.volatiles[effect.id].contactHitCount--;
					}

					this.add('-activate', target, 'ability: Disguise');
					this.effectState.busted = true;
					return 0;
				}
				if (!this.effectState.busted && this.effectState.fusionBusted === undefined) {
					this.add('-activate', target, 'ability: Disguise');
					this.effectState.fusionBusted = true;
					return 0;
				}
			}
		},
		onCriticalHit(target, source, move) {
			if (!target) return;
			if (!['mimikyu', 'mimikyutotem'].includes(target.species.id) ||
				this.effectState.fusionBusted === false || target.transformed) {
				return;
			}
			const hitSub = target.volatiles['substitute'] && !move.flags['bypasssub'] && !(move.infiltrates && this.gen >= 6);
			if (hitSub) return;

			if (!target.runImmunity(move)) return;
			return false;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (!target || move.category === 'Status') return;
			if (!['mimikyu', 'mimikyutotem'].includes(target.species.id) ||
				this.effectState.fusionBusted === false || target.transformed) {
				return;
			}
			const hitSub = target.volatiles['substitute'] && !move.flags['bypasssub'] && !(move.infiltrates && this.gen >= 6);
			if (hitSub) return;

			if (!target.runImmunity(move)) return;
			return 0;
		},
	},
	iceface: {
		inherit: true,
		onFormeChangeAbility(relayVar, pokemon, source, effect) {
			if (effect?.id === this.effect.id) return false;
		},
	},
};
