'use strict';

const fs = require('fs');
const path = require('path');

const dexes = path.resolve(process.argv[2] || 'dexes');
const mods = path.resolve(__dirname, '../data/mods');
const exclude = path.resolve(__dirname, '../.git/info/exclude');

for (const dex of fs.readdirSync(dexes)) {
	const folder = path.join(dexes, dex);
	if (!fs.existsSync(`${folder}/settings.json`) || !fs.existsSync(`${folder}/repo/mods`)) continue;
	if (!JSON.parse(fs.readFileSync(`${folder}/settings.json`, 'utf8')).official) continue;
	for (const mod of fs.readdirSync(`${folder}/repo/mods`)) {
		if (!/^[a-z0-9]+$/.test(mod)) throw new Error(`${dex}: ${mod} is not a valid mod name.`);
		fs.rmSync(path.join(mods, mod), { recursive: true, force: true });
		fs.mkdirSync(path.join(mods, mod));
		for (const file of fs.readdirSync(`${folder}/repo/mods/${mod}`)) {
			fs.writeFileSync(path.join(mods, mod, file), fs.readFileSync(`${folder}/repo/mods/${mod}/${file}`));
		}
		if (fs.existsSync(exclude) && !fs.readFileSync(exclude, 'utf8').includes(`/data/mods/${mod}/\n`)) {
			fs.appendFileSync(exclude, `/data/mods/${mod}/\n`);
		}
		console.log(`${dex}: ${mod}`);
	}
}
