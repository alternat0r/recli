// What a shell says about a command that has finished. No DOM code, so it can be
// tested alone.

export interface Report {
    command: string;
    started: string;
    seconds: number;
    failed: boolean;
    exitCode: number;
}

const decode = (coded: string) => new TextDecoder().decode(Uint8Array.from(atob(coded), c => c.charCodeAt(0)));

// readReport takes the parts after the token: PowerShell's one coded record, or
// Bash's "b", exit code and coded command. Bash does not say how long it took.
export function readReport(parts: string[], now = new Date()): Report {
    if (parts[0] !== 'b') return JSON.parse(decode(parts[0]));
    const exitCode = Number(parts[1]) || 0;
    return {command: decode(parts[2] ?? ''), started: now.toISOString(), seconds: 0, failed: exitCode !== 0, exitCode};
}
