import * as crypto from 'crypto';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as zlib from 'zlib';
import { execFile, spawn } from 'child_process';
import { FS, Utils } from '../../lib';
import * as Dexes from './index';
import { folderOf } from './files';

const MAX_PUSH = 64 * 1024 * 1024;
const MAX_FILES = 5000;
const MAX_FILE = 8 * 1024 * 1024;
const DEX_FILES = [
	'dex.json', 'pokedex.ts', 'formats-data.ts', 'learnsets.ts', 'moves.ts', 'abilities.ts', 'items.ts', 'conditions.ts',
	'typechart.ts', 'formats.ts', 'sprites.json', 'random-sets.json', 'random-doubles-sets.json',
];
const MOD_FILE = /^(mods\/[a-z0-9]+\/)?[a-z0-9-]+\.ts$/;
const ROOT_FILE = /^[a-z0-9-]+\.ts$/;
const VERSION_FILE = 'version.txt';

const root = () => Config.dexpath || 'dexes';
const tokens = () => FS(`${root()}/tokens.json`);
const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const pending = new Map<string, (body: string, env: AnyObject) => Promise<string | null>>();
const tickets = new Map<string, { userid: ID, account: string, expires: number }>();
let port = 0;

function git(folder: string, args: string[], env: AnyObject = {}, input?: Buffer) {
	return new Promise<Buffer>((resolve, reject) => {
		const child = execFile('git', ['-C', `${folder}/repo`, ...args], {
			env: { ...process.env, ...env }, encoding: 'buffer', maxBuffer: MAX_PUSH * 2,
		}, (err, stdout, stderr) => (err ? reject(new Error(stderr.toString() || err.message)) : resolve(stdout)));
		child.stdin!.end(input);
	});
}

export function makeToken(userid: ID, account: string) {
	const token = crypto.randomBytes(24).toString('hex');
	const all = JSON.parse(tokens().readIfExistsSync() || '{}');
	all[userid] = { account, hash: hash(token) };
	tokens().parentDir().mkdirpSync();
	tokens().safeWriteSync(JSON.stringify(all, null, '\t') + '\n');
	return token;
}

export function revokeToken(userid: ID) {
	const all = JSON.parse(tokens().readIfExistsSync() || '{}');
	if (!all[userid]) return false;
	delete all[userid];
	tokens().safeWriteSync(JSON.stringify(all, null, '\t') + '\n');
	return true;
}

export function makeTicket(userid: ID, account: string) {
	for (const [key, ticket] of tickets) {
		if (ticket.expires < Date.now()) tickets.delete(key);
	}
	const ticket = crypto.randomBytes(24).toString('hex');
	tickets.set(ticket, { userid, account, expires: Date.now() + 5 * 60 * 1000 });
	return ticket;
}

function login(req: http.IncomingMessage, url: URL) {
	const ticket = tickets.get(url.searchParams.get('ticket') || '');
	if (ticket && ticket.expires > Date.now()) return ticket;
	const [type, encoded] = (req.headers.authorization || '').split(' ');
	if (type !== 'Basic' || !encoded) return null;
	const [name, token] = Utils.splitFirst(Buffer.from(encoded, 'base64').toString(), ':');
	const found = JSON.parse(tokens().readIfExistsSync() || '{}')[toID(name)];
	if (!found || !crypto.timingSafeEqual(Buffer.from(found.hash), Buffer.from(hash(token)))) return null;
	return { userid: toID(name), account: found.account as string };
}

