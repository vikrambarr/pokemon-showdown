import { isObject } from '../../sim/dex-custom';
import { accountOf, ancestorsOf, dexes, findDex, setCredits as saveCredits } from './index';
import type { Upload } from './sprites';

export interface Credit {
	account?: string;
	name: string;
	username?: string | null;
	avatar?: string;
}

interface Profile {
	discordid: string;
	name: string;
	names: string[];
	username: string | null;
	globalname: string | null;
	avatar: string;
}

const MAX_CREDITS = 8;
const PROFILE_TIME = 60 * 1000;
const profileCache = new Map<string, { profile: Profile | null, time: number }>();

function remember(found: Profile[], asked: string[] = []) {
	const now = Date.now();
	for (const id of asked) profileCache.set(id, { profile: null, time: now });
	for (const profile of found) profileCache.set(profile.discordid, { profile, time: now });
}

export async function profiles(ids: string[]) {
	const now = Date.now();
	const missing = [...new Set(ids)].filter(id => !(now - (profileCache.get(id)?.time || 0) < PROFILE_TIME));
	if (missing.length) {
		const [result] = await LoginServer.request('discord/profiles', { ids: missing.join(',') });
		if (result?.profiles) remember(result.profiles, missing);
	}
	return new Map(ids.map(id => [id, profileCache.get(id)?.profile || null]));
}

function shown(profile: Profile): Credit {
	return { account: profile.discordid, name: profile.name, username: profile.globalname || profile.username, avatar: profile.avatar };
}

const keyOf = (credit: { account?: string | null, name: string }) => (credit.account ? `a:${credit.account}` : `n:${toID(credit.name)}`);

function uploadOf(uploadid: string) {
	for (const loaded of dexes.values()) {
		const upload = loaded.uploads.get(uploadid);
		if (upload) return upload;
	}
	return undefined;
}

const accountsOf = (upload: Upload) => upload.credits?.flatMap(credit => (credit.account ? [credit.account] : [])) || [];

export async function creditsOf(uploadids: string[]) {
	const result: { [uploadid: string]: Credit[] } = {};
	if (!uploadids.length) return result;
	const uploads = uploadids.map(uploadOf).filter(upload => upload) as Upload[];
	const found = await profiles(uploads.flatMap(accountsOf));
	for (const upload of uploads) {
		if (!upload.credits) {
			result[upload.uploadid] = upload.artist ? [{ name: upload.artist }] : [];
			continue;
		}
		result[upload.uploadid] = upload.credits.map(credit => {
			const profile = credit.account && found.get(credit.account);
			return profile ? shown(profile) : credit.account ? { account: credit.account, name: credit.name } : { name: credit.name };
		});
	}
	return result;
}

export async function editable(user: User, uploadids: string[]) {
	const account = user.registered ? await accountOf(user).catch(() => null) : null;
	const result: { [uploadid: string]: boolean } = {};
	if (!account || !uploadids.length) return { account, editable: result };
	for (const uploadid of uploadids) {
		const upload = uploadOf(uploadid);
		const loaded = upload && dexes.get(upload.dexid);
		if (loaded) result[uploadid] = loaded.row.ownerid === account || loaded.editors.has(account) || user.can('bypassall');
	}
	return { account, editable: result };
}

export async function setCredits(user: User, uploadid: string, input: unknown) {
	const account = await accountOf(user);
	const upload = uploadOf(uploadid);
	if (!upload) throw new Chat.ErrorMessage(`That sprite doesn't exist anymore.`);
	if (upload.kind === 'type') throw new Chat.ErrorMessage(`Type icons don't have credits.`);
	if (!Array.isArray(input) || input.length > MAX_CREDITS) {
		throw new Chat.ErrorMessage(`Credits must be a list of at most ${MAX_CREDITS} people.`);
	}
	const credits = input.map(each => {
		if (isObject(each) && typeof each.account === 'string' && /^\d{1,20}$/.test(each.account)) {
			return { account: each.account, name: '' };
		}
		const name = isObject(each) && typeof each.name === 'string' ? each.name.trim() : '';
		if (!toID(name) || name.length > 100) throw new Chat.ErrorMessage(`A credit needs an account, or a name of up to 100 characters.`);
		return { name };
	}).filter((credit, i, all) => all.findIndex(other => keyOf(other) === keyOf(credit)) === i);
	const current = (await creditsOf([uploadid]))[uploadid];
	const loaded = dexes.get(upload.dexid)!;
	if (loaded.row.ownerid !== account && !loaded.editors.has(account) && !user.can('bypassall')) {
		const rest = current.filter(credit => credit.account !== account).map(keyOf);
		if (rest.length === current.length || rest.join() !== credits.map(keyOf).join()) {
			throw new Chat.ErrorMessage(`Only editors of ${loaded.row.name} can change these credits, but you can take yourself off them.`);
		}
	}
	const accounts = credits.flatMap(credit => (credit.account ? [credit.account] : []));
	const found = await profiles(accounts);
	for (const credit of credits) {
		if (!credit.account) continue;
		const profile = found.get(credit.account);
		if (!profile) throw new Chat.ErrorMessage(`One of those accounts doesn't exist.`);
		credit.name = profile.name;
	}
	await saveCredits(user, loaded, uploadid, credits);
	return (await creditsOf([uploadid]))[uploadid];
}

export async function people(dexid: string) {
	const loaded = findDex(dexid);
	if (!loaded) return [];
	const ids = [loaded.row.ownerid, ...loaded.editors.keys()];
	const found = await profiles(ids);
	return ids.map((id, i): Credit => {
		const profile = found.get(id);
		return profile ? shown(profile) : { account: id, name: i ? loaded.editors.get(id)! : loaded.row.ownername };
	});
}

export async function suggestions(dexid: string, query: string) {
	if (toID(query)) {
		const [result] = await LoginServer.request('discord/search', { query: query.slice(0, 32) });
		const found: Profile[] = result?.profiles || [];
		remember(found);
		return found.map(shown);
	}
	const ids: string[] = [];
	const loaded = findDex(dexid);
	if (loaded) {
		ids.push(loaded.row.ownerid, ...loaded.editors.keys());
		for (const layer of ancestorsOf(loaded)) {
			for (const upload of layer.uploads.values()) ids.push(...accountsOf(upload));
		}
	}
	const unique = [...new Set(ids)].slice(0, 40);
	const found = await profiles(unique);
	return unique.flatMap(id => {
		const profile = found.get(id);
		return profile ? [shown(profile)] : [];
	});
}
