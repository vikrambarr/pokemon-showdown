'use strict';

const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
const esbuild = require('esbuild');

const dist = path.resolve(__dirname, '../dist');
const outDir = path.resolve(process.argv[2] || 'simbundle');
const mods = process.argv.length > 3 ? process.argv.slice(3) :
	['gen9', ...fs.readdirSync(path.join(dist, 'data/mods')).filter(mod => fs.existsSync(path.join(dist, 'data/mods', mod, 'scripts.js')))];

const STUBS = {
	'fs': `const files = {};
module.exports = {files, readdirSync: () => ${JSON.stringify(fs.readdirSync(path.join(dist, 'data/mods')))}, existsSync: () => false,
	readFileSync: file => { if (Object.prototype.hasOwnProperty.call(files, file)) return files[file]; const error = new Error('ENOENT'); error.code = 'ENOENT'; throw error; }};`,
	'path': `function resolve(...parts) { let out = []; for (const part of parts) { if (part.startsWith('/')) out = []; for (const segment of part.split('/')) { if (segment === '..') out.pop(); else if (segment && segment !== '.') out.push(segment); } } return '/' + out.join('/'); }
module.exports = {resolve, join: resolve, dirname: file => resolve(file, '..'), basename: file => file.split('/').pop(), sep: '/'};`,
	'vm': `module.exports = {
	runInThisContext: src => (0, eval)(src),
	compileFunction: (code, params, options) => {
		const scope = Object.assign({}, ...(options && options.contextExtensions || []));
		return new Function(...Object.keys(scope), 'return function (' + (params || []).join(', ') + ') {\\n' + code + '\\n};')(...Object.values(scope));
	},
};`,
	'node:util': `module.exports = {isDeepStrictEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b)};`,
	'lib': `module.exports = {Utils: require(${JSON.stringify(path.join(dist, 'lib/utils.js'))}).Utils};`,
	'missing': `const error = new Error('Cannot find module'); error.code = 'MODULE_NOT_FOUND'; throw error;`,
	'empty': `module.exports = {};`,
};

const WORKER = `'use strict';
const modules = require('sim-modules');
const {resolve} = require('path');
globalThis.require = function (id) {
	const key = resolve(id);
	if (modules[key]) return modules[key]();
	const error = new Error('Cannot find module ' + id);
	error.code = 'MODULE_NOT_FOUND';
	throw error;
};
const {files} = require('fs');
const {Dex} = require('${dist}/sim/dex');
const {buildDex, buildFormat} = require('${dist}/sim/dex-custom');
const {Sandbox} = require('${dist}/sim/dex-code');
const {tooltipValues} = require('${dist}/sim/dex-tooltips');
Sandbox.active = true;
const dexes = {};
globalThis.onmessage = function (event) {
	const {hash, layers, rules, query} = event.data;
	for (const id in layers) files['dex-data/' + id + '.json'] = layers[id];
	let result = {rqid: query ? query.rqid : 0};
	try {
		const dex = dexes[hash] || (dexes[hash] = buildDex({hash, sandbox: true}));
		const ruleset = (rules || []).filter(rule => Dex.formats.get(rule).exists);
		if (query) result = tooltipValues(query, buildFormat(dex, {name: 'Tooltips', gameType: query.gameType, ruleset}));
	} catch (e) {
		result.error = String(e && e.message);
	}
	postMessage(result);
};
`;