async function extract(folder: string, commit: string, official: boolean, env: AnyObject = {}) {
	const tree = (await git(folder, ['ls-tree', '-r', '-l', '-z', commit], env)).toString().split('\0').filter(Boolean);
	if (tree.length > MAX_FILES) throw new Chat.ErrorMessage(`A dex can have at most ${MAX_FILES} files.`);
	for (const line of tree) {
		const [info, path] = Utils.splitFirst(line, '\t');
		const [mode, , , size] = info.split(/\s+/);
		if (mode !== '100644' || !(DEX_FILES.includes(path) || /^sprites\/[a-z-]+\/[a-z0-9-]+\.(png|gif)$/.test(path) ||
			(official ? MOD_FILE : ROOT_FILE).test(path))) {
			throw new Chat.ErrorMessage(`${path} is not a valid dex file.`);
		}
		if (Number(size) > MAX_FILE) throw new Chat.ErrorMessage(`${path} is over ${MAX_FILE / 1024 / 1024}MB.`);
	}
	const temp = FS(`${os.tmpdir()}/dexpush-${crypto.randomBytes(8).toString('hex')}`);
	await temp.mkdirp();
	const index = { ...env, GIT_INDEX_FILE: `${temp.path}.index` };
	await git(folder, ['read-tree', commit], index);
	await git(folder, [`--work-tree=${temp.path}`, 'checkout-index', '-a'], index);
	await FS(`${temp.path}.index`).unlinkIfExists();
	const head = JSON.parse((await git(folder, ['show', 'HEAD:dex.json'])).toString());
	const dex = JSON.parse(FS(`${temp.path}/dex.json`).readIfExistsSync() || '{}');
	const fields = ['name', 'mod', 'parents', 'description', 'species', 'removed', 'effectlists'];
	if (Object.keys(dex).some(key => !fields.includes(key)) ||
		['name', 'mod', 'parents'].some(key => JSON.stringify(dex[key]) !== JSON.stringify(head[key]))) {
		await temp.rmdir(true);
		throw new Chat.ErrorMessage(`dex.json can only change description, species, removed and effectlists.`);
	}
	return temp;
}

function backend(
	req: http.IncomingMessage, res: http.ServerResponse, folder: string, path: string, env: AnyObject, keep = false
) {
	const url = new URL(req.url!, 'http://localhost');
	const config = {
		'core.hooksPath': `${root()}/.hooks`, 'receive.denyCurrentBranch': 'updateInstead', 'receive.denyNonFastForwards': 'true',
		'receive.denyDeletes': 'true', 'receive.fsckObjects': 'true', 'receive.maxInputSize': `${MAX_PUSH}`,
		'http.receivepack': env.REMOTE_USER ? 'true' : 'false', 'uploadpack.allowFilter': 'true',
	};
	const child = spawn('git', ['http-backend'], {
		env: {
			...process.env, ...env, GIT_PROJECT_ROOT: folder, PATH_INFO: `/repo/${path}`, GIT_HTTP_EXPORT_ALL: '1',
			REQUEST_METHOD: req.method!, QUERY_STRING: url.search.slice(1), CONTENT_TYPE: req.headers['content-type'] || '',
			HTTP_CONTENT_ENCODING: req.headers['content-encoding'] || '', GIT_PROTOCOL: [req.headers['git-protocol'] || ''].join(),
			GIT_CONFIG_COUNT: `${Object.keys(config).length}`,
			...Object.fromEntries(Object.entries(config).flatMap(([key, value], i) => [
				[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value],
			])),
		},
	});
	req.pipe(child.stdin);
	req.on('close', () => child.stdin.end());
	let head = Buffer.alloc(0);
	child.stdout.on('data', (chunk: Buffer) => {
		if (res.headersSent) return res.write(chunk);
		head = Buffer.concat([head, chunk]);
		const end = head.indexOf('\r\n\r\n');
		if (end < 0) return;
		const headers: AnyObject = {};
		for (const line of head.subarray(0, end).toString().split('\r\n')) {
			const [key, value] = Utils.splitFirst(line, ':').map(part => part.trim());
			headers[key.toLowerCase()] = value;
		}
		const status = Number(headers.status?.split(' ')[0]) || 200;
		delete headers.status;
		res.writeHead(status, headers);
		res.write(head.subarray(end + 4));
	});
	return new Promise<void>(resolve => {
		child.on('close', () => {
			if (!res.headersSent) res.writeHead(500);
			if (!keep) res.end();
			resolve();
		});
	});
}

