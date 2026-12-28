import { Chacha20 } from 'ts-chacha20';
import { Utils } from './utils';

function crypt(key: Uint8Array, sender: 0 | 1, index: number, data: Uint8Array) {
	return new Chacha20(key, new Uint8Array(new Uint32Array([sender, index, 0]).buffer)).encrypt(data);
}

export function encrypt(key: Uint8Array, sender: 0 | 1, index: number, text: string) {
	return Utils.bufReadHex(crypt(key, sender, index, new TextEncoder().encode(text)));
}

export function decrypt(key: Uint8Array, sender: 0 | 1, index: number, hex: string) {
	return new TextDecoder().decode(crypt(key, sender, index, Utils.bufFromHex(hex)));
}
