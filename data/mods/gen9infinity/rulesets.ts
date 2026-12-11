import type { PokemonSources, TeamValidator } from '../../../sim/team-validator';

const reversions: { [k: string]: string } = {
	agumon: 'koromon', airdramon: 'biyomon', alakazam: 'kadabra', angemon: 'patamon', bakemon: 'demidevimon',
	bellossom: 'gloom', betamon: 'koromon', birdramon: 'biyomon', biyomon: 'koromon', cascoon: 'wurmple',
	champeon: 'eevee', cloyster: 'shellder', coelamon: 'crabmon', conkeldurr: 'gurdurr', crabmon: 'motimon',
	demidevimon: 'pagumon', devimon: 'demidevimon', draconeon: 'eevee', drimogemon: 'gabumon', eeveeon: 'eevee',
	elecmon: 'tsunomon', electivire: 'electabuzz', espeon: 'eevee', etemon: 'gazimon', flareon: 'eevee',
	flymon: 'kunemon', frigimon: 'gabumon', froslass: 'snorunt', gabumon: 'tsunomon', gallade: 'kirlia',
	gardevoir: 'kirlia', garurumon: 'gabumon', gazimon: 'pagumon', gigalith: 'boldore', girafaraf: 'girafarig',
	giragira: 'girafarig', glaceon: 'eevee', glalie: 'snorunt', golem: 'graveler', gomamon: 'tsunomon',
	gorebyss: 'clamperl', gorochu: 'pikachu', grasquatch: 'kidfoot', greymon: 'agumon', guardeon: 'eevee',
	hitmonchan: 'tyrogue', hitmonlee: 'tyrogue', hitmontop: 'tyrogue', huntail: 'clamperl', ikkakumon: 'gomamon',
	jolteon: 'eevee', kabuterimon: 'tentomon', keramon: 'pagumon', kingdra: 'seadra', koromon: 'botamon',
	kunemon: 'motimon', kuwagamon: 'kunemon', leafeon: 'eevee', leomon: 'elecmon', lepideon: 'eevee', machamp: 'machoke',
	magmortar: 'magmar', megaseadramon: 'seadramon', metalgreymon: 'greymon', metalseadramon: 'seadramon',
	milotic: 'feebas', miltank: 'calfpint', mojyamon: 'elecmon', monochromon: 'agumon', mortossum: 'gloomegho',
	mothim: 'burmy', motimon: 'botamon', nidoking: 'nidorino', nidoqueen: 'nidorina', nidorook: 'nidorina',
	nimbeon: 'eevee', ninjask: 'nincada', numemon: 'agumon', obsideon: 'eevee', ogremon: 'agumon', omeon: 'eevee',
	pagumon: 'botamon', palmon: 'motimon', patamon: 'koromon', politoed: 'poliwhirl', poliwrath: 'poliwhirl',
	porygon2: 'porygon', porygonx: 'porygon2', porygonz: 'porygon2', raichu: 'pikachu', redvegiemon: 'palmon',
	rhyperior: 'rhydon', scizor: 'scyther', scorpeon: 'eevee', seadramon: 'betamon', shedinja: 'nincada',
	shellderegho: 'shellder', shellmon: 'betamon', silcoon: 'wurmple', skullgreymon: 'greymon', slowbro: 'slowpoke',
	slowking: 'slowpoke', snosquatch: 'kidfoot', sphynxeon: 'eevee', steelix: 'onix', sylveon: 'eevee',
	tauros: 'calfpint', tentomon: 'motimon', togemon: 'palmon', tsunomon: 'botamon', tyrannomon: 'agumon',
	umbreon: 'eevee', unimon: 'elecmon', vaporeon: 'eevee', vareon: 'eevee', vegiemon: 'palmon', viledoom: 'gloomegho',
	vileplume: 'gloom', wizardmon: 'demidevimon', woodmon: 'palmon', wormadam: 'burmy',
};

const parents: { [k: string]: string[] } = {
	nidorook: ['nidorina', 'nidorino'], numemon: ['agumon', 'betamon', 'palmon', 'gabumon'],
	ogremon: ['agumon', 'gabumon'], monochromon: ['agumon', 'gabumon'], shellmon: ['betamon', 'crabmon'],
	frigimon: ['gabumon', 'gomamon'], drimogemon: ['gabumon', 'elecmon'], unimon: ['elecmon', 'biyomon', 'patamon'],
	leomon: ['elecmon', 'gazimon'], mojyamon: ['elecmon', 'gomamon'], kuwagamon: ['kunemon', 'tentomon'],
	airdramon: ['biyomon', 'patamon'], piximon: ['unimon', 'mojyamon'], burmysandy: ['burmy'], burmytrash: ['burmy'],
};

const reversals = new WeakMap<Partial<PokemonSet>, { [k: string]: ID[] }>();

function lineage(dex: ModdedDex, species: Species) {
	const ids = [species.id];
	for (const id of ids) {
		const current = dex.species.get(id);
		const prevos = parents[id] || [current.prevo];
		for (const prevo of prevos.map(name => dex.species.get(name).id)) {
			if (prevo && !ids.includes(prevo)) ids.push(prevo);
		}
	}
	return ids;
}

function reversalCheckCanLearn(
	this: TeamValidator, move: Move, species: Species, setSources = this.allSources(species), set: Partial<PokemonSet> = {}
) {
	const checkCanLearn = (this.constructor as typeof TeamValidator).prototype.checkCanLearn;
	const problem = checkCanLearn.call(this, move, species, setSources, set);
	const reversal = reversals.get(set);
	if (!problem || !reversal) return problem;
	const ids = lineage(this.dex, species);
	const donors = reversal[species.id] ||
		Object.keys(reversions).filter(id => id !== species.id && ids.includes(reversions[id] as ID)) as ID[];
	const learned: [Species, PokemonSources][] = [];
	for (const id of donors) {
		const donor = this.dex.species.get(id);
		if (!donor.exists || (donor.gender && set.gender && donor.gender !== set.gender)) continue;
		const sources: PokemonSources = Object.assign(Object.create(Object.getPrototypeOf(setSources)), Object.fromEntries(
			Object.entries(setSources).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value])
		));
		if (!checkCanLearn.call(this, move, donor, sources, set)) learned.push([donor, sources]);
	}
	if (!learned.length) return problem;
	reversal[species.id] = learned.map(([donor]) => donor.id);
	Object.assign(setSources, learned[0][1]);
	for (const [, sources] of learned.slice(1)) {
		setSources.sourcesBefore = Math.max(setSources.sourcesBefore, sources.sourcesBefore);
		setSources.sources = [...new Set([...setSources.sources, ...sources.sources])];
	}
	const gender = learned[0][0].gender;
	if (!set.gender && gender && learned.every(([donor]) => donor.gender === gender)) set.gender = gender;
	return null;
}

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	infinitymod: {
		effectType: 'Rule',
		name: 'Infinity Mod',
		desc: "Pok&eacute;mon can keep the moves of one branched evolution they were reverted from with a Reversal Stone.",
		onChangeSet(set) {
			reversals.set(set, {});
			this.checkCanLearn = reversalCheckCanLearn;
		},
	},
};