async function receive(req: http.IncomingMessage, res: http.ServerResponse, loaded: Dexes.LoadedDex, user: AnyObject) {
	const folder = folderOf(loaded.row);
	const nonce = crypto.randomBytes(16).toString('hex');
	let landed!: () => void;
	const done = new Promise<void>(resolve => {
		landed = resolve;
	});
	let pushing: Promise<unknown> = Promise.resolve();
	pending.set(nonce, (body, env) => new Promise(answer => {
		pushing = Dexes.pushDex(loaded, user.account, async check => {
			const ref = (await git(folder, ['symbolic-ref', 'HEAD'])).toString().trim();
			const [[from, to, name], ...rest] = body.trim().split('\n').map(line => line.split(' '));
			if (rest.length || name !== ref) throw new Chat.ErrorMessage(`Only ${ref.slice(11)} can be pushed.`);
			if (from !== (await git(folder, ['rev-parse', 'HEAD'])).toString().trim()) {
				throw new Chat.ErrorMessage(`The dex has changed since your last pull.`);
			}
			const temp = await extract(folder, to, loaded.row.official, env);
			try {
				await check(temp.path);
			} finally {
				await temp.rmdir(true);
			}
			answer(null);
			await done;
			if ((await git(folder, ['rev-parse', 'HEAD'])).toString().trim() !== to) {
				throw new Chat.ErrorMessage(`The push failed.`);
			}
		}).catch(e => {
			if (!(e instanceof Chat.ErrorMessage)) Monitor.crashlog(e, 'A dex push');
			answer(e.message);
		});
	}));
	try {
		await backend(req, res, folder, 'git-receive-pack', {
			REMOTE_USER: user.userid, DEX_CHECK: `http://127.0.0.1:${port}/check/${nonce}`,
		}, true);
	} finally {
		pending.delete(nonce);
		landed();
	}
	await pushing;
	res.end();
}

async function checkPush(req: http.IncomingMessage, res: http.ServerResponse, nonce: string) {
	const run = pending.get(nonce);
	if (!run || req.socket.remoteAddress !== '127.0.0.1') return void res.writeHead(404).end();
	let body = '';
	for await (const chunk of req) body += chunk;
	const env = {
		GIT_OBJECT_DIRECTORY: req.headers['x-objects'], GIT_ALTERNATE_OBJECT_DIRECTORIES: req.headers['x-alternates'],
	};
	const error = await run(body, env);
	res.writeHead(error ? 403 : 200).end(error ? `${error}\n` : '');
}

function readZip(data: Buffer) {
	const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
	if (end < 0) throw new Chat.ErrorMessage(`That is not a zip file.`);
	const files = new Map<string, Buffer>();
	let offset = data.readUInt32LE(end + 16);
	for (let i = data.readUInt16LE(end + 10); i > 0; i--) {
		if (data.readUInt32LE(offset) !== 0x02014b50 || files.size >= MAX_FILES) {
			throw new Chat.ErrorMessage(`That zip can't be read.`);
		}
		const method = data.readUInt16LE(offset + 10);
		const size = data.readUInt32LE(offset + 24);
		const nameLength = data.readUInt16LE(offset + 28);
		const name = data.subarray(offset + 46, offset + 46 + nameLength).toString();
		const local = data.readUInt32LE(offset + 42);
		const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
		const raw = data.subarray(start, start + data.readUInt32LE(offset + 20));
		offset += 46 + nameLength + data.readUInt16LE(offset + 30) + data.readUInt16LE(offset + 32);
		if (name.endsWith('/')) continue;
		if (size > MAX_FILE || ![0, 8].includes(method)) throw new Chat.ErrorMessage(`${name} can't be read.`);
		files.set(name, method ? zlib.inflateRawSync(raw, { maxOutputLength: size }) : raw);
	}
	return files;
}

