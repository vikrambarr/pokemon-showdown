export const Conditions: import('../../../sim/dex-conditions').ModdedConditionDataTable = {
	hammerbro: {
		name: 'Hammer Bro',
		onSwitchIn(pokemon) {
			this.singleEvent('WeatherChange', this.effect, this.effectState, pokemon);
		},
		onWeatherChange(pokemon) {
			let move = 'Hammer Throw';
			switch (this.field.weather) {
			case 'raindance':
			case 'primordialsea':
				move = 'Boomerang';
				break;
			case 'sunnyday':
			case 'desolateland':
				move = 'Fire Ball';
				break;
			case 'hail':
			case 'snowscape':
				move = 'Ice Toss';
				break;
			}
			for (const moveSlot of pokemon.moveSlots) {
				if (['hammerthrow', 'boomerang', 'fireball', 'icetoss'].includes(moveSlot.id)) {
					moveSlot.id = this.toID(move);
					moveSlot.move = move;
				}
			}
		},
	},
};
