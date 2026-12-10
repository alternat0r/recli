// The "shooting" typing effect: each key fires a shot where the cursor is, with
// a muzzle flash, sparks, smoke, a spent casing and a bullet hole that soon
// heals. It is drawn on a layer over the pane that the mouse passes through.

export interface Particle {
    kind: 'flash' | 'hole' | 'spark' | 'smoke' | 'casing';
    x: number;
    y: number;
    vx: number; // pixels a second
    vy: number;
    age: number; // seconds
    life: number;
    size: number;
    angle: number;
    spin: number;
    cracks?: [number, number][]; // each an angle and a length
}

const MOST = 500; // so that a held key cannot pile them up without end
const gravity: Record<Particle['kind'], number> = {flash: 0, hole: 0, spark: 900, smoke: -30, casing: 1100};

// shot gives what one key throws up. scale follows the size of the text, and a
// heavy shot, for Enter, is bigger.
export function shot(x: number, y: number, scale: number, heavy: boolean, random = Math.random): Particle[] {
    const between = (low: number, high: number) => low + random() * (high - low);
    const power = (heavy ? 1.7 : 1) * scale;
    const make = (kind: Particle['kind'], life: number, size: number, more: Partial<Particle> = {}): Particle =>
        ({kind, x, y, vx: 0, vy: 0, age: 0, life, size, angle: between(0, Math.PI * 2), spin: 0, ...more});

    const flying = (speed: number, angle = between(0, Math.PI * 2)) =>
        ({vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed});

    return [
        make('hole', 1.1, 3.2 * power, {
            cracks: Array.from({length: heavy ? 8 : 5}, () => [between(0, Math.PI * 2), between(5, 13) * power]),
        }),
        ...Array.from({length: heavy ? 5 : 3}, () => make('smoke', between(0.5, 0.9), between(3, 6) * power,
            {vx: between(-18, 18), vy: between(-35, -8)})),
        ...Array.from({length: heavy ? 26 : 13}, () => make('spark', between(0.15, 0.45), between(1, 2.2) * scale,
            flying(between(90, 380) * power))),
        // Thrown up and to the side, spinning, as from an ejection port.
        make('casing', 0.8, 3.5 * power, {vx: between(60, 150), vy: between(-330, -230), spin: between(10, 22)}),
        make('flash', 0.07, 17 * power),
    ];
}

// step moves everything on by dt seconds and drops what is over.
export function step(particles: Particle[], dt: number): Particle[] {
    return particles.filter(p => {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += gravity[p.kind] * dt;
        p.angle += p.spin * dt;
        return p.age < p.life;
    }).slice(-MOST);
}

