'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { modFiles } = require('../server/dexes/mods.ts');

const dexes = path.resolve(process.argv[2] || 'dexes');
const mods = path.resolve(__dirname, '../data/mods');
const exclude = path.resolve(__dirname, '../.git/info/exclude');
const installed = new Set();

for (const dex of fs.readdirSync(dexes)) {
	const folder = path.join(dexes, dex);
	if (!fs.existsSync(`${folder}/settings.json`)) continue;
	if (!JSON.parse(fs.readFileSync(`${folder}/settings.json`, 'utf8')).official) continue;
	const found = fs.existsSync(`${folder}/repo/mods`) ?
		fs.readdirSync(`${folder}/repo/mods`).map(mod => [mod, `${folder}/repo/mods/${mod}`]) : [];
	if (fs.existsSync(`${folder}/repo/scripts.ts`)) {
		found.push([JSON.parse(fs.readFileSync(`${folder}/repo/dex.json`, 'utf8')).mod, `${folder}/repo`]);
	}
	for (const [mod, from] of found) {
		if (!/^[a-z0-9]+$/.test(mod)) throw new Error(`${dex}: ${mod} is not a valid mod name.`);
		if (installed.has(mod) || (fs.existsSync(exclude) &&
			execFileSync('git', ['ls-files', `data/mods/${mod}`], { cwd: path.dirname(mods) }).length)) {
			throw new Error(`${dex}: ${mod} is already a mod.`);
		}
		installed.add(mod);
		fs.rmSync(path.join(mods, mod), { recursive: true, force: true });
		fs.rmSync(path.resolve(__dirname, '../dist/data/mods', mod), { recursive: true, force: true });
		fs.mkdirSync(path.join(mods, mod));
		if (from.endsWith('/repo')) {
			for (const [file, text] of Object.entries(modFiles(from))) fs.writeFileSync(path.join(mods, mod, file), text);
		} else {
			for (const file of fs.readdirSync(from)) {
				if (file.endsWith('.ts')) fs.copyFileSync(`${from}/${file}`, path.join(mods, mod, file));
			}
		}
		if (fs.existsSync(exclude) && !fs.readFileSync(exclude, 'utf8').includes(`/data/mods/${mod}/\n`)) {
			fs.appendFileSync(exclude, `/data/mods/${mod}/\n`);
		}
		console.log(`${dex}: ${mod}`);
	}
}
