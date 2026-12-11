// Which commands match what is typed in the palette. No DOM code, so it can be
// tested alone.

export interface Command {
    name: string;
    keys?: string; // its shortcut, if it has one
    run(): void;
}

// search gives the commands holding every word typed, the best first: those
// beginning with it, then those whose words begin with its words or whose
// initials it is ("sr" for Split right), then the rest. Order is otherwise kept.
export function search<T extends Pick<Command, 'name'>>(commands: T[], typed: string): T[] {
    const wanted = typed.trim().toLowerCase();
    if (!wanted) return commands;
    const words = wanted.split(/\s+/);
    const rank = (command: T) => {
        const name = command.name.toLowerCase();
        const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
        if (name.startsWith(wanted)) return 0;
        if (words.every(word => parts.some(part => part.startsWith(word)))) return 1;
        if (words.length === 1 && parts.map(part => part[0]).join('').startsWith(wanted)) return 1;
        return words.every(word => name.includes(word)) ? 2 : 3;
    };
    return commands.map(command => [rank(command), command] as const)
        .filter(([found]) => found < 3)
        .sort((a, b) => a[0] - b[0])
        .map(([, command]) => command);
}
