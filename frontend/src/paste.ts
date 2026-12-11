// What to ask before text is pasted into a shell, and where its web addresses are.

const LARGE = 5 * 1024;

// pasteWarning gives the question to ask first, or undefined to paste at once.
export function pasteWarning(text: string, warn: {warnMultiLinePaste: boolean; warnLargePaste: boolean}) {
    const bytes = new TextEncoder().encode(text).length;
    const large = warn.warnLargePaste && bytes > LARGE;
    const kb = Math.round(bytes / 1024);
    const size = kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
    // A line break runs what is before it, even one at the very end.
    if (warn.warnMultiLinePaste && /[\r\n]/.test(text)) {
        const lines = text.replace(/(\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/).length;
        const much = large ? ` (${size})` : '';
        return lines > 1
            ? `Paste ${lines} lines${much}? They may run as commands straight away.`
            : `Paste a line${much} that ends with Enter? It will run straight away.`;
    }
    if (large) return `Paste ${size} of text?`;
    return undefined;
}

// findLinks gives the web addresses in a line of the screen.
export function findLinks(line: string): {at: number; url: string}[] {
    return Array.from(line.matchAll(/https?:\/\/[^\s"'<>`{}|\\^]+/g), match => {
        // Punctuation after an address is the sentence's, not the address's.
        let url = match[0].replace(/[.,;:!?]+$/, '');
        while (/[)\]]$/.test(url) && url.split(/[([]/).length < url.split(/[)\]]/).length) url = url.slice(0, -1);
        return {at: match.index!, url};
    });
}
