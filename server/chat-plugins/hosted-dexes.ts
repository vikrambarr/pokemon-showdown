import { getDex, HostedStream } from '../hosted-battle';

export const commands: Chat.ChatCommands = {
	hostbattle(target, room, user, connection) {
		const [index, data] = target.split(',');
		const stream = room?.battle?.stream;
		try {
			if (stream instanceof HostedStream) stream.receive(connection, Number(index), data);
		} catch {}
	},
};

export const crqHandlers: { [k: string]: Chat.CRQHandler } = {
	async hosteddex(target) {
		const stream = Rooms.get(target)?.battle?.stream;
		if (!(stream instanceof HostedStream) && Monitor.countNetRequests(this.connection.ip)) return null;
		const dex = stream instanceof HostedStream ? stream.dex :
			await getDex(target).catch(err => { throw new Chat.ErrorMessage(err.message); });
		if (!dex) return null;
		const { mod, title, formats, pulls } = dex;
		const dexes = [...pulls, dex].map(({ mod: id, base, files, images }) => ({ mod: id, base, files, images }));
		return { id: toID(target), mod, title, formats, dexes };
	},
};
