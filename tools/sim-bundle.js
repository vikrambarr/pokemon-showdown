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
	'lib': `module.exports = {Utils: require(${JSON.stringify(path.join(dist, 'lib/utils.js'))}).Utils, Streams: require(${JSON.stringify(path.join(dist, 'lib/streams.js'))})};`,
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
const {tooltipValues} = require('${dist}/sim/dex-tooltips');
const dexes = {};
globalThis.onmessage = function (event) {
	const {hash, layers, rules, query} = event.data;
	for (const id in layers) files['dex-data/' + id + '.json'] = layers[id];
	let result = {rqid: query ? query.rqid : 0};
	try {
		const dex = dexes[hash] || (dexes[hash] = buildDex({hash}));
		const ruleset = (rules || []).filter(rule => Dex.formats.get(rule).exists);
		if (query) result = tooltipValues(query, buildFormat(dex, {name: 'Tooltips', gameType: query.gameType, ruleset}));
	} catch (e) {
		result.error = String(e && e.message);
	}
	postMessage(result);
};
`;

const HOST = `'use strict';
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
const {tooltipValues} = require('${dist}/sim/dex-tooltips');
const {BattleStream} = require('${dist}/sim/battle-stream');
const {TeamValidator} = require('${dist}/sim/team-validator');
const {Teams} = require('${dist}/sim/teams');
let setup = null;
let stream = null;
let format = null;
function stop(message) {
	stream = null;
	postMessage({chunks: ['update\\n' + message.split('\\n').map(line => '|-message|' + line).join('\\n'), 'end\\n{}']});
}
function problemsOf(checked, packed) {
	const team = Teams.unpack(packed);
	return team ? TeamValidator.get(checked).validateTeam(team) : ['The team could not be read.'];
}
function write(line) {
	if (line.startsWith('>start ')) {
		const options = JSON.parse(line.slice(7));
		format = buildFormat(buildDex(options.dex), options.dex.format);
		const battle = stream = new BattleStream();
		(async () => {
			for await (const chunk of battle) postMessage({chunks: [chunk]});
		})().catch(err => {
			if (stream === battle) stop('The battle crashed: ' + String(err && err.message));
		});
	} else if (line.startsWith('>player ')) {
		const [, slot] = line.split(' ', 2);
		const options = JSON.parse(line.slice(9 + slot.length));
		if (format.team) {
			options.team = '';
		} else {
			const problems = problemsOf(format, options.team);
			if (problems) return stop(options.name + "'s team was rejected:\\n" + problems.join('\\n'));
			options.team = Teams.pack(Teams.unpack(options.team));
		}
		line = '>player ' + slot + ' ' + JSON.stringify(options);
	}
	void stream.write(line);
}
function install(next) {
	setup = next;
	for (const id in setup.layers) {
		files['dex-data/' + id + '.json'] = id === setup.hash ?
			JSON.stringify({...JSON.parse(setup.layers[id]), mod: setup.mod}) : setup.layers[id];
	}
	setup.scripts.forEach((scripts, index) => {
		const mod = setup.mod + (index || '');
		const inherit = index + 1 < setup.scripts.length ? setup.mod + (index + 1) : setup.engine;
		for (const name in scripts) {
			let loaded = null;
			modules['/data/mods/' + mod + '/' + name] = () => {
				if (!loaded) {
					new Function('exports', 'require', scripts[name])(loaded = {}, globalThis.require);
					if (name === 'scripts') loaded.Scripts = {...loaded.Scripts, inherit, gen: Dex.mod(setup.engine).gen};
				}
				return loaded;
			};
		}
		Dex.dexes[mod] = new Dex.ModdedDex(mod);
	});
}
function tables() {
	const full = buildDex({hash: setup.hash}).data;
	const base = buildDex({hash: setup.hash}, Dex, setup.engine).data;
	const changed = {};
	for (const table of ['Pokedex', 'Moves', 'Abilities', 'Items', 'TypeChart', 'Learnsets', 'FormatsData']) {
		for (const id in full[table]) {
			if (full[table][id] === base[table][id]) continue;
			const text = JSON.stringify(full[table][id]);
			if (text !== JSON.stringify(base[table][id])) (changed[table] || (changed[table] = {}))[id] = JSON.parse(text);
		}
	}
	return changed;
}
globalThis.onmessage = function (event) {
	const data = event.data;
	if (data.line !== undefined) {
		try {
			if (stream || data.line.startsWith('>start ')) write(data.line);
		} catch (err) {
			stop('The battle could not be run: ' + String(err && err.message));
		}
		return postMessage({done: true});
	}
	if (data.sync) return postMessage({synced: true});
	let result = {rqid: data.query ? data.query.rqid : 0};
	try {
		if (data.setup && (!setup || setup.mod !== data.setup.mod || setup.hash !== data.setup.hash)) install(data.setup);
		if (data.tables) {
			result = {tables: tables()};
		} else if (data.validate) {
			const checked = buildFormat(buildDex(data.validate.dex), data.validate.dex.format);
			result = {problems: checked.team ? [] : problemsOf(checked, data.validate.team) || []};
		} else if (data.query) {
			const ruleset = (data.rules || []).filter(rule => Dex.formats.get(rule).exists);
			result = tooltipValues(data.query, buildFormat(buildDex({hash: setup.hash}), {name: 'Tooltips', gameType: data.query.gameType, ruleset}));
		}
	} catch (err) {
		result.error = String(err && err.message);
	}
	postMessage(result);
};
`;

function bundle(mod, host) {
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
	for (const current of host ? fs.readdirSync(path.join(dist, 'data/mods')) : []) {
		const file = path.join(dist, 'data/mods', current, 'random-teams.js');
		if (fs.existsSync(file)) files[`/data/mods/${current}/random-teams`] = file;
	}
	files['/config/formats'] = path.join(dist, 'config/formats.js');
	for (const name of host ? ['sim/dex-random', 'sim/dex', 'sim/prng', 'sim/teams', 'data/random-battles/gen9/teams'] : []) {
		files[`/${name}`] = path.join(dist, `${name}.js`);
	}
	const table = Object.entries(files).map(([key, file]) => {
		const target = key.endsWith('/learnsets') && !host ? `sim-learnsets:${file}` : file;
		return `\t${JSON.stringify(key)}: () => require(${JSON.stringify(target)}),`;
	});
	return esbuild.build({
		stdin: { contents: host ? HOST : WORKER, resolveDir: dist, sourcefile: 'sim-bundle-worker.js' },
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
				build.onResolve({ filter: /random-teams$|random-battles\/.*\/teams$|factory-(sets|matchups)\.json$/ }, args => (
					host && args.path.endsWith('random-battles/gen9/teams') ? undefined : { path: 'empty', namespace: 'sim' }
				));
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
		for (const host of [false, true]) {
			const { outputFiles: [output] } = await bundle(mod, host);
			const hash = crypto.createHash('sha256').update(output.contents).digest('hex').slice(0, 20);
			const name = `${mod}.${host ? 'host.' : ''}${hash}.js`;
			if (!fs.existsSync(path.join(outDir, name))) {
				fs.writeFileSync(path.join(outDir, name), output.contents);
				fs.writeFileSync(path.join(outDir, `${name}.br`), zlib.brotliCompressSync(output.contents));
			}
			index[host ? `host/${mod}` : mod] = name;
		}
	}
	const before = fs.existsSync(path.join(outDir, 'index.json')) ?
		Object.values(JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'))) : [];
	fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(index));
	const kept = new Set([...before, ...Object.values(index)].flatMap(name => [name, `${name}.br`, 'index.json']));
	for (const file of fs.readdirSync(outDir)) {
		if (!kept.has(file)) fs.unlinkSync(path.join(outDir, file));
	}
	console.log(`Wrote ${Object.keys(index).length} sim bundles to ${outDir}`);
})().catch(e => {
	console.error(e);
	process.exit(1);
});
