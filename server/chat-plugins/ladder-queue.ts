let ladderQueue: { [formatid: string]: number } = {};

const ladderQueueInterval = setInterval(() => {
	const queue: { [formatid: string]: number } = {};
	for (const [formatid, formatTable] of Ladders.searches) {
		if (formatTable.searches.size) queue[formatid] = formatTable.searches.size;
	}
	if (JSON.stringify(queue) === JSON.stringify(ladderQueue)) return;
	ladderQueue = queue;
	const lobby = Rooms.get('lobby');
	if (!lobby) return;
	for (const user of Object.values(lobby.users)) user.send(`|queryresponse|ladderqueue|${JSON.stringify(queue)}`);
}, 2 * 1000);

export const destroy = () => clearInterval(ladderQueueInterval);

export const crqHandlers: { [k: string]: Chat.CRQHandler } = {
	ladderqueue(target, user, trustable) {
		if (!trustable) return false;
		return ladderQueue;
	},
};
