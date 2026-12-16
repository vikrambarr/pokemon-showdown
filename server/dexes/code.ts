import { parse } from 'acorn';

const GLOBALS = [
	'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'JSON', 'Set', 'Map', 'Symbol', 'Error', 'TypeError', 'RangeError',
	'Infinity', 'NaN', 'undefined', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'toID', 'Dex', 'Utils', 'arguments',
];
const SIZED = ['repeat', 'padStart', 'padEnd'];
const REFUSED: { [type: string]: string } = {
	ImportExpression: 'import()', WithStatement: 'with', DebuggerStatement: 'debugger',
};
const HIDDEN = ['constructor', 'prototype', '__proto__', 'caller', 'callee'];
const LOOPS = ['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement'];

function walk(node: AnyObject, parent: AnyObject | null, visit: (node: AnyObject, parent: AnyObject | null) => void) {
	visit(node, parent);
	for (const key in node) {
		const child = node[key];
		for (const each of Array.isArray(child) ? child : [child]) {
			if (each && typeof each.type === 'string') walk(each, node, visit);
		}
	}
}

function declare(pattern: AnyObject | null, names: Set<string>) {
	if (!pattern) return;
	if (pattern.type === 'Identifier') names.add(pattern.name);
	if (pattern.type === 'ObjectPattern') {
		for (const property of pattern.properties) {
			declare(property.type === 'RestElement' ? property.argument : property.value, names);
		}
	}
	if (pattern.type === 'ArrayPattern') for (const element of pattern.elements) declare(element, names);
	if (pattern.type === 'RestElement') declare(pattern.argument, names);
	if (pattern.type === 'AssignmentPattern') declare(pattern.left, names);
}

function isReference(node: AnyObject, parent: AnyObject | null) {
	if (!parent) return true;
	if (parent.type === 'MemberExpression') return parent.object === node || parent.computed;
	if (parent.type === 'Property' || parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') {
		return parent.value === node || parent.computed;
	}
	return !['LabeledStatement', 'BreakStatement', 'ContinueStatement', 'MetaProperty'].includes(parent.type);
}

const literal = (node: AnyObject | undefined) => !node || node.type === 'Literal';

export function rewriteHandler(src: string, where: string) {
	let ast: AnyObject;
	let offset = 2;
	try {
		ast = parse(`({${src}})`, { ecmaVersion: 'latest', locations: true });
	} catch {
		offset = 1;
		try {
			ast = parse(`(${src})`, { ecmaVersion: 'latest', locations: true });
		} catch (e: any) {
			throw new Chat.ErrorMessage(`${where} can't be read: ${e.message.replace(/ \(\d+:\d+\)$/, '')}.`);
		}
	}
	const refuse = (node: AnyObject, what: string): never => {
		throw new Chat.ErrorMessage(`${where}, line ${node.loc.start.line}: ${what}`);
	};
	const declared = new Set<string>();
	walk(ast, null, node => {
		if (node.type === 'VariableDeclarator') declare(node.id, declared);
		if (node.type === 'CatchClause') declare(node.param, declared);
		if (/Function|Class/.test(node.type) && node.id) declared.add(node.id.name);
		if (/Function/.test(node.type)) for (const param of node.params) declare(param, declared);
	});
	const inserts: [number, string][] = [];
	const step = (body: AnyObject) => {
		if (body.type === 'BlockStatement') {
			inserts.push([body.start + 1, '__dexStep();']);
		} else if (/Statement|Declaration/.test(body.type)) {
			inserts.push([body.start, '{ __dexStep(); '], [body.end, ' }']);
		} else {
			inserts.push([body.start, '(__dexStep(), '], [body.end, ')']);
		}
	};
	walk(ast, null, (node, parent) => {
		if (node.type === 'Identifier') {
			if (node.name.startsWith('__dex')) refuse(node, `names starting with __dex are reserved.`);
			if (isReference(node, parent) && !declared.has(node.name) && !GLOBALS.includes(node.name)) {
				refuse(node, `${node.name} isn't available to dex code.`);
			}
		}
		if (/Function/.test(node.type)) {
			if (node.async || node.generator) refuse(node, `async functions and generators aren't allowed.`);
			step(node.body);
		}
		if (LOOPS.includes(node.type)) step(node.body);
		if (['AwaitExpression', 'YieldExpression'].includes(node.type)) refuse(node, `await and yield aren't allowed.`);
		if (REFUSED[node.type]) refuse(node, `${REFUSED[node.type]} isn't allowed.`);
		if (['MemberExpression', 'Property'].includes(node.type)) {
			const key = node.type === 'MemberExpression' ? node.property : node.key;
			if (HIDDEN.includes(node.computed ? key.value : key.name)) refuse(node, `${key.name || key.value} isn't allowed.`);
		}
		if (node.type === 'MemberExpression' && node.object.type === 'Identifier' && node.object.name === 'Math' &&
			(node.computed ? node.property.value : node.property.name) === 'random') {
			refuse(node, `Math.random isn't allowed: use this.random().`);
		}
		if (node.type === 'CallExpression' || node.type === 'NewExpression') {
			const { callee, arguments: args } = node;
			const method = callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : null;
			if (callee.type === 'Identifier' && callee.name === 'Array' && args.length === 1 && !literal(args[0])) {
				refuse(node, `Array(n) needs a number written out.`);
			}
			if (method && SIZED.includes(method) && !literal(args[0])) refuse(node, `.${method}() needs a number written out.`);
			const sized = args[0]?.type === 'ObjectExpression' && args[0].properties.some((property: AnyObject) => (
				property.key?.name === 'length' && !literal(property.value)
			));
			if (method === 'from' && callee.object.type === 'Identifier' && callee.object.name === 'Array' && sized) {
				refuse(node, `Array.from({length}) needs a number written out.`);
			}
		}
	});
	let out = `${offset === 2 ? '({' : '('}${src}${offset === 2 ? '})' : ')'}`;
	for (const [at, text] of inserts.sort((a, b) => b[0] - a[0])) out = out.slice(0, at) + text + out.slice(at);
	return out.slice(offset, out.length - offset);
}
