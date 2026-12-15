import * as crypto from 'crypto';
import * as fs from 'fs';
import { FS } from '../../lib';
import { canonical, uploadID } from './files';

const BATTLE_SPRITE = { width: 96, height: 96, max: 192 };
const ICON_SPRITE = { width: 40, height: 30, max: 40 };

const SPRITE_KINDS: { [kind: string]: { width: number, height: number, max: number, exact?: boolean } } = {
	'front': BATTLE_SPRITE,
	'back': BATTLE_SPRITE,
	'front-shiny': BATTLE_SPRITE,
	'back-shiny': BATTLE_SPRITE,
	'front-f': BATTLE_SPRITE,
	'back-f': BATTLE_SPRITE,
	'front-shiny-f': BATTLE_SPRITE,
	'back-shiny-f': BATTLE_SPRITE,
	'afd-front': BATTLE_SPRITE,
	'afd-back': BATTLE_SPRITE,
	'afd-front-shiny': BATTLE_SPRITE,
	'afd-back-shiny': BATTLE_SPRITE,
	'icon': ICON_SPRITE,
	'icon-f': ICON_SPRITE,
	'item': { width: 64, height: 64, max: 64 },
	'type': { width: 32, height: 14, max: 64, exact: true },
};

const USER_KINDS = ['front', 'back', 'front-shiny', 'back-shiny', 'icon', 'item', 'type'];
const USER_SETTINGS = ['artist'];

const SPRITE_SETTINGS: { [key: string]: [(value: any) => boolean, string] } = {
	artist: [
		value => typeof value === 'string' && !!value.trim() && value.trim().length <= 100, 'text up to 100 characters',
	],
	y: [value => Number.isInteger(value) && Math.abs(value) <= 96, 'a whole number from -96 to 96'],
	gen: [value => Number.isInteger(value) && value >= 1 && value <= 5, 'a generation from 1 to 5'],
};

export interface Upload {
	uploadid: string;
	sha: string;
	kind: string;
	dexid: ID;
	path: string;
	artist: string | null;
	display: AnyObject;
	credits?: { account?: string, name: string }[];
	format: string;
	width: number;
	height: number;
	bytes: number;
}

const MAX_SPRITE_BYTES = 512 * 1024;

const spritePath = (sha: string, format: string) => `${Config.dexspritepath || 'dex-sprites'}/${sha}.${format}`;

export function toKind(input: string) {
	const kind = input.trim().toLowerCase().replace(/[\s_]+/g, '-');
	if (!SPRITE_KINDS[kind]) {
		throw new Chat.ErrorMessage(`"${input}" isn't a sprite kind. Kinds: ${Object.keys(SPRITE_KINDS).join(', ')}.`);
	}
	return kind;
}

export function checkKind(kind: string, official: boolean) {
	if (!official && !USER_KINDS.includes(kind)) {
		throw new Chat.ErrorMessage(`Only official dexes can set ${kind} sprites. Kinds: ${USER_KINDS.join(', ')}.`);
	}
}

export function toSettings(input: AnyObject, official = false) {
	const display: AnyObject = {};
	let artist: string | null = null;
	const allowed = official ? Object.keys(SPRITE_SETTINGS) : USER_SETTINGS;
	for (const key of Object.keys(input)) {
		if (!Object.hasOwn(SPRITE_SETTINGS, key) || !allowed.includes(key)) {
			throw new Chat.ErrorMessage(`"${key}" isn't a sprite setting. Settings: ${allowed.join(', ')}.`);
		}
		const [check, description] = SPRITE_SETTINGS[key];
		if (!check(input[key])) throw new Chat.ErrorMessage(`"${key}" must be ${description}.`);
		if (key === 'artist') {
			artist = input[key].trim();
		} else {
			display[key] = input[key];
		}
	}
	return { artist, display };
}

export function decode(kind: string, input: string, official = false) {
	const data = Buffer.from(input.replace(/^data:image\/(png|gif);base64,/, ''), 'base64');
	if (!official && data.length > MAX_SPRITE_BYTES) {
		throw new Chat.ErrorMessage(`That image is ${Math.ceil(data.length / 1024)}KB; the limit is ${MAX_SPRITE_BYTES / 1024}KB.`);
	}
	const image: { width: number, height: number, type: string } | null = require('probe-image-size').sync(data);
	if (!image || !['png', 'gif'].includes(image.type)) throw new Chat.ErrorMessage(`Sprites must be PNG or GIF files.`);
	const { width, height, type: format } = image;
	const size = SPRITE_KINDS[kind];
	if (size.exact && (width !== size.width || height !== size.height)) {
		throw new Chat.ErrorMessage(`A ${kind} sprite must be ${size.width}x${size.height}; that image is ${width}x${height}.`);
	}
	const { max } = size;
	if (!width || !height || !official && (width > max || height > max)) {
		throw new Chat.ErrorMessage(`A ${kind} sprite can be at most ${max}x${max}; that image is ${width}x${height}.`);
	}
	return { data, format, width, height, sha: crypto.createHash('sha256').update(data).digest('hex') };
}

async function writeFile(sha: string, format: string, data: Buffer) {
	const path = FS(spritePath(sha, format));
	if (path.existsSync()) return false;
	await path.parentDir().mkdirp();
	await path.write(data);
	return true;
}

export async function upload(
	image: ReturnType<typeof decode>, kind: string, dexid: ID, path: string, account: string, name: string,
	settings: ReturnType<typeof toSettings>
): Promise<Upload> {
	await writeFile(image.sha, image.format, image.data);
	return canonical({
		uploadid: uploadID(dexid, path), sha: image.sha, kind, dexid, path, artist: kind === 'type' ? null : settings.artist,
		display: settings.display, ...(!settings.artist && kind !== 'type' ? { credits: [{ account, name }] } : {}),
		format: image.format, width: image.width, height: image.height, bytes: image.data.length,
	});
}

export async function prune(before: number, used: Set<string>) {
	const folder = Config.dexspritepath || 'dex-sprites';
	for (const file of await FS(folder).readdirIfExists()) {
		if (used.has(file.slice(0, file.indexOf('.'))) || (await fs.promises.stat(`${folder}/${file}`)).mtimeMs > before) continue;
		await FS(`${folder}/${file}`).unlinkIfExists();
	}
}
