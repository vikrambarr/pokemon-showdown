import { Rulesets } from '../../data/pokeathlon-rulesets';

export const commands: Chat.ChatCommands = {
	fuse: 'fusion',
	fusion(target, room, user, connection, cmd) {
		const args = target.split(',');
		if (!toID(args[0]) && !toID(args[1])) return this.parse('/help fusion');
		const { dex, targets } = this.splitFormat(target, true);
		this.runBroadcast();
		if (targets.length > 2) return this.parse('/help fusion');
		const [species, fusion] = targets.map(name => dex.species.get(name));
		for (const [i, mon] of [species, fusion].entries()) {
			if (!mon?.exists || mon.gen > dex.gen) {
				const monName = mon?.gen > dex.gen ? mon.name : `${targets[i] || ''}`.trim();
				const additionalReason = mon?.gen > dex.gen ? ` in Generation ${dex.gen}` : ``;
				throw new Chat.ErrorMessage(`Error: Pokémon '${monName}' not found${additionalReason}.`);
			}
		}
		if (fusion.name === species.name) {
			throw new Chat.ErrorMessage('Pokémon can\'t fuse with themselves.');
		}

		const pokemon = { m: { fusion: fusion.name }, set: {}, ability: '', baseAbility: '', getItem: () => ({}) };
		const fused = (Rulesets.fusionsmod as any).onModifySpecies.call({ dex }, species, pokemon) as Species;
		const abilities = [...new Set([...Object.values(species.abilities), ...Object.values(fusion.abilities)])];

		let buf = '<div class="message"><ul class="utilichart"><li class="result">';
		buf += `<span class="col iconcol"><psicon pokemon="${species.id}" /></span> `;
		buf += `<span class="col iconcol"><psicon pokemon="${fusion.id}" /></span> `;
		buf += `<span class="col pokemonnamecol" style="white-space:nowrap">${species.name}/${fusion.name}</span> `;
		buf += '<span class="col typecol">';
		for (const type of fused.types) {
			buf += `<img src="https://${Config.routes.client}/sprites/types/${type}.png" alt="${type}" height="14" width="32">`;
		}
		buf += '</span> ';
		if (dex.gen >= 3) {
			buf += '<span style="float:left;min-height:26px">';
			for (let i = 0; i < abilities.length; i += 2) {
				buf += abilities[i + 1] ?
					`<span class="col twoabilitycol">${abilities[i]}<br />${abilities[i + 1]}</span>` :
					`<span class="col abilitycol">${abilities[i]}</span>`;
			}
			buf += '</span>';
		}
		buf += '<span style="float:left;min-height:26px">';
		buf += `<span class="col statcol"><em>HP</em><br />${fused.baseStats.hp}</span> `;
		buf += `<span class="col statcol"><em>Atk</em><br />${fused.baseStats.atk}</span> `;
		buf += `<span class="col statcol"><em>Def</em><br />${fused.baseStats.def}</span> `;
		if (dex.gen <= 1) {
			buf += `<span class="col statcol"><em>Spc</em><br />${fused.baseStats.spa}</span> `;
		} else {
			buf += `<span class="col statcol"><em>SpA</em><br />${fused.baseStats.spa}</span> `;
			buf += `<span class="col statcol"><em>SpD</em><br />${fused.baseStats.spd}</span> `;
		}
		buf += `<span class="col statcol"><em>Spe</em><br />${fused.baseStats.spe}</span> `;
		buf += `<span class="col bstcol"><em>BST<br />${fused.bst}</em></span> `;
		buf += '</span>';
		buf += '</li><li style="clear:both"></li></ul></div>';
		this.sendReply(`|raw|${buf}`);
	},
	fusionhelp: [
		`/fuse <head pokemon>, <body pokemon>[, format] - Shows the stats, types and abilities that <head pokemon> would get when fused with <body pokemon>.`,
	],
};
