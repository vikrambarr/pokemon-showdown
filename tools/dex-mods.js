'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const { stripTypeScriptTypes } = require('module');
const path = require('path');
const { parse } = require('acorn');

const dexes = path.resolve(process.argv[2] || 'dexes');
const mods = path.resolve(__dirname, '../data/mods');
const exclude = path.resolve(__dirname, '../.git/info/exclude');
const installed = new Set();
const REQUIRED = {
	'moves.ts': ['name', 'type', 'category', 'basePower', 'accuracy', 'pp', 'priority', 'flags', 'target'],
	'abilities.ts': ['name'], 'items.ts': ['name'], 'conditions.ts': [],
};
const keyOf = part => part.key?.name || part.key?.value;
const entriesOf = text => parse(stripTypeScriptTypes(text), { ecmaVersion: 'latest', sourceType: 'module' }).body
	.flatMap(node => node.declaration?.declarations?.[0].init?.properties || []);
const linksOf = (repo, file) => (fs.existsSync(`${repo}/${file}`) ? [
	...entriesOf(fs.readFileSync(`${repo}/${file}`, 'utf8'))
		.filter(entry => entry.value?.properties?.some(part => ['from', 'origin'].includes(keyOf(part))))
		.map(keyOf),
	...JSON.parse(fs.readFileSync(`${repo}/dex.json`, 'utf8')).parents.flatMap(parent => linksOf(`${dexes}/${parent}/repo`, file)),
] : []);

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
		for (const file of fs.readdirSync(from)) {
			if (!file.endsWith('.ts') || (from.endsWith('/repo') && ['formats.ts', 'typechart.ts'].includes(file))) continue;
			let text = fs.readFileSync(`${from}/${file}`, 'utf8');
			if (from.endsWith('/repo')) {
				const links = linksOf(from, file);
				for (const entry of entriesOf(text).reverse()) {
					const parts = entry.value?.properties || [];
					const partial = REQUIRED[file] && parts.every(part => part.type === 'Property' && !part.method &&
						!/Function/.test(part.value.type) && keyOf(part) !== 'inherit') &&
						REQUIRED[file].some(key => !parts.some(part => keyOf(part) === key));
					if (links.includes(keyOf(entry)) || (entry.value?.type === 'ObjectExpression' && partial)) {
						text = text.slice(0, entry.start) + text.slice(entry.end + 1);
						continue;
					}
					for (const part of REQUIRED[file] ? [...parts].reverse() : []) {
						if (keyOf(part) === 'countsAs') {
							text = text.slice(0, part.start) + text.slice(part.end + 1);
						} else if (part.value?.raw === 'null') {
							text = text.slice(0, part.value.start) + 'undefined' + text.slice(part.value.end);
						}
					}
				}
			}
			fs.writeFileSync(path.join(mods, mod, file), text);
		}
		if (fs.existsSync(exclude) && !fs.readFileSync(exclude, 'utf8').includes(`/data/mods/${mod}/\n`)) {
			fs.appendFileSync(exclude, `/data/mods/${mod}/\n`);
		}
		console.log(`${dex}: ${mod}`);
	}
}
