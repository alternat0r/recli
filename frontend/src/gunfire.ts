// The sound of a shot, made as it is needed from noise and a falling tone: the
// crack, the body of the blast, and the thump under it.

let audio: AudioContext | undefined;
let noise: AudioBuffer;
let out: AudioNode;
let last = 0;

function setUp() {
    audio = new AudioContext();
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    // Keeps a fast typist from clipping the speakers.
    const limit = audio.createDynamicsCompressor();
    limit.connect(audio.destination);
    out = limit;
}

// bang plays one shot. volume is from 0 to 100; a heavy one is deeper and longer.
export function bang(volume: number, heavy: boolean) {
    if (volume <= 0) return;
    if (!audio) setUp();
    const context = audio!;
    if (context.state === 'suspended') context.resume().catch(console.warn);
    const now = context.currentTime;
    if (now - last < 0.035) return; // a held key is a burst, not a roar
    last = now;

    const master = context.createGain();
    master.gain.value = (volume / 100) ** 1.5;
    master.connect(out);
    const pitch = (heavy ? 0.7 : 1) * (0.92 + Math.random() * 0.16); // no two alike
    const length = heavy ? 1.7 : 1;

    const envelope = (peak: number, seconds: number) => {
        const gain = context.createGain();
        gain.gain.setValueAtTime(peak, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + seconds * length);
        gain.connect(master);
        return gain;
    };
    const burst = (type: BiquadFilterType, from: number, to: number, peak: number, seconds: number) => {
        const source = context.createBufferSource();
        source.buffer = noise;
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.setValueAtTime(from * pitch, now);
        filter.frequency.exponentialRampToValueAtTime(to * pitch, now + seconds * length);
        source.connect(filter).connect(envelope(peak, seconds));
        source.start(now, Math.random() * 0.4);
        source.stop(now + seconds * length);
    };
    burst('highpass', 2500, 1500, 0.9, 0.05); // the crack
    burst('lowpass', 4500, 250, 0.8, 0.28); // the blast and its echo

    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(170 * pitch, now);
    thump.frequency.exponentialRampToValueAtTime(42 * pitch, now + 0.13 * length);
    thump.connect(envelope(1, 0.18));
    thump.start(now);
    thump.stop(now + 0.18 * length);
}
