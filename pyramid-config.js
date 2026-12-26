(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlidePyramidConfig = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const QUOTATIONS = [
    { id: 'threshold', text: 'As above, so below', plate: 'quote-threshold.webp' },
    { id: 'vestibule', text: 'Where mind and desire end, in that darkness...', plate: 'quote-vestibule.webp' },
    { id: 'sieve', text: 'A spirit is a logic that lives', plate: 'quote-sieve.webp' },
    { id: 'aqueduct', text: 'Feeling is the repetition of Being', plate: 'quote-aqueduct.webp' },
    { id: 'maat', text: 'By love it perceives', plate: 'quote-maat.webp' },
    { id: 'silence', text: 'Within that silence you are free', plate: 'quote-silence.webp' },
    { id: 'conjunction', text: 'Before Man, God was Man', plate: 'quote-conjunction.webp' },
    { id: 'crossing', text: 'What will remain is conversation', plate: 'quote-crossing.webp' },
    { id: 'chimney', text: 'Be at peace, the ladder to the kingdom is there', plate: 'quote-chimney.webp' },
    { id: 'apex', text: "Some enchanted evening I'll sing you a song", plate: 'quote-apex.webp' }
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

  // Doors along the nave walls (side -1 = left). The studs over each door count out n.
  const GATES = [
    { id: 'g4', n: 4, prime: false, side: -1, z: 47.83 },
    { id: 'g7', n: 7, prime: true, side: -1, z: 38.17 },
    { id: 'g9', n: 9, prime: false, side: -1, z: 28.5 },
    { id: 'g11', n: 11, prime: true, side: 1, z: 28.5 },
    { id: 'g15', n: 15, prime: false, side: 1, z: 38.17 },
    { id: 'g13', n: 13, prime: true, side: 1, z: 47.83 }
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
    exterior: { position: worldFromLocal({ x: 0, y: 30, z: 178 }), look: worldFromLocal({ x: 0, y: 52, z: 0 }) },
    nave: { position: worldFromLocal({ x: 2.2, y: 3.0, z: 63 }), look: worldFromLocal({ x: 0.6, y: 9.6, z: 14 }) },
    sieve: { position: worldFromLocal({ x: 0, y: 3.1, z: 11.2 }), look: worldFromLocal({ x: 0, y: 18.2, z: 3.6 }) },
    maat: { position: worldFromLocal({ x: 0, y: 3.4, z: -25.2 }), look: worldFromLocal({ x: 0, y: 11.5, z: -59 }) },
    conjunction: { position: worldFromLocal({ x: 0, y: 36.6, z: 15.2 }), look: worldFromLocal({ x: 0, y: 58, z: -6 }) },
    crossing: { position: worldFromLocal({ x: 38.2, y: 14.6, z: -8.9 }), look: worldFromLocal({ x: 34.6, y: 17.2, z: -36 }) },
    chimney: { position: worldFromLocal({ x: 1.5, y: 76.2, z: 5.2 }), look: worldFromLocal({ x: -0.3, y: 132, z: -1.6 }) },
    aqueduct: { position: worldFromLocal({ x: 33, y: 6.4, z: 51 }), look: worldFromLocal({ x: 32, y: 5.6, z: 16 }) }
  };

  function isPrime(n) {
    if (!Number.isInteger(n) || n < 2) return false;
    for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return false;
    return true;
  }

  return { QUOTATIONS, PYRAMID, GATES, SIEVE_PRIMES, SIEVE_BEAMS, MAAT_OUTLIERS, CHIMNEY_NODES, WARPS, isPrime, worldFromLocal };
});