async function upload(req: http.IncomingMessage, res: http.ServerResponse, loaded: Dexes.LoadedDex, user: AnyObject) {
	const folder = folderOf(loaded.row);
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > MAX_PUSH) return void res.writeHead(413).end(`That zip is too big.\n`);
		chunks.push(chunk);
	}
	try {
		const files = readZip(Buffer.concat(chunks));
		const head = (await git(folder, ['rev-parse', 'HEAD'])).toString().trim();
		if (files.get(VERSION_FILE)?.toString().trim() !== head) {
			throw new Chat.ErrorMessage(`${loaded.row.name} has changed since that zip was downloaded.`);
		}
		files.delete(VERSION_FILE);
		const index = { GIT_INDEX_FILE: `${os.tmpdir()}/dexzip-${crypto.randomBytes(8).toString('hex')}.index` };
		for (const [path, data] of files) {
			if (!DEX_FILES.includes(path) && !/^sprites\/[a-z-]+\/[a-z0-9-]+\.(png|gif)$/.test(path) &&
				!(loaded.row.official ? MOD_FILE : ROOT_FILE).test(path)) {
				throw new Chat.ErrorMessage(`${path} is not a valid dex file.`);
			}
			const blob = (await git(folder, ['hash-object', '-w', '--stdin'], {}, data)).toString().trim();
			await git(folder, ['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], index);
		}
		const tree = (await git(folder, ['write-tree'], index)).toString().trim();
		await FS(index.GIT_INDEX_FILE).unlinkIfExists();
		const commit = (await git(folder, ['commit-tree', tree, '-p', head, '-m', 'upload'], {
			GIT_AUTHOR_NAME: user.userid, GIT_AUTHOR_EMAIL: user.userid,
			GIT_COMMITTER_NAME: 'Pokemon Showdown', GIT_COMMITTER_EMAIL: 'server',
		})).toString().trim();
		await Dexes.pushDex(loaded, user.account, async check => {
			const temp = await extract(folder, commit, loaded.row.official);
			try {
				await check(temp.path);
			} finally {
				await temp.rmdir(true);
			}
			await git(folder, ['read-tree', '-u', '-m', 'HEAD', commit]);
			await git(folder, ['update-ref', 'HEAD', commit, head]);
		});
		res.writeHead(200).end(`${commit}\n`);
	} catch (e: any) {
		const known = e instanceof Chat.ErrorMessage;
		res.writeHead(known ? 400 : 500).end(`${known ? e.message : 'That upload failed.'}\n`);
	}
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
	const url = new URL(req.url!, 'http://localhost');
	if (url.pathname.startsWith('/check/') && req.method === 'POST') return checkPush(req, res, url.pathname.slice(7));
	const [, num, kind, path] = /^\/(?:[^/]*-)?([0-9]+)\.(git|zip)(?:\/(.*))?$/.exec(url.pathname) || [];
	const loaded = num && Dexes.dexes.get(`d${num}` as ID);
	const service = path === 'info/refs' ? url.searchParams.get('service') : path;
	const user = login(req, url);
	if (!loaded || (kind === 'git' && !['git-upload-pack', 'git-receive-pack'].includes(service!))) {
		return void res.writeHead(404).end();
	}
	const write = service === 'git-receive-pack' || (kind === 'zip' && req.method === 'POST');
	const allowed = write ? !!user && (loaded.row.ownerid === user.account || loaded.editors.has(user.account)) :
		Dexes.listed(loaded, user?.account || null);
	if (!allowed) {
		return void res.writeHead(user ? 403 : 401, user ? {} : { 'WWW-Authenticate': 'Basic realm="dexes"' }).end();
	}
	const folder = folderOf(loaded.row);
	if (kind === 'zip' && req.method === 'POST') return upload(req, res, loaded, user!);
	if (kind === 'zip') {
		const head = (await git(folder, ['rev-parse', 'HEAD'])).toString().trim();
		const zip = await git(folder, ['archive', '--format=zip', `--add-virtual-file=${VERSION_FILE}:${head}\n`, 'HEAD']);
		return void res.writeHead(200, {
			'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${Dexes.refOf(loaded.row.dexid)}.zip"`,
		}).end(zip);
	}
	if (path === 'git-receive-pack') return receive(req, res, loaded, user!);
	return backend(req, res, folder, path, write ? { REMOTE_USER: user!.userid } : {});
}

export function listen(listenPort: number) {
	FS(`${root()}/.hooks`).mkdirpSync();
	FS(`${root()}/.hooks/pre-receive`).writeSync(
		`#!/bin/sh\nexec curl -sS --fail-with-body --data-binary @- -H "X-Objects: $GIT_OBJECT_DIRECTORY" ` +
		`-H "X-Alternates: $GIT_ALTERNATE_OBJECT_DIRECTORIES" "$DEX_CHECK"\n`
	);
	fs.chmodSync(`${root()}/.hooks/pre-receive`, 0o755);
	const server = http.createServer((req, res) => {
		handle(req, res).catch(err => {
			Monitor.crashlog(err, 'A dex git request');
			if (!res.headersSent) res.writeHead(500);
			res.end();
		});
	});
	return new Promise<http.Server>(resolve => {
		server.listen(listenPort, '127.0.0.1', () => {
			port = (server.address() as AnyObject).port;
			resolve(server);
		});
	});
}
