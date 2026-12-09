import * as crypto from 'crypto';
import { FS } from '../../lib';
import { SQL } from '../../lib/database';
import { database } from './index';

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
	accountid: string;
	uploadername: string;
	dexid: ID | null;
	dexname: string;
	artist: string | null;
	display: AnyObject;
	created: number;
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

export async function save(image: ReturnType<typeof decode>) {
	await database().query(SQL`INSERT INTO dex_sprites (${{
		sha: image.sha, width: image.width, height: image.height, format: image.format,
		bytes: image.data.length, created: Date.now(),
	}}) ON CONFLICT (sha) DO NOTHING`);
	await writeFile(image.sha, image.format, image.data);
}

export async function upload(
	image: ReturnType<typeof decode>, kind: string, accountid: string, name: string,
	dex: { dexid: ID, name: string }, settings: ReturnType<typeof toSettings>
) {
	await save(image);
	const uploadid = crypto.randomBytes(12).toString('hex');
	await database().query(SQL`INSERT INTO dex_sprite_uploads (${{
		uploadid, sha: image.sha, kind, accountid, uploadername: name, dexid: dex.dexid, dexname: dex.name,
		artist: kind === 'type' ? null : settings.artist, display: JSON.stringify(settings.display), created: Date.now(),
	}})`);
	if (!settings.artist && kind !== 'type') {
		await database().query(SQL`INSERT INTO dex_credits (${{
			uploadid, position: 0, accountid, name, addedby: accountid, added: Date.now(),
		}})`);
		await database().query(SQL`UPDATE dex_sprite_uploads SET credited = true WHERE uploadid = ${uploadid}`);
	}
	return uploadid;
}

export async function getUploads(ids: string[]) {
	if (!ids.length) return new Map<string, Upload>();
	const rows = await database().query<Upload>(SQL`
		SELECT uploads.*, images.format, images.width, images.height, images.bytes
		FROM dex_sprite_uploads AS uploads JOIN dex_sprites AS images ON images.sha = uploads.sha
		WHERE uploads.uploadid IN (${ids})`);
	return new Map(rows.map(row => [row.uploadid, { ...row, created: Number(row.created) }]));
}

export async function remove(image: Upload, afterCommit?: (remove: () => Promise<void>) => void) {
	await database().query(SQL`DELETE FROM dex_sprite_uploads WHERE uploadid = ${image.uploadid}`);
	const others = await database().queryOne<{ count: string }>(SQL`SELECT (
		SELECT count(*) FROM dex_sprite_uploads WHERE sha = ${image.sha}
	) + (
		SELECT count(*) FROM dex_snapshot_sprites WHERE sha = ${image.sha}
	) AS count`);
	if (Number(others?.count)) return;
	await database().query(SQL`DELETE FROM dex_sprites WHERE sha = ${image.sha}`);
	const unlink = () => FS(spritePath(image.sha, image.format)).unlinkIfExists();
	if (afterCommit) afterCommit(unlink);
	else await unlink();
}

export async function sweep(ids: string[], afterCommit?: (remove: () => Promise<void>) => void) {
	if (!ids.length) return;
	const unused = await database().query<Upload>(SQL`WITH used AS (
		SELECT sprite.value FROM dex_species, jsonb_each_text(
			sprites || CASE WHEN jsonb_typeof(pinned->'sprites') = 'object' THEN pinned->'sprites' ELSE '{}' END
		) AS sprite UNION SELECT sprite.value FROM dex_effects, jsonb_each_text(
			sprites || CASE WHEN jsonb_typeof(pinned->'sprites') = 'object' THEN pinned->'sprites' ELSE '{}' END
		) AS sprite
	) SELECT uploads.*, images.format FROM dex_sprite_uploads AS uploads JOIN dex_sprites AS images ON images.sha = uploads.sha
		WHERE uploads.uploadid IN (${ids}) AND uploads.uploadid NOT IN (SELECT value FROM used)`);
	for (const image of unused) await remove(image, afterCommit);
}

export async function prune(before: number) {
	const unused = await database().query<{ sha: string, format: string }>(SQL`DELETE FROM dex_sprites AS images
		WHERE created <= ${before} AND NOT EXISTS (SELECT 1 FROM dex_sprite_uploads WHERE sha = images.sha)
		AND NOT EXISTS (SELECT 1 FROM dex_snapshot_sprites WHERE sha = images.sha) RETURNING sha, format`);
	for (const image of unused) await FS(spritePath(image.sha, image.format)).unlinkIfExists();
}
