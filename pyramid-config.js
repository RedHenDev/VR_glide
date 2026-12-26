(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlidePyramidConfig = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const QUOTATIONS = [
    { id: 'threshold', text: 'As above, so below', plate: 'inscription-01-threshold.png' },
    { id: 'vestibule', text: 'Where mind and desire end, in that darkness...', plate: 'inscription-02-vestibule.png' },
    { id: 'sieve', text: 'A spirit is a logic that lives', plate: 'inscription-03-sieve.png' },
    { id: 'aqueduct', text: 'Feeling is the repetition of Being', plate: 'inscription-04-aqueduct.png' },
    { id: 'maat', text: 'By love it perceives', plate: 'inscription-05-maat.png' },
    { id: 'silence', text: 'Within that silence you are free', plate: 'inscription-06-silence.png' },
    { id: 'conjunction', text: 'Before Man, God was Man', plate: 'inscription-07-conjunction.png' },
    { id: 'crossing', text: 'What will remain is conversation', plate: 'inscription-08-crossing.png' },
    { id: 'chimney', text: 'Be at peace, the ladder to the kingdom is there', plate: 'inscription-09-chimney.png' },
    { id: 'apex', text: "Some enchanted evening I'll sing you a song", plate: 'inscription-10-apex.png' }
  ];

  const PYRAMID = {
    origin: { x: -32, y: 138, z: -260 },
    halfBase: 78,
    height: 132,
    plazaRadius: 96,
    plazaY: 138,
    interiorSpeed: 12,
    rayRange: 48
  };

  const GATES = [
    { id: 'g4', n: 4, prime: false },
    { id: 'g7', n: 7, prime: true },
    { id: 'g9', n: 9, prime: false },
    { id: 'g11', n: 11, prime: true },
    { id: 'g15', n: 15, prime: false },
    { id: 'g13', n: 13, prime: true }
  ];

  const SIEVE_PRIMES = [2, 3, 5, 7];
  const SIEVE_BEAMS = [4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 21, 22, 25, 27];
  const MAAT_OUTLIERS = ['o1', 'o2', 'o3', 'o4'];
  const CHIMNEY_NODES = ['n1', 'n2', 'n3'];

  const WARPS = {
    exterior: { position: { x: -32, y: 168, z: -96 }, look: { x: -32, y: 188, z: -260 } },
    nave: { position: { x: -32, y: 146, z: -214 }, look: { x: -32, y: 150, z: -246 } },
    sieve: { position: { x: -32, y: 146, z: -246 }, look: { x: -32, y: 148, z: -274 } },
    maat: { position: { x: -32, y: 156, z: -274 }, look: { x: -32, y: 168, z: -292 } },
    conjunction: { position: { x: -32, y: 186, z: -262 }, look: { x: -32, y: 204, z: -270 } },
    crossing: { position: { x: -6, y: 162, z: -256 }, look: { x: -4, y: 164, z: -272 } },
    chimney: { position: { x: -32, y: 216, z: -254 }, look: { x: -32, y: 250, z: -260 } },
    aqueduct: { position: { x: 0, y: 144, z: -230 }, look: { x: 8, y: 144, z: -248 } }
  };

  function isPrime(n) {
    if (!Number.isInteger(n) || n < 2) return false;
    for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return false;
    return true;
  }

  return { QUOTATIONS, PYRAMID, GATES, SIEVE_PRIMES, SIEVE_BEAMS, MAAT_OUTLIERS, CHIMNEY_NODES, WARPS, isPrime };
});
