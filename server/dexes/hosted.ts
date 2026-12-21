import * as crypto from 'crypto';
import * as zlib from 'zlib';
import { FS, Streams, Utils } from '../../lib';
import { PRNG } from '../../sim/prng';

const LINES = new Set([
	'', 'split', 'player', 'teamsize', 'gametype', 'gen', 'tier', 'rule', 'clearpoke', 'poke', 'teampreview', 'start',
	'turn', 'upkeep', 'move', 'switch', 'drag', 'detailschange', 'replace', 'swap', 'cant', 'faint', 't:', 'message',
	'done', 'dex', 'showteam', 'updatepoke', 'bigerror',
]);
const SLOTS = ['p1', 'p2', 'p3', 'p4'];
const HOST = 'p1';
const REQUESTED = new Set(['requestlog', 'requestexport', 'requestteam']);
const RESEEDED = `|message|The battle's RNG was reset.`;
const MARKUP: { [char: string]: string } = { '<': '\u2039', '>': '\u203A', '"': '\u201D', '`': '\u2019' };
const HIDDEN = ['__proto__', 'constructor', 'prototype'];
const MAX_DEPTH = 8;
const MAX_LINES = 1000;
const MAX_LINE_LENGTH = 20000;
const MAX_CHUNKS = 20000;
const MAX_SIZE = 5 * 1024 * 1024;
const MAX_REBUILDS = 5;
const START_TIMEOUT = 60 * 1000;
const RETURN_TIMEOUT = 60 * 1000;
const SILENCE_TIMEOUT = 120 * 1000;
const CHECK_INTERVAL = 1000;