function draw(g: CanvasRenderingContext2D, p: Particle) {
    const left = 1 - p.age / p.life; // 1 when new, 0 when over
    g.save();
    g.translate(p.x, p.y);
    if (p.kind === 'flash') {
        g.globalCompositeOperation = 'lighter';
        g.rotate(p.angle);
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, p.size);
        glow.addColorStop(0, `rgb(255 255 240 / ${left})`);
        glow.addColorStop(0.35, `rgb(255 205 70 / ${0.85 * left})`);
        glow.addColorStop(1, 'rgb(255 90 0 / 0%)');
        g.fillStyle = glow;
        // A star of long and short points.
        g.beginPath();
        for (let i = 0; i < 12; i++) {
            const reach = i % 2 ? p.size * 0.35 : p.size * (i % 4 ? 0.75 : 1.2);
            g.lineTo(Math.cos(i * Math.PI / 6) * reach, Math.sin(i * Math.PI / 6) * reach);
        }
        g.fill();
    } else if (p.kind === 'hole') {
        g.globalAlpha = Math.min(1, left * 1.8) * 0.9;
        g.strokeStyle = 'rgb(210 215 220 / 75%)';
        g.lineWidth = 1;
        for (const [angle, length] of p.cracks!) {
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(Math.cos(angle) * length * 0.6, Math.sin(angle) * length * 0.6);
            g.lineTo(Math.cos(angle + 0.18) * length, Math.sin(angle + 0.18) * length);
            g.stroke();
        }
        g.fillStyle = '#000';
        g.beginPath();
        g.arc(0, 0, p.size, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgb(150 150 150 / 90%)';
        g.lineWidth = 1.4;
        g.stroke();
    } else if (p.kind === 'spark') {
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = left > 0.6 ? `rgb(255 250 200 / ${left})` : `rgb(255 150 30 / ${left})`;
        g.lineWidth = p.size;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-p.vx * 0.025, -p.vy * 0.025); // a streak behind it
        g.stroke();
    } else if (p.kind === 'smoke') {
        const radius = p.size * (1 + 2 * (1 - left));
        const puff = g.createRadialGradient(0, 0, 0, 0, 0, radius);
        puff.addColorStop(0, `rgb(190 190 190 / ${0.3 * left})`);
        puff.addColorStop(1, 'rgb(190 190 190 / 0%)');
        g.fillStyle = puff;
        g.beginPath();
        g.arc(0, 0, radius, 0, Math.PI * 2);
        g.fill();
    } else {
        g.globalAlpha = Math.min(1, left * 3);
        g.rotate(p.angle);
        const brass = g.createLinearGradient(0, -p.size / 2, 0, p.size / 2);
        brass.addColorStop(0, '#ffe9a3');
        brass.addColorStop(1, '#8a6a1c');
        g.fillStyle = brass;
        g.fillRect(-p.size, -p.size / 2, p.size * 2, p.size);
        g.fillStyle = '#6b5216';
        g.fillRect(-p.size, -p.size / 2, p.size * 0.35, p.size);
    }
    g.restore();
}

// Gunner draws shots over one element. The layer is there only while something
// is still moving.
export class Gunner {
    private readonly over: HTMLElement;
    private canvas?: HTMLCanvasElement;
    private particles: Particle[] = [];
    private last = 0;
    private frame = 0;

    constructor(over: HTMLElement) {
        this.over = over;
    }

    // fire shoots at a place measured from the element's top left corner.
    fire(x: number, y: number, scale: number, heavy: boolean) {
        this.particles.push(...shot(x, y, scale, heavy));
        // The kick.
        this.over.animate(
            [{transform: 'translate(0, 0)'}, {transform: `translate(${heavy ? -3 : -1}px, ${heavy ? 3 : 2}px)`}, {transform: 'translate(0, 0)'}],
            {duration: heavy ? 130 : 70});
        if (!this.canvas) {
            this.canvas = this.over.ownerDocument.createElement('canvas');
            this.canvas.className = 'shots';
            this.over.append(this.canvas);
            this.last = performance.now();
            this.animate();
        }
    }

    stop() {
        // The pane may have moved to another window since the frame was asked for.
        this.over.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
        this.canvas?.remove();
        this.canvas = undefined;
        this.particles = [];
    }

    private animate() {
        const view = this.over.ownerDocument.defaultView!;
        this.frame = view.requestAnimationFrame(() => {
            const canvas = this.canvas;
            if (!canvas) return;
            const now = performance.now();
            this.particles = step(this.particles, Math.min(0.05, (now - this.last) / 1000));
            this.last = now;
            if (!this.particles.length) {
                this.stop();
                return;
            }
            const ratio = view.devicePixelRatio;
            const width = this.over.clientWidth, height = this.over.clientHeight;
            if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
                canvas.width = Math.round(width * ratio);
                canvas.height = Math.round(height * ratio);
            }
            const g = canvas.getContext('2d')!;
            g.setTransform(ratio, 0, 0, ratio, 0, 0);
            g.clearRect(0, 0, width, height);
            for (const particle of this.particles) draw(g, particle);
            this.animate();
        });
    }
}
