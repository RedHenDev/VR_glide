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

  const SCALE = 3;
  const PYRAMID = {
    scale: SCALE,
    origin: { x: -32, y: 270, z: -260 },
    halfBase: 78 * SCALE,
    height: 132 * SCALE,
    plazaRadius: 112 * SCALE,
    plazaY: 270,
    interiorSpeed: 24,
    rayRange: 54 * SCALE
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

  function worldFromLocal(local) {
    return {
      x: PYRAMID.origin.x + local.x * SCALE,
      y: PYRAMID.origin.y + local.y * SCALE,
      z: PYRAMID.origin.z + local.z * SCALE
    };
  }

  const WARPS = {
    exterior: { position: worldFromLocal({ x: 0, y: 30, z: 152 }), look: worldFromLocal({ x: 0, y: 40, z: 24 }) },
    nave: { position: worldFromLocal({ x: 0, y: 9.2, z: 51 }), look: worldFromLocal({ x: 0, y: 11.4, z: 16 }) },
    sieve: { position: worldFromLocal({ x: 0, y: 8.6, z: 9.6 }), look: worldFromLocal({ x: 0, y: 10.2, z: -20 }) },
    maat: { position: worldFromLocal({ x: 0, y: 10.8, z: -27.5 }), look: worldFromLocal({ x: 0, y: 13.8, z: -59 }) },
    conjunction: { position: worldFromLocal({ x: 0, y: 41.5, z: 16.5 }), look: worldFromLocal({ x: 0, y: 56.5, z: -4 }) },
    crossing: { position: worldFromLocal({ x: 38.2, y: 16.8, z: -12.5 }), look: worldFromLocal({ x: 33.8, y: 17.6, z: -34.5 }) },
    chimney: { position: worldFromLocal({ x: 0, y: 80.5, z: 5.2 }), look: worldFromLocal({ x: 0, y: 126, z: -1 }) },
    aqueduct: { position: worldFromLocal({ x: 33, y: 6.2, z: 48 }), look: worldFromLocal({ x: 33, y: 5.5, z: 20 }) }
  };

  function isPrime(n) {
    if (!Number.isInteger(n) || n < 2) return false;
    for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return false;
    return true;
  }

  return { QUOTATIONS, PYRAMID, GATES, SIEVE_PRIMES, SIEVE_BEAMS, MAAT_OUTLIERS, CHIMNEY_NODES, WARPS, isPrime, worldFromLocal };
});
