'use strict';

const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const esbuild = require('esbuild');

const dist = path.resolve(__dirname, '../dist');
const outDir = path.resolve(process.argv[2] || 'dexes/built/sim');
const mods = fs.readdirSync(path.join(dist, 'data/mods'));
const gens = mods.filter(mod => /^gen[1-8]$/.test(mod));

const STUBS = {
	'fs': `const files = {};
module.exports = {files, readdirSync: () => ${JSON.stringify(mods)}, existsSync: () => false,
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
	'zlib': `module.exports = {brotliDecompressSync: text => text};`,
	'node:util': `module.exports = {isDeepStrictEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b)};`,
	'lib': `module.exports = {Utils: require(${JSON.stringify(path.join(dist, 'lib/utils.js'))}).Utils, Streams: require(${JSON.stringify(path.join(dist, 'lib/streams.js'))})};`,
	'missing': `const error = new Error('Cannot find module'); error.code = 'MODULE_NOT_FOUND'; throw error;`,
	'empty': `module.exports = {};`,
};

const WORKER = `'use strict';
const modules = globalThis.simModules = {...require('sim-modules'), ...globalThis.simModules};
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
function define(mod, code) {
	for (const name in code) {
		const key = '/data/mods/' + mod + '/' + name;
		if (modules[key]) continue;
		let loaded = null;
		modules[key] = () => {
			if (!loaded) {
				loaded = {exports: {}};
				new Function('module', 'exports', 'require', code[name])(loaded, loaded.exports, id => globalThis.require(resolve('/data/mods/' + mod, id)));
			}
			return loaded.exports;
		};
	}
	if (!Dex.dexes[mod]) Dex.dexes[mod] = new Dex.ModdedDex(mod);
}
function install(next) {
	setup = next;
	for (const id in setup.layers) {
		const {code} = JSON.parse(setup.layers[id]);
		for (const mod in code) define(mod, code[mod]);
		files['dexes/built/data/' + id + '.json.br'] = setup.mod && id === setup.hash ?
			JSON.stringify({...JSON.parse(setup.layers[id]), mod: setup.mod}) : setup.layers[id];
	}
	(setup.scripts || []).forEach((scripts, index) => {
		const inherit = index + 1 < setup.scripts.length ? setup.mod + (index + 1) : setup.engine;
		define(setup.mod + (index || ''), {
			...scripts,
			scripts: scripts.scripts + '\\nexports.Scripts = {...exports.Scripts, inherit: ' + JSON.stringify(inherit) + ', gen: ' + Dex.mod(setup.engine).gen + '};',
		});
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
		if (data.setup) buildDex({hash: setup.hash});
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

const DATA = {};
const EXTRA = {};
for (const [folder, dir] of [['/data', 'data'], ...gens.map(mod => [`/data/mods/${mod}`, `data/mods/${mod}`]), ['/sim', 'sim']]) {
	for (const file of fs.readdirSync(path.join(dist, dir))) {
		if (!file.endsWith('.js')) continue;
		const name = file.slice(0, -3);
		(['learnsets', 'random-teams', 'dex-random'].includes(name) ? EXTRA : DATA)[`${folder}/${name}`] = path.join(dist, dir, file);
	}
}
DATA['/config/formats'] = path.join(dist, 'config/formats.js');
EXTRA['/data/random-battles/gen9/teams'] = path.join(dist, 'data/random-battles/gen9/teams.js');

const table = files => `{\n${Object.entries(files).map(([key, file]) => `\t${JSON.stringify(key)}: () => require(${JSON.stringify(file)}),`).join('\n')}\n}`;
const LEARNSETS = `() => ({Learnsets: ${JSON.stringify(Object.fromEntries(
	Object.keys(require(path.join(dist, 'data/learnsets.js')).Learnsets).map(id => [id, {}])
))}})`;

function bundle(host) {
	return esbuild.build({
		stdin: { contents: host ? `globalThis.simModules = ${table(EXTRA)};` : WORKER, resolveDir: dist, sourcefile: host ? 'host.js' : 'sim.js' },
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
				build.onResolve({ filter: host ? /^\.\.?\// : /\/dex-random$/ }, args => {
					const file = `/${path.relative(dist, path.resolve(args.resolveDir, args.path))}`;
					const name = [file, `${file}/index`].find(key => (host ? DATA : EXTRA)[key]);
					return name ? { path: name, namespace: 'shared' } : undefined;
				});
				build.onLoad({ filter: /.*/, namespace: 'shared' }, args => ({
					contents: `module.exports = globalThis.simModules[${JSON.stringify(args.path)}]();`,
				}));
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
					contents: args.path === 'modules' ? `module.exports = ${table(DATA).slice(0, -1)}\t"/data/learnsets": ${LEARNSETS},\n};` : STUBS[args.path] || STUBS.empty,
					resolveDir: dist,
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
	for (const host of [false, true]) {
		const { outputFiles: [output] } = await bundle(host);
		fs.writeFileSync(path.join(outDir, `${host ? 'host' : 'sim'}.js.br`), zlib.brotliCompressSync(output.contents));
	}
	console.log(`Wrote the sim to ${outDir}`);
})().catch(e => {
	console.error(e);
	process.exit(1);
});
