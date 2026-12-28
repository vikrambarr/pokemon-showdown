import * as crypto from 'crypto';
import { transform } from 'esbuild';
import { Streams, Utils } from '../lib';
import { decrypt, encrypt } from '../lib/cipher';
import type { ProcessManager, ProcessWrapper } from '../lib/process-manager';
import { PRNG } from '../sim/prng';

const MAX_CHUNKS = 10000;
const MAX_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 20;
const MAX_DEXES = 100;
const MAX_PULLS = 20;
const IMAGE = /^(sprites|fields)\/[a-z0-9/-]+\.(png|gif)$/;
const PULL = /((?:inherit: |\.mod\()"|require\("\.\.\/(?=[\w-]+\/[\w-]+\/))([\w-]+\/[\w-]+)/g;
const BATTLE_LINE = /^\|($|(-[a-z]+|split|player|teamsize|gametype|gen|tier|rule|clearpoke|poke|teampreview|start|turn|upkeep|move|switch|drag|detailschange|replace|swap|cant|faint|t:|done|showteam|updatepoke|win|tie)(\||$))/;

interface DexSource {
	version: string;
	mod: string;
	title: string;
	base: string;
	files: { [name: string]: string };
	images: string[];
	formats: string[];
	pulls?: CustomDex[];
}

interface CustomDex extends DexSource {
	pulls: CustomDex[];
}

const dexes: { [key: string]: CustomDex } = {};
const sources: { [key: string]: DexSource } = {};
const sentDexes = new WeakMap<ProcessWrapper, { [mod: string]: CustomDex }>();

const findMod = (link: string) => (
	Object.keys(Config.dexes).find(mod => Config.dexes[mod].toLowerCase() === link.toLowerCase())
);

async function get(url: string) {
	const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
	if (!response.ok) throw new Error(`${response.status} ${url}`);
	return response.text();
}

async function download(link: string, key: string, version: string): Promise<DexSource> {
	const { tree } = JSON.parse(await get(`https://api.github.com/repos/${link}/git/trees/${version}?recursive=1`));
	const base = `https://raw.githubusercontent.com/${link}/${version}`;
	const files: { [name: string]: string } = {};
	let source = '';
	let size = 0;
	const paths: string[] = tree.filter((file: AnyObject) => (
		/^([a-z-]+\.ts|random-battles\/[a-z0-9-]+\.(ts|json))$/.test(file.path) && (size += file.size) < MAX_SIZE
	)).slice(0, MAX_FILES).map((file: AnyObject) => file.path);
	await Promise.all(paths.map(async sourcefile => {
		const text = await get(`${base}/${sourcefile}`);
		const name = sourcefile.replace(/\.ts$/, '');
		files[name] = await transform(text, { loader: name === sourcefile ? 'json' : 'ts', format: 'cjs', sourcefile })
			.then(result => result.code, err => `throw new SyntaxError(${JSON.stringify(err.message)})`);
		if (name === 'formats') source = text;
	}));
	const images = tree.map((file: AnyObject) => file.path).filter((file: string) => IMAGE.test(file));
	if (!key.includes('/')) return { version, mod: key, title: '', base, files, images, formats: [] };
	const names = [...source.matchAll(/^[\t {]*name: ["']\[Gen ([1-9])[^\]\n]*\] (\w[\w .()-]*)["']/gm)];
	const title = `[Gen ${names[0][1]} ${link}]`;
	const formats = names.map(([, , name]) => `${title} ${name}`);
	return { version, mod: toID(title), title, base, files, images, formats };
}

async function update(link: string, key: string, seen: Map<string, CustomDex | undefined>) {
	const refs = await get(`https://github.com/${link}/info/refs?service=git-upload-pack`);
	const version = /([0-9a-f]{40}) HEAD/.exec(refs)![1];
	if (sources[key]?.version !== version) Object.assign(sources, { [key]: await download(link, key, version) });
	const source = sources[key];

	const pulled: { [link: string]: CustomDex } = {};
	for (const [, , pull] of Object.values(source.files).flatMap(file => [...file.matchAll(PULL)])) {
		const dex = await load(pull, seen);
		if (dex) pulled[pull] = dex;
	}
	const pulls = [...new Set(Object.values(pulled).flatMap(dex => [...dex.pulls, dex]))];
	if (source.pulls?.length === pulls.length && pulls.every((dex, i) => dex === source.pulls![i])) return;
	source.pulls = pulls;

	const files: { [name: string]: string } = {};
	for (const name in source.files) {
		files[name] = source.files[name].replace(PULL, (text, start, pull) => start + (pulled[pull]?.mod || pull));
	}
	let { formats } = source;
	if (key.includes('/')) {
		const [oldest, ...others] = Object.keys(dexes).filter(other => other.includes('/'));
		if (others.length >= MAX_DEXES) {
			delete dexes[oldest];
			delete sources[oldest];
			delete Dex.formats.custom[oldest];
		}
		Dex.formats.custom[key] = formats.map(name => ({
			name, customDex: key, isHosted: true,
			rated: false, searchShow: false, challengeShow: false, tournamentShow: false,
		}));
		Dex.formats.reload();
	} else {
		for (const dex of pulls) {
			if (dex.title) Dex.setMod(dex.mod, dex.files, true);
		}
		Dex.setMod(key, files);
		formats = Dex.formats.custom[key].flatMap(format => ('name' in format ? format.name : []));
	}
	dexes[key] = { ...source, files, formats, pulls };
}

async function load(link: string, seen: Map<string, CustomDex | undefined>) {
	const mod = findMod(link);
	const key = mod || link.toLowerCase();
	if (!seen.has(key) && (mod || seen.size < Object.keys(Config.dexes).length + MAX_PULLS)) {
		seen.set(key, undefined);
		await update(link, key, seen).catch(err => {
			if (!mod) throw err;
			Monitor.warn(`${mod}: ${err.stack}`);
		});
		seen.set(key, dexes[key]);
	}
	return seen.get(key);
}

export async function getDex(target: string): Promise<CustomDex | undefined> {
	const [, link] = /^(?:\[Gen [1-9] )?([\w-]+\/[\w-]+)/.exec(target) || [];
	if (!link) return dexes[Dex.formats.get(target).customDex!];
	return load(link, new Map(Object.keys(Config.dexes).map(mod => [mod, dexes[mod]])));
}

export async function refresh() {
	const old = { ...dexes };
	const seen = new Map<string, CustomDex | undefined>();
	for (const link of Object.values<string>(Config.dexes)) await load(link, seen);
	if (Object.keys(Config.dexes).every(mod => dexes[mod] === old[mod])) return;
	Rooms.global.formatList = '';
	Rooms.global.sendAll(Rooms.global.formatListText);
}

export function sendDex(PM: ProcessManager, { customDex, isHosted }: Format) {
	if (!customDex || isHosted) return;
	const dex = dexes[customDex];
	for (const process of PM.processes) {
		const sent = sentDexes.get(process) || {};
		if (sent[customDex] === dex) continue;
		for (const part of [...dex.pulls, dex]) {
			if (sent[part.mod] === part) continue;
			process.getProcess().send(`EVAL\n\nDex.setMod('${part.mod}', ${JSON.stringify(part.files)}${part.title && ', true'})`);
			sent[part.mod] = part;
		}
		sentDexes.set(process, sent);
	}
}

export class HostedStream extends Streams.ObjectReadWriteStream<string> {
	readonly room: GameRoom;
	readonly dex: CustomDex;
	readonly log: string[] = [];
	readonly names: { [slot: string]: string } = {};
	host: Connection | null = null;
	key: Uint8Array | null = null;
	received = 0;
	held: { [slot: string]: string } = {};
	constructor(room: GameRoom, mod: string) {
		super();
		this.room = room;
		this.dex = dexes[mod];
	}
	override _write(line: string) {
		const [type, slot, json] = Utils.splitFirst(line.slice(1), ' ', 2);
		if (type.startsWith('request')) return this.push('requesteddata\n');
		if (type.startsWith('force') || type === 'tiebreak') {
			const winner = this.names[type === 'forcelose' ? (slot === 'p1' ? 'p2' : 'p1') : slot];
			this.push(`update\n${winner ? `|win|${winner}` : `|tie`}`);
			return this.end(winner);
		}
		if (type === 'start') {
			this.forward(`>start ${JSON.stringify({ seed: PRNG.generateSeed(), ...JSON.parse(line.slice(7)) })}`);
		} else if (type === 'player') {
			const options = { seed: PRNG.generateSeed(), ...JSON.parse(json) };
			this.names[slot] = options.name || this.names[slot];
			this.forward(`>player ${slot} ${JSON.stringify(options)}`);
		} else if (slot === 'undo') {
			delete this.held[type];
		} else if (/^p[1-4]$/.test(type)) {
			this.held[type] = line;
			if (!this.room.battle!.players.every(player => player.request.isWait || this.held[player.slot])) return;
			this.forward(`>reseed ${PRNG.generateSeed()}`);
			for (const choice of Object.values(this.held)) this.forward(choice);
			this.held = {};
		}
	}
	forward(line: string) {
		this.log.push(line);
		this.send(this.log.length - 1);
	}
	send(index: number) {
		if (this.key) this.host!.sendTo(this.room, `|sim|${encrypt(this.key, 0, index, this.log[index])}`);
	}
	connect(connection: Connection) {
		this.host = connection;
		this.key = null;
		connection.sendTo(this.room, `|sim|new`);
	}
	receive(connection: Connection, index: number, data: string) {
		if (connection !== this.host) return;
		if (index < 0) {
			const ecdh = crypto.createECDH('prime256v1');
			connection.sendTo(this.room, `|sim|key|${ecdh.generateKeys('hex')}`);
			this.key = new Uint8Array(ecdh.computeSecret(data, 'hex'));
			for (const i of this.log.keys()) this.send(i);
		}
		if (!this.key || index !== this.received || index > MAX_CHUNKS || this.room.battle!.ended) return;
		const [type, ...lines] = decrypt(this.key, 1, index, data).replace(/[<>`]|\\"/g, '').split('\n');
		if (!['update', 'sideupdate', 'end'].includes(type)) return;
		this.received++;
		if (type === 'update') {
			this.push(['update', ...lines.filter(line => BATTLE_LINE.test(line)).map(line => line.replace(/"/g, ''))].join('\n'));
		} else if (type === 'end') {
			this.end(JSON.parse(lines[0]).winner);
		} else if (/^p[1-4]$/.test(lines[0]) && /^\|(request|error)\|/.test(lines[1])) {
			if (lines[1].startsWith('|request|')) JSON.parse(lines[1].slice(9));
			this.push(`sideupdate\n${lines[0]}\n${lines[1]}`);
		}
	}
	end(winner = '') {
		this.push(`end\n${JSON.stringify({ winner, score: [], inputLog: [] })}`);
	}
}