const plain = (text: string) => text.replace(/[<>"`]/g, char => MARKUP[char]);

function plainValue(value: unknown, depth = 0): unknown {
	if (typeof value === 'string') return plain(value);
	if (typeof value === 'number' || typeof value === 'boolean') return value;
	if (!value || typeof value !== 'object' || depth > MAX_DEPTH) return null;
	if (Array.isArray(value)) return value.map(item => plainValue(item, depth + 1));
	return Object.fromEntries(Object.entries(value).filter(([key]) => !HIDDEN.includes(key))
		.map(([key, item]) => [plain(key), plainValue(item, depth + 1)]));
}

export class HostedStream extends Streams.ObjectReadWriteStream<string> {
	readonly room: GameRoom;
	readonly hostid: ID;
	readonly setup: () => AnyObject;
	connection: Connection | null = null;
	checker: Connection | null = null;
	frozen: { setup: AnyObject, text: string, path: string } | null = null;
	names: { [slot: string]: string } = {};
	avatars: { [slot: string]: string } = {};
	log: string[] = [];
	held: { [slot: string]: string } = {};
	owing = new Set<string>();
	released = false;
	readonly hash = crypto.createHash('sha256');
	digest = '';
	received = 0;
	skipped = 0;
	rebuilds = 0;
	chunks = 0;
	size = 0;
	turns = 0;
	awaited = 0;
	left = 0;
	finished = false;
	readonly created = Date.now();
	readonly timer: NodeJS.Timeout;
	constructor(room: GameRoom, hostid: ID, setup: () => AnyObject) {
		super();
		this.room = room;
		this.hostid = hostid;
		this.setup = setup;
		this.timer = setInterval(() => this.check(), CHECK_INTERVAL);
	}
	override _write(line: string) {
		const [type, slot, rest] = Utils.splitFirst(line.slice(1), ' ', 2);
		if (type === 'forcelose') return this.finish(this.names[Object.keys(this.names).find(other => other !== slot)!] || '');
		if (type === 'forcewin') return this.finish(this.names[slot] || '');
		if (type === 'forcetie' || type === 'tiebreak') return this.finish('');
		if (REQUESTED.has(type)) return this.push('requesteddata');
		if (this.finished || line.includes('\n')) return;
		if (type === 'start') {
			const options = JSON.parse(line.slice(7));
			this.forward(`>start ${JSON.stringify({ ...options, seed: options.seed || PRNG.generateSeed() })}`);
		} else if (type === 'player' && rest) {
			const options = JSON.parse(rest);
			if (options.name) this.names[slot] = options.name;
			this.avatars[slot] = `${options.avatar || ''}`;
			this.forward(`>player ${slot} ${JSON.stringify({ ...options, seed: options.seed || PRNG.generateSeed() })}`);
		} else if (SLOTS.includes(type)) {
			if (slot === 'undo') {
				delete this.held[type];
				return;
			}
			if (!this.owing.has(type)) return;
			this.held[type] = line;
			if ([...this.owing].some(other => !this.held[other])) return;
			this.forward(`>reseed ${PRNG.generateSeed()}`);
			for (const other of SLOTS) {
				if (this.held[other]) this.forward(this.held[other]);
			}
			this.released = Object.keys(this.held).some(other => other !== HOST);
			this.held = {};
			this.owing.clear();
		}
	}
	override _destroy() {
		clearInterval(this.timer);
	}
	forward(line: string) {
		this.log.push(line);
		this.awaited ||= Date.now();
		this.connection?.sendTo(this.room.roomid, `|sim|${line}`);
	}
	check() {
		if (this.finished) return clearInterval(this.timer);
		const roomid = this.room.roomid;
		if (this.connection && (!this.connection.user || !this.connection.inRooms.has(roomid))) {
			this.connection = null;
			this.left = Date.now();
			this.push(`update\n|-message|This battle runs in ${this.hostName()}'s browser, which disconnected. ` +
				`They have a minute to come back.`);
		}
		if (this.connection) {
			if (this.awaited && Date.now() - this.awaited > SILENCE_TIMEOUT) {
				this.lose(`${this.hostName()} lost because their browser, which runs this battle, stopped responding.`);
			}
			return;
		}
		const host = Users.get(this.hostid)?.connections.find(connection => connection.inRooms.has(roomid));
		if (!host) {
			if (this.left ? Date.now() - this.left > RETURN_TIMEOUT : Date.now() - this.created > START_TIMEOUT) {
				this.lose(`${this.hostName()} lost because their browser, which runs this battle, left.`);
			}
			return;
		}
		if (++this.rebuilds > MAX_REBUILDS) {
			return this.lose(`${this.hostName()} lost because their browser, which runs this battle, left too many times.`);
		}
		try {
			this.begin(host);
		} catch (err: any) {
			this.stop(`The battle could not start: ${err.message}`);
		}
	}
	hostName() {
		return this.names[HOST] || this.hostid;
	}
	guests() {
		return SLOTS.filter(slot => slot !== HOST && this.names[slot]).map(slot => this.names[slot]);
	}
	stop(message: string) {
		if (this.finished) return;
		this.push(`update\n|-message|${message}`);
		this.finish('');
	}
	lose(message: string) {
		if (this.finished) return;
		this.push(`update\n|-message|${message}`);
		this.finish(this.guests().length === 1 && this.frozen ? this.guests()[0] : '');
	}
	finish(winner: string, score: number[] = []) {
		if (this.finished) return;
		this.finished = true;
		this.digest = this.hash.digest('hex');
		this.push(`update\n${winner ? `|win|${winner}` : '|tie'}`);
		this.push(`end\n${JSON.stringify({
			winner, seed: [], turns: this.turns, p1: this.names.p1, p2: this.names.p2, p3: this.names.p3, p4: this.names.p4,
			p1team: [], p2team: [], p3team: [], p4team: [], score, inputLog: [],
		})}`);
		const guest = this.guests()
			.map(name => Users.get(name)?.connections.find(connection => connection.inRooms.has(this.room.roomid)))
			.find(Boolean);
		if (!guest || !this.frozen || !this.received) return;
		this.checker = guest;
		this.publish();
		const check = { ...this.frozen.setup, chunks: this.received, log: this.log };
		guest.sendTo(this.room.roomid, `|hostcheck|${JSON.stringify(check)}`);
	}
	publish() {
		if (!FS(this.frozen!.path).existsSync()) FS(this.frozen!.path).writeSync(zlib.brotliCompressSync(this.frozen!.text));
	}
	begin(connection: Connection) {
		if (!this.frozen) {
			const { text, path, ...setup } = this.setup();
			this.frozen = { setup, text, path };
		}
		this.publish();
		connection.sendTo(this.room.roomid, `|hostbattle|${JSON.stringify(this.frozen.setup)}`);
		this.connection = connection;
		this.skipped = this.received;
		this.left = 0;
		this.awaited = this.owing.size ? 0 : Date.now();
		for (const line of this.log) connection.sendTo(this.room.roomid, `|sim|${line}`);
	}
	confirm(connection: Connection, digest: string) {
		if (connection !== this.checker) throw new Chat.ErrorMessage(`This battle is not waiting for your check.`);
		this.checker = null;
		if (digest === this.digest) return;
		this.room.add(
			`|-message|This battle could not be confirmed: ${connection.user.name}'s browser got a different battle ` +
			`from the same choices than ${this.hostName()}'s browser, which ran it.`
		).update();
	}
	accept(connection: Connection, chunks: unknown) {
		if (connection !== this.connection) throw new Chat.ErrorMessage(`Only this battle's host can run it.`);
		if (this.finished) return;
		if (!Array.isArray(chunks)) return this.stop(`The battle ended because its host sent something unreadable.`);
		for (const chunk of chunks) {
			if (typeof chunk !== 'string') return this.stop(`The battle ended because its host sent something unreadable.`);
			if (this.skipped) {
				this.skipped--;
				continue;
			}
			const lines = chunk.split('\n');
			if (++this.chunks > MAX_CHUNKS || (this.size += chunk.length) > MAX_SIZE || lines.length > MAX_LINES ||
				lines.some(line => line.length > MAX_LINE_LENGTH)) {
				return this.stop(`The battle ended because its host sent too much.`);
			}
			this.received++;
			this.hash.update(`${lines.filter(line => !line.startsWith('|t:|')).join('\n')}\n\n`);
			if (lines[0] === 'update') {
				const kept = this.update(lines.slice(1));
				if (kept.length) this.push(`update\n${kept.join('\n')}`);
			} else if (lines[0] === 'sideupdate') {
				const line = lines.length === 3 && this.names[lines[1]] && this.sideupdate(lines[1], lines[2]);
				if (line) this.push(`sideupdate\n${lines[1]}\n${line}`);
			} else if (lines[0] === 'end') {
				let data: AnyObject | null = null;
				try {
					data = JSON.parse(lines[1]);
				} catch {}
				const winner = data && typeof data.winner === 'string' && Object.values(this.names).includes(data.winner) ?
					data.winner : '';
				const score = data && Array.isArray(data.score) && data.score.length <= 4 &&
					data.score.every((part: unknown) => typeof part === 'number') ? data.score : [];
				return this.finish(winner, score);
			}
		}
	}
	allowed(line: string) {
		const [, type, slot] = line.split('|');
		if (!line.startsWith('|') || line === RESEEDED || !(LINES.has(type) || /^-[a-z]+$/.test(type))) return false;
		if (type === 'player') return !!this.names[slot];
		if (type === 'dex') return /^[a-z0-9]+$/.test(slot);
		return true;
	}
	shown(line: string) {
		const [, type, slot, name] = line.split('|');
		return type === 'player' && name ? `|player|${slot}|${this.names[slot]}|${this.avatars[slot]}|` : plain(line);
	}
	update(lines: string[]) {
		const kept = [];
		for (let i = 0; i < lines.length; i++) {
			if (lines[i].startsWith('|split|')) {
				const group = lines.slice(i, i + 3);
				if (group.length === 3 && /^\|split\|p[1-4]$/.test(group[0]) && group.every(line => this.allowed(line))) {
					kept.push(...group.map(plain));
				}
				i += 2;
			} else if (this.allowed(lines[i])) {
				if (lines[i].startsWith('|turn|')) this.turns = parseInt(lines[i].slice(6)) || this.turns;
				kept.push(this.shown(lines[i]));
			}
		}
		return kept;
	}
	owe(slot: string) {
		this.owing.add(slot);
		this.awaited = 0;
	}
	sideupdate(slot: string, line: string) {
		if (line.startsWith('|error|[')) {
			if (line.includes(`Can't undo`)) return plain(line);
			if (slot !== HOST || !this.released) {
				this.owe(slot);
				return plain(line);
			}
			this.push(`update\n|-message|${this.hostName()}'s choice was not possible, so the first possible one was made for them.`);
			this.forward(`>${slot} default`);
			return '';
		}
		if (!line.startsWith('|request|')) return '';
		try {
			const request = JSON.parse(line.slice(9));
			if (!request || typeof request !== 'object' || Array.isArray(request)) return '';
			if (request.update) return slot === HOST && this.released ? '' : `|request|${JSON.stringify(plainValue(request))}`;
			this.released = false;
			if (request.wait) {
				this.owing.delete(slot);
			} else {
				this.owe(slot);
			}
			return `|request|${JSON.stringify(plainValue(request))}`;
		} catch {
			return '';
		}
	}
}
