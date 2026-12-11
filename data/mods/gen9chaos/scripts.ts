import { Rulesets } from '../../pokeathlon-rulesets';
import { fusionMoves } from '../gen9infinitefusion/fusion-moves';
import { PoAfusionMoves } from './fusion-moves';
import { Abilities } from '../gen9insurgence/abilities';
import { Moves } from '../gen9insurgence/moves';
import { Moves as Soulstones } from '../gen9soulstones/moves';
import { Scripts as Insurgence } from '../gen9insurgence/scripts';
import { Scripts as Mariomon } from '../gen9mariomon/scripts';

const MODS = ['gen9insurgence', 'gen9uranium', 'gen9infinity', 'gen9mariomon', 'gen9infinitefusion'];
const EXCLUDED: { [mod: string]: { [table: string]: string[] } } = {
	gen9insurgence: { Moves: ['dig'], Abilities: ['illusion', 'trace', 'magicguard'] },
	gen9uranium: { Abilities: ['illusion', 'defiant', 'competitive'] },
	gen9infinity: { Moves: ['strength', 'cut', 'wildcharge', 'rocksmash', 'skydrop'] },
	gen9mariomon: { Abilities: ['runaway'], Conditions: ['frz'] },
};

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	engineRules: ['Insurgence Mod'],
	megaEeveeMoves: [
		...Insurgence.megaEeveeMoves!, 'roost', 'bravebird', 'uturn', 'bugbuzz', 'dracometeor', 'dragonclaw', 'flashcannon',
		'ironhead', 'venomswipe', 'sludgebomb', 'bonemerang', 'earthpower', 'headsmash', 'stealthrock', 'brickbreak',
		'aurasphere', 'shadowsneak',
	],
	fusionMoves: { ...fusionMoves, ...PoAfusionMoves },
	forecastFormes: Mariomon.forecastFormes,
	formeLinks: Insurgence.formeLinks,
	canHaveAbility(set, species, ability) {
		const limn = this.dex.moves.get('limn');
		return limn.exists && this.checkCanLearn(limn, species, undefined, set) === null && ability.exists &&
			!ability.flags.notrace &&
			!['wonderguard', 'starfall', 'multishot', 'outeruniverse', 'atomizate', 'glitch'].includes(ability.id);
	},
	init() {
		Object.assign(this.data.Rulesets, Rulesets);
		Object.assign(this.data.Abilities, {
			etherealshroud: Abilities.etherealshroud, icecleats: Abilities.icecleats, lernean: Abilities.lernean,
			phototroph: Abilities.phototroph, vampiric: Abilities.vampiric, vaporization: Abilities.vaporization,
		});
		Object.assign(this.data.Moves, {
			achillesheel: Moves.achillesheel, corrode: { ...Soulstones.corrode, pp: 10 }, dragonify: Moves.dragonify,
			jetstream: Moves.jetstream, lunarcannon: Moves.lunarcannon, medusaray: Moves.medusaray,
			permafrost: Moves.permafrost, wildfire: Moves.wildfire,
		});
		const insurgenceMoves = this.mod('gen9insurgence').data.Moves;
		Object.assign(this.data.Moves, {
			courtchange: insurgenceMoves.courtchange, defog: insurgenceMoves.defog, tidyup: insurgenceMoves.tidyup,
			ragingbull: this.mod('gen9mariomon').data.Moves.ragingbull,
		});
		const base: AnyObject = this.mod('gen9').data;
		const tables = ['Moves', 'Abilities', 'Items', 'Conditions', 'Rulesets'] as const;
		const own = new Set(tables.flatMap(table => Object.keys(this.data[table])
			.filter(id => this.data[table][id] !== base[table][id]).map(id => `${table}:${id}`)));
		const taken = new Map<string, Set<string>>();
		for (const mod of MODS) {
			const data: AnyObject = this.mod(mod).data;
			for (const table of tables) {
				const target: AnyObject = this.data[table];
				for (const id in data[table]) {
					const entry = data[table][id];
					const original = base[table][id];
					const key = `${table}:${id}`;
					if (entry === original || own.has(key) || EXCLUDED[mod]?.[table]?.includes(id)) continue;
					if (!taken.has(key)) {
						taken.set(key, new Set());
						target[id] = { ...original };
					}
					for (const attr in entry) {
						if (['isNonstandard', 'num', 'gen'].includes(attr) || taken.get(key)!.has(attr) ||
							entry[attr] === original?.[attr]) continue;
						target[id][attr] = entry[attr];
						taken.get(key)!.add(attr);
					}
				}
			}
		}
		const grassy: AnyObject = this.data.Moves.grassyterrain.condition!;
		const infinityGrassy: AnyObject = this.mod('gen9infinity').data.Moves.grassyterrain.condition!;
		this.data.Moves.grassyterrain = {
			...this.data.Moves.grassyterrain,
			condition: {
				...grassy,
				onBasePower(basePower, attacker, defender, move) {
					const terrain = attacker.item !== 'fieldcleats' &&
						['terraforce', 'anvilsmash', 'webwrecker'].includes(move.id) ? infinityGrassy : grassy;
					return terrain.onBasePower.call(this, basePower, attacker, defender, move);
				},
			},
		};
		const moonlight: AnyObject = this.data.Moves.moonlight;
		const vanillaMoonlight: AnyObject = base.Moves.moonlight;
		this.data.Moves.moonlight = {
			...this.data.Moves.moonlight,
			onHit(pokemon) {
				const sun = ['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather());
				return (sun ? vanillaMoonlight : moonlight).onHit.call(this, pokemon);
			},
		};
		const pressure: AnyObject = this.data.Abilities.pressure;
		const insurgencePressure: AnyObject = this.mod('gen9insurgence').data.Abilities.pressure;
		this.data.Abilities.pressure = {
			...this.data.Abilities.pressure,
			onDeductPP(target, source) {
				return pressure.onDeductPP.call(this, target, source) &&
					insurgencePressure.onDeductPP.call(this, target, source);
			},
		};
	},
};