function bundle(mod) {
	const files = {};
	for (const file of fs.readdirSync(path.join(dist, 'data'))) {
		if (file.endsWith('.js')) files[`/data/${file.slice(0, -3)}`] = path.join(dist, 'data', file);
	}
	const included = mod === 'gen9' ? [] : [mod];
	for (const current of included) {
		const dir = path.join(dist, 'data/mods', current);
		for (const file of fs.readdirSync(dir)) {
			if (!file.endsWith('.js')) continue;
			files[`/data/mods/${current}/${file.slice(0, -3)}`] = path.join(dir, file);
			for (const match of fs.readFileSync(path.join(dir, file), 'utf8').matchAll(/require\("\.\.\/([a-z0-9]+)\/|^ {2}inherit: "([a-z0-9]+)"|\.mod\("([a-z0-9]+)"\)/gm)) {
				const dependency = match[1] || match[2] || match[3];
				if (fs.existsSync(path.join(dist, 'data/mods', dependency)) && !included.includes(dependency)) included.push(dependency);
			}
		}
	}
	files['/config/formats'] = path.join(dist, 'config/formats.js');
	const table = Object.entries(files).map(([key, file]) => {
		const target = key.endsWith('/learnsets') ? `sim-learnsets:${file}` : file;
		return `\t${JSON.stringify(key)}: () => require(${JSON.stringify(target)}),`;
	});
	return esbuild.build({
		stdin: { contents: WORKER, resolveDir: dist, sourcefile: 'sim-bundle-worker.js' },
		write: false,
		bundle: true,
		minify: !process.env.SIM_BUNDLE_DEBUG,
		platform: 'browser',
		format: 'iife',
		define: { __dirname: '"/sim"', global: 'globalThis' },
		logLevel: 'error',
		plugins: [{
			name: 'sim',
			setup(build) {
				build.onResolve({ filter: /^sim-modules$/ }, () => ({ path: 'modules', namespace: 'sim' }));
				build.onResolve({ filter: /^sim-learnsets:/ }, args => ({ path: args.path.slice(14), namespace: 'sim-learnsets' }));
				build.onResolve({ filter: /^(fs|path|vm|node:util|node:crypto|crypto|child_process|os|zlib|net|http|https|url)$/ },
					args => ({ path: args.path, namespace: 'sim' }));
				build.onResolve({ filter: /^(\.\.\/)+lib$/ }, () => ({ path: 'lib', namespace: 'sim' }));
				build.onResolve({ filter: /random-teams$|random-battles\/.*\/teams$/ }, () => ({ path: 'empty', namespace: 'sim' }));
				build.onResolve({ filter: /^\/(sim|config)\// }, args => {
					const file = path.join(dist, args.path) + '.js';
					return fs.existsSync(file) ? { path: file } : { path: 'missing', namespace: 'sim' };
				});
				build.onLoad({ filter: /.*/, namespace: 'sim' }, args => ({
					contents: args.path === 'modules' ? `module.exports = {\n${table.join('\n')}\n};` : STUBS[args.path] || STUBS.empty,
					resolveDir: dist,
				}));
				build.onLoad({ filter: /.*/, namespace: 'sim-learnsets' }, args => ({
					contents: `exports.Learnsets = ${JSON.stringify(Object.fromEntries(
						Object.keys(require(args.path).Learnsets).map(id => [id, {}])
					))};`,
				}));
				build.onLoad({ filter: /\/data\/mods\/.*\.js$/ }, args => ({
					contents: fs.readFileSync(args.path, 'utf8').replace(/require\("\.\.\/" \+ /g, 'globalThis.require("/data/mods/" + '),
					resolveDir: path.dirname(args.path),
				}));
			},
		}],
	});
}

(async () => {
	fs.mkdirSync(outDir, { recursive: true });
	const index = {};
	for (const mod of mods) {
		const { outputFiles: [output] } = await bundle(mod);
		const name = `${mod}.${crypto.createHash('sha256').update(output.contents).digest('hex').slice(0, 20)}.js`;
		if (!fs.existsSync(path.join(outDir, name))) {
			fs.writeFileSync(path.join(outDir, name), output.contents);
			fs.writeFileSync(path.join(outDir, `${name}.br`), zlib.brotliCompressSync(output.contents));
		}
		index[mod] = name;
	}
	fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(index));
	console.log(`Wrote ${Object.keys(index).length} sim bundles to ${outDir}`);
})().catch(e => {
	console.error(e);
	process.exit(1);
});
