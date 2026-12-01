// Game definitions. Adjust ranges here if the official rules change.
module.exports = {
  lotto: {
    id: 'lotto',
    name: 'South Africa National Lotto',
    mainCount: 6,
    mainMax: 52,
    bonusMax: 52, // bonus ball is drawn from the same 1-52 pool
    bonusName: 'Bonus Ball',
  },
  megamillions: {
    id: 'megamillions',
    name: 'Mega Millions',
    mainCount: 5,
    mainMax: 70,
    bonusMax: 24, // Mega Ball range since April 2025 (was 1-25 before)
    bonusName: 'Mega Ball',
  },
};
