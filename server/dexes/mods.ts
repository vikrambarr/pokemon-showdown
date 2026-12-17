import * as fs from 'fs';
import { stripTypeScriptTypes } from 'module';
import { parse } from 'acorn';

const REQUIRED: { [file: string]: string[] } = {
	'moves.ts': ['name', 'type', 'category', 'basePower', 'accuracy', 'pp', 'priority', 'flags', 'target'],
	'abilities.ts': ['name'], 'items.ts': ['name'], 'conditions.ts': [],
};
const SKIPPED = ['formats.ts', 'typechart.ts'];
const GENERATOR = 'random-teams.ts';
const IMPORTS: { [source: string]: string } = {
	'../../../sim/dex-random': '/sim/dex-random', '../../random-battles/gen9/teams': '/data/random-battles/gen9/teams',
	'../../../sim/dex': '/sim/dex', '../../../sim/prng': '/sim/prng', '../../../sim/teams': '/sim/teams',
};
const keyOf = (part: any) => part.key?.name || part.key?.value;
const bodyOf = (text: string): any[] =>
	parse(stripTypeScriptTypes(text), { ecmaVersion: 'latest', sourceType: 'module' }).body;
const entriesOf = (text: string) =>
	bodyOf(text).flatMap(node => node.declaration?.declarations?.[0].init?.properties || []);

function linksOf(repo: string, file: string): string[] {
	if (!fs.existsSync(`${repo}/${file}`)) return [];
	return [
		...entriesOf(fs.readFileSync(`${repo}/${file}`, 'utf8'))
			.filter(entry => entry.value?.properties?.some((part: any) => ['from', 'origin'].includes(keyOf(part))))
			.map(keyOf),
		...JSON.parse(fs.readFileSync(`${repo}/dex.json`, 'utf8')).parents
			.flatMap((parent: string) => linksOf(`${repo}/../../${parent}/repo`, file)),
	];
}

export function ownHandlers(repo: string, file: string, id: string) {
	if (!fs.existsSync(`${repo}/${file}`)) return null;
	const text = fs.readFileSync(`${repo}/${file}`, 'utf8');
	const entry = entriesOf(text).find(each => keyOf(each) === id);
	if (!entry?.value?.properties) return null;
	const handlers: [string, string][] = [];
	const walk = (parts: any[], path: string) => {
		for (const part of parts) {
			if (part.type !== 'Property' || !/^\w+$/.test(keyOf(part))) continue;
			if (part.method || /Function/.test(part.value.type)) {
				handlers.push([`${path}${keyOf(part)}`, text.slice(part.start, part.end)]);
			} else if (part.value.type === 'ObjectExpression') {
				walk(part.value.properties, `${path}${keyOf(part)}.`);
			}
		}
	};
	walk(entry.value.properties, '');
	const inherit = entry.value.properties.some((part: any) => keyOf(part) === 'inherit' && part.value.value === true);
	return { handlers, inherit };
}

export function modOf(repo: string) {
	const gen = /\bgen: (\d)/.exec(fs.readFileSync(`${repo}/scripts.ts`, 'utf8'))?.[1];
	if (!gen) throw new Error(`${repo}/scripts.ts does not say which generation it is.`);
	return `gen${gen}${`${JSON.parse(fs.readFileSync(`${repo}/dex.json`, 'utf8')).name}`.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
}

export function modFiles(repo: string) {
	const files: { [file: string]: string } = {};
	for (const file of fs.readdirSync(repo)) {
		if (!file.endsWith('.ts') || SKIPPED.includes(file)) continue;
		let text = fs.readFileSync(`${repo}/${file}`, 'utf8');
		const links = linksOf(repo, file);
		for (const entry of entriesOf(text).reverse()) {
			const parts: any[] = entry.value?.properties || [];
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
		files[file] = text;
	}
	return files;
}

export function modScripts(repo: string) {
	const scripts: { [name: string]: string } = {};
	for (const [file, text] of Object.entries(modFiles(repo))) {
		let code = stripTypeScriptTypes(text);
		for (const node of bodyOf(text).reverse()) {
			if (file === GENERATOR && node.type === 'ImportDeclaration' && IMPORTS[node.source.value]) {
				const names = node.specifiers.map((each: any) => (
					each.type === 'ImportNamespaceSpecifier' ? `...${each.local.name}` :
					`${each.type === 'ImportDefaultSpecifier' ? 'default' : each.imported.name}: ${each.local.name}`
				));
				code = `${code.slice(0, node.start)}const { ${names.join(', ')} } = require(${JSON.stringify(IMPORTS[node.source.value])});` +
					code.slice(node.end);
				continue;
			}
			if (file === GENERATOR && node.type === 'ExportDefaultDeclaration') {
				code = `${code.slice(0, node.start)}exports.default = ${code.slice(node.declaration.start)}`;
				continue;
			}
			if (file === GENERATOR && node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'ClassDeclaration') {
				code = `${code.slice(0, node.start)}${code.slice(node.declaration.start, node.end)}\n` +
					`exports.${node.declaration.id.name} = ${node.declaration.id.name};${code.slice(node.end)}`;
				continue;
			}
			if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.source ||
				(node.type.startsWith('Export') && node.declaration?.declarations?.length !== 1)) {
				throw new Error(`${file} can only export its tables, and can't import other files.`);
			}
			const declared = node.type === 'ExportNamedDeclaration' && node.declaration.declarations[0].id;
			if (declared) code = `${code.slice(0, node.start)}exports.${declared.name}${code.slice(declared.end)}`;
		}
		scripts[file.slice(0, -3)] = code;
	}
	return scripts;
}
