'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { modFiles, modOf } = require('../server/dexes/mods.ts');

const dexes = path.resolve(process.argv[2] || 'dexes');
const mods = path.resolve(__dirname, '../data/mods');
const exclude = path.resolve(__dirname, '../.git/info/exclude');
const installed = new Set();

for (const dex of fs.readdirSync(dexes)) {
	const folder = path.join(dexes, dex);
	if (!fs.existsSync(`${folder}/settings.json`) || !fs.existsSync(`${folder}/repo/scripts.ts`)) continue;
	if (!JSON.parse(fs.readFileSync(`${folder}/settings.json`, 'utf8')).server) continue;
	const mod = modOf(`${folder}/repo`);
	if (installed.has(mod) || (fs.existsSync(exclude) &&
		execFileSync('git', ['ls-files', `data/mods/${mod}`], { cwd: path.dirname(mods) }).length)) {
		throw new Error(`${dex}: ${mod} is already a mod.`);
	}
	installed.add(mod);
	fs.rmSync(path.join(mods, mod), { recursive: true, force: true });
	fs.rmSync(path.resolve(__dirname, '../dist/data/mods', mod), { recursive: true, force: true });
	fs.mkdirSync(path.join(mods, mod));
	for (const [file, text] of Object.entries(modFiles(`${folder}/repo`))) fs.writeFileSync(path.join(mods, mod, file), text);
	if (fs.existsSync(exclude) && !fs.readFileSync(exclude, 'utf8').includes(`/data/mods/${mod}/\n`)) {
		fs.appendFileSync(exclude, `/data/mods/${mod}/\n`);
	}
	console.log(`${dex}: ${mod}`);
}
for (const [, mod] of fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8').matchAll(/^\/data\/mods\/([a-z0-9]+)\/$/gm) : []) {
	if (installed.has(mod)) continue;
	fs.rmSync(path.join(mods, mod), { recursive: true, force: true });
	fs.rmSync(path.resolve(__dirname, '../dist/data/mods', mod), { recursive: true, force: true });
}
