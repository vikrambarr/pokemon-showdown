import * as fs from 'fs';
import { stripTypeScriptTypes } from 'module';
import { parse } from 'acorn';

const REQUIRED: { [file: string]: string[] } = {
	'moves.ts': ['name', 'type', 'category', 'basePower', 'accuracy', 'pp', 'priority', 'flags', 'target'],
	'abilities.ts': ['name'], 'items.ts': ['name'], 'conditions.ts': [],
};
const SKIPPED = ['formats.ts', 'typechart.ts'];
const keyOf = (part: any) => part.key?.name || part.key?.value;
const bodyOf = (text: string): any[] =>
	parse(stripTypeScriptTypes(text), { ecmaVersion: 'latest', sourceType: 'module' }).body;
const entriesOf = (text: string) =>
	bodyOf(text).flatMap(node => node.declaration?.declarations?.[0].init?.properties || []);

export function linksOf(repo: string, file: string): string[] {
	if (!fs.existsSync(`${repo}/${file}`)) return [];
	return [
		...entriesOf(fs.readFileSync(`${repo}/${file}`, 'utf8'))
			.filter(entry => entry.value?.properties?.some((part: any) => ['from', 'origin'].includes(keyOf(part))))
			.map(keyOf),
		...JSON.parse(fs.readFileSync(`${repo}/dex.json`, 'utf8')).parents
			.flatMap((parent: string) => linksOf(`${repo}/../../${parent}/repo`, file)),
	];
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
