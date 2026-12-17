import { Streams, Utils } from '../../lib';

const LINES = new Set([
	'', 'split', 'player', 'teamsize', 'gametype', 'gen', 'tier', 'rule', 'clearpoke', 'poke', 'teampreview', 'start',
	'turn', 'upkeep', 'move', 'switch', 'drag', 'detailschange', 'replace', 'swap', 'cant', 'faint', 't:', 'message',
	'done', 'dex', 'showteam', 'updatepoke', 'bigerror',
]);
const FORWARDED = new Set(['start', 'player', 'p1', 'p2', 'p3', 'p4']);
const REQUESTED = new Set(['requestlog', 'requestexport', 'requestteam']);
const MAX_LINES = 1000;
const MAX_LINE_LENGTH = 20000;
const MAX_CHUNKS = 20000;
const MAX_SIZE = 5 * 1024 * 1024;
const START_TIMEOUT = 60 * 1000;
const CHECK_INTERVAL = 1000;

export class HostedStream extends Streams.ObjectReadWriteStream<string> {
	readonly room: GameRoom;
	readonly hostid: ID;
	readonly setup: () => AnyObject;
	connection: Connection | null = null;
	names: { [slot: string]: string } = {};
	waiting: string[] = [];
	chunks = 0;
	size = 0;
	turns = 0;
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
		if (type === 'player' && rest) {
			const name = JSON.parse(rest).name;
			if (name) this.names[slot] = name;
		}
		if (type === 'forcelose') return this.finish(this.names[Object.keys(this.names).find(other => other !== slot)!] || '');
		if (type === 'forcewin') return this.finish(this.names[slot] || '');
		if (type === 'forcetie' || type === 'tiebreak') return this.finish('');
		if (REQUESTED.has(type)) return this.push('requesteddata');
		if (!FORWARDED.has(type) || line.includes('\n')) return;
		if (this.connection) {
			this.connection.sendTo(this.room.roomid, `|sim|${line}`);
		} else {
			this.waiting.push(line);
		}
	}
	override _destroy() {
		clearInterval(this.timer);
	}
	check() {
		if (this.finished) return clearInterval(this.timer);
		const roomid = this.room.roomid;
		if (!this.connection) {
			const host = Users.get(this.hostid)?.connections.find(connection => connection.inRooms.has(roomid));
			if (!host) {
				if (Date.now() - this.created > START_TIMEOUT) this.stop(`The battle ended because its host left.`);
				return;
			}
			try {
				this.begin(host);
			} catch (err: any) {
				this.stop(`The battle could not start: ${err.message}`);
			}
		} else if (!this.connection.user || !this.connection.inRooms.has(roomid)) {
			this.stop(`The battle ended because its host left.`);
		}
	}
	stop(message: string) {
		if (this.finished) return;
		this.push(`update\n|-message|${message}`);
		this.finish('');
	}
	finish(winner: string, score: number[] = []) {
		if (this.finished) return;
		this.finished = true;
		this.push(`update\n${winner ? `|win|${winner}` : '|tie'}`);
		this.push(`end\n${JSON.stringify({
			winner, seed: [], turns: this.turns, p1: this.names.p1, p2: this.names.p2, p3: this.names.p3, p4: this.names.p4,
			p1team: [], p2team: [], p3team: [], p4team: [], score, inputLog: [],
		})}`);
	}
	begin(connection: Connection) {
		connection.sendTo(this.room.roomid, `|hostbattle|${JSON.stringify(this.setup())}`);
		this.connection = connection;
		for (const line of this.waiting.splice(0)) connection.sendTo(this.room.roomid, `|sim|${line}`);
	}
	accept(connection: Connection, chunks: unknown) {
		if (connection !== this.connection) throw new Chat.ErrorMessage(`Only this battle's host can run it.`);
		if (this.finished) return;
		if (!Array.isArray(chunks)) return this.stop(`The battle ended because its host sent something unreadable.`);
		for (const chunk of chunks) {
			if (typeof chunk !== 'string' || ++this.chunks > MAX_CHUNKS || (this.size += chunk.length) > MAX_SIZE) {
				return this.stop(`The battle ended because its host sent too much.`);
			}
			const lines = chunk.split('\n');
			if (lines.length > MAX_LINES || lines.some(line => line.length > MAX_LINE_LENGTH)) {
				return this.stop(`The battle ended because its host sent too much.`);
			}
			if (lines[0] === 'update') {
				const kept = this.update(lines.slice(1));
				if (kept.length) this.push(`update\n${kept.join('\n')}`);
			} else if (lines[0] === 'sideupdate') {
				if (lines.length === 3 && this.names[lines[1]] && this.sideupdate(lines[2])) this.push(chunk);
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
		const [, type, slot, name] = line.split('|');
		if (!line.startsWith('|') || !(LINES.has(type) || /^-[a-z]+$/.test(type))) return false;
		if (type === 'player') return !name || name === this.names[slot];
		if (type === 'dex') return /^[a-z0-9]+$/.test(slot);
		return true;
	}
	update(lines: string[]) {
		const kept = [];
		for (let i = 0; i < lines.length; i++) {
			if (lines[i].startsWith('|split|')) {
				const group = lines.slice(i, i + 3);
				if (group.length === 3 && /^\|split\|p[1-4]$/.test(group[0]) && group.every(line => this.allowed(line))) {
					kept.push(...group);
				}
				i += 2;
			} else if (this.allowed(lines[i])) {
				if (lines[i].startsWith('|turn|')) this.turns = parseInt(lines[i].slice(6)) || this.turns;
				kept.push(lines[i]);
			}
		}
		return kept;
	}
	sideupdate(line: string) {
		if (line.startsWith('|error|[')) return true;
		if (!line.startsWith('|request|')) return false;
		try {
			const request = JSON.parse(line.slice(9));
			return !!request && typeof request === 'object' && !Array.isArray(request);
		} catch {
			return false;
		}
	}
}
