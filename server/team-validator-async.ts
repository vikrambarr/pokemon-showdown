/**
 * Team Validator
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * Spawns a child process to validate teams.
 *
 * @license MIT
 */

import { TeamValidator } from '../sim/team-validator';
import { buildDex, buildFormat, releaseDex, type DexData } from '../sim/dex-custom';
import * as ConfigLoader from './config-loader';
import { battleData, hosted } from './dexes';

export const PM = new QueryProcessManager<{
	formatid: string, options?: { removeNicknames?: boolean }, team: string, dex?: DexData,
}>('team-validator', module, message => {
	const { formatid, options, team, dex } = message;
	const built = dex ? buildDex(dex) : null;
	const parsedTeam = Teams.unpack(team, built || Dex);

	if (Config.debugvalidatorprocesses && process.send) {
		process.send('DEBUG\n' + JSON.stringify(message));
	}

	const format = built ? buildFormat(built, dex!.format!) : formatid;
	let problems;
	try {
		problems = TeamValidator.get(format).validateTeam(parsedTeam, options);
	} catch (err) {
		Monitor.crashlog(err, 'A team validation', {
			formatid,
			team,
		});
		problems = [
			`Your team crashed the validator. We'll fix this crash within a few hours (we're automatically notified),` +
			` but if you don't want to wait, just use a different team for now.`,
		];
	}
	if (typeof format !== 'string') releaseDex(Dex.mod(format.mod));

	if (problems?.length) {
		return '0' + problems.join('\n');
	}
	const packedTeam = Teams.pack(parsedTeam);
	// console.log('FROM: ' + message.substr(pipeIndex2 + 1));
	// console.log('TO: ' + packedTeam);
	return '1' + packedTeam;
}, 2 * 60 * 1000);

export class TeamValidatorAsync {
	static PM = PM;

	format: Format;

	constructor(format: string) {
		this.format = Dex.formats.get(format);
	}

	validateTeam(team: string, options?: { removeNicknames?: boolean, user?: ID }) {
		let formatid = this.format.id;
		if (this.format.customRules) formatid += '@@@' + this.format.customRules.join(',');
		if (team.length > (25 * 1024 - 6)) { // don't even let it go to the child process
			return Promise.resolve('0Your team is over 25KB. Please use a smaller team.');
		}
		if (hosted(this.format.id)) {
			return Promise.resolve(!team || Teams.unpack(team) ? `1${team}` : `0Your team could not be read.`);
		}
		return PM.query({ formatid, options, team, dex: battleData(this.format.id) });
	}

	static get(this: void, format: string) {
		return new TeamValidatorAsync(format);
	}

	static start(processCount: ConfigLoader.SubProcessesConfig) {
		start(processCount);
	}
}

export const get = TeamValidatorAsync.get;

/*********************************************************
 * Process manager
 *********************************************************/

import { QueryProcessManager } from '../lib/process-manager';

if (!PM.isParentProcess) {
	ConfigLoader.ensureLoaded();
	global.Monitor = {
		crashlog(error: Error, source = 'A team validator process', details: AnyObject | null = null) {
			const repr = JSON.stringify([error.name, error.message, source, details]);
			process.send!(`THROW\n@!!@${repr}\n${error.stack ?? error}`);
		},
	} as typeof Monitor;

	if (Config.crashguard) {
		process.on('uncaughtException', (err: Error) => {
			Monitor.crashlog(err, `A team validator process`);
		});
		process.on('unhandledRejection', err => {
			Monitor.crashlog(err as any || {}, 'A team validator process Promise');
		});
	}

	global.Dex = require('../sim/dex').Dex.includeData();
	global.Teams = require('../sim/teams').Teams;

	// oxlint-disable-next-line no-eval
	PM.startRepl((cmd: string) => eval(cmd));
}

export { TeamValidator };

export function start(processCount: ConfigLoader.SubProcessesConfig) {
	PM.spawn(processCount['validator'] ?? 1);
}

export function destroy() {
	// No need to destroy the PM under normal circumstances, since
	// hotpatching uses PM.respawn()
	void PM.destroy();
}
