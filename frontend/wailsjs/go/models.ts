export namespace ai {
	
	export class Message {
	    role: string;
	    content: string;
	
	    static createFrom(source: any = {}) {
	        return new Message(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.role = source["role"];
	        this.content = source["content"];
	    }
	}

}

export namespace app {
	
	export class AdminAIState {
	    allowed: boolean;
	    url: string;
	    model: string;
	    screen: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AdminAIState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.allowed = source["allowed"];
	        this.url = source["url"];
	        this.model = source["model"];
	        this.screen = source["screen"];
	    }
	}
	export class Command {
	    command: string;
	    folder: string;
	    started: string;
	    seconds: number;
	    failed: boolean;
	    exitCode: number;
	
	    static createFrom(source: any = {}) {
	        return new Command(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.command = source["command"];
	        this.folder = source["folder"];
	        this.started = source["started"];
	        this.seconds = source["seconds"];
	        this.failed = source["failed"];
	        this.exitCode = source["exitCode"];
	    }
	}
	export class Imported {
	    settings: settings.Settings;
	    layouts: string;
	    problem: string;
	
	    static createFrom(source: any = {}) {
	        return new Imported(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.settings = this.convertValues(source["settings"], settings.Settings);
	        this.layouts = source["layouts"];
	        this.problem = source["problem"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Launch {
	    id: number;
	    pane: number;
	    label: string;
	    shell: string;
	    folder: string;
	    token: string;
	    cols: number;
	    rows: number;
	
	    static createFrom(source: any = {}) {
	        return new Launch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.pane = source["pane"];
	        this.label = source["label"];
	        this.shell = source["shell"];
	        this.folder = source["folder"];
	        this.token = source["token"];
	        this.cols = source["cols"];
	        this.rows = source["rows"];
	    }
	}
	export class Preferences {
	    settings: settings.Settings;
	    problem: string;
	    admin: boolean;
	    startShell: string;
	    openFolder: string;
	    home: string;
	    shells: string[];
	    windowsBuild: number;
	
	    static createFrom(source: any = {}) {
	        return new Preferences(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.settings = this.convertValues(source["settings"], settings.Settings);
	        this.problem = source["problem"];
	        this.admin = source["admin"];
	        this.startShell = source["startShell"];
	        this.openFolder = source["openFolder"];
	        this.home = source["home"];
	        this.shells = source["shells"];
	        this.windowsBuild = source["windowsBuild"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace history {
	
	export class Record {
	    time: string;
	    kind: string;
	    pane: number;
	    label?: string;
	    shell: string;
	    folder?: string;
	    command?: string;
	    seconds?: number;
	    failed?: boolean;
	    exitCode?: number;
	    admin?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Record(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.time = source["time"];
	        this.kind = source["kind"];
	        this.pane = source["pane"];
	        this.label = source["label"];
	        this.shell = source["shell"];
	        this.folder = source["folder"];
	        this.command = source["command"];
	        this.seconds = source["seconds"];
	        this.failed = source["failed"];
	        this.exitCode = source["exitCode"];
	        this.admin = source["admin"];
	    }
	}

}

export namespace settings {
	
	export class Settings {
	    shell: string;
	    font: string;
	    fontSize: number;
	    colour: string;
	    effect: boolean;
	    crt: boolean;
	    keys: Record<string, string>;
	    confirmClose: boolean;
	    labelPosition: string;
	    copyOnSelect: boolean;
	    history: boolean;
	    restoreSession: boolean;
	    banner: boolean;
	    randomBanner: boolean;
	    bannerText: string;
	    checkUpdates: boolean;
	    colorOutput: boolean;
	    suggestions: boolean;
	    statusBar: string;
	    statusAlign: string;
	    statusClock: boolean;
	    statusHours: string;
	    statusSeconds: boolean;
	    statusDate: boolean;
	    statusCPU: boolean;
	    statusGPU: boolean;
	    statusMemory: boolean;
	    statusTyped: boolean;
	    statusUptime: boolean;
	    statusFolder: boolean;
	    statusVersion: boolean;
	    aiEnabled: boolean;
	    aiName: string;
	    aiURL: string;
	    aiModel: string;
	    aiScreen: boolean;
	    tutorialSeen: boolean;
	    wallpaper: string;
	    wallpaperFile: string;
	    wallpaperOpacity: number;
	    typingEffect: string;
	    typingSound: boolean;
	    typingVolume: number;
	    outputEffect: string;
	    launchMode: string;
	    windowSize: string;
	    alwaysOnTop: boolean;
	    minimiseToTray: boolean;
	    startFolder: string;
	    rightClickPaste: boolean;
	    warnMultiLinePaste: boolean;
	    warnLargePaste: boolean;
	    wordSeparators: string;
	    focusFollowsMouse: boolean;
	    openLinks: boolean;
	    scheme: string;
	    fontWeight: number;
	    lineHeight: number;
	    letterSpacing: number;
	    padding: number;
	    brightBold: boolean;
	    highContrast: boolean;
	    cursorStyle: string;
	    cursorBlink: boolean;
	    scrollback: number;
	    scrollOnInput: boolean;
	    scrollbar: boolean;
	    bell: string;
	    closeOnExit: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.shell = source["shell"];
	        this.font = source["font"];
	        this.fontSize = source["fontSize"];
	        this.colour = source["colour"];
	        this.effect = source["effect"];
	        this.crt = source["crt"];
	        this.keys = source["keys"];
	        this.confirmClose = source["confirmClose"];
	        this.labelPosition = source["labelPosition"];
	        this.copyOnSelect = source["copyOnSelect"];
	        this.history = source["history"];
	        this.restoreSession = source["restoreSession"];
	        this.banner = source["banner"];
	        this.randomBanner = source["randomBanner"];
	        this.bannerText = source["bannerText"];
	        this.checkUpdates = source["checkUpdates"];
	        this.colorOutput = source["colorOutput"];
	        this.suggestions = source["suggestions"];
	        this.statusBar = source["statusBar"];
	        this.statusAlign = source["statusAlign"];
	        this.statusClock = source["statusClock"];
	        this.statusHours = source["statusHours"];
	        this.statusSeconds = source["statusSeconds"];
	        this.statusDate = source["statusDate"];
	        this.statusCPU = source["statusCPU"];
	        this.statusGPU = source["statusGPU"];
	        this.statusMemory = source["statusMemory"];
	        this.statusTyped = source["statusTyped"];
	        this.statusUptime = source["statusUptime"];
	        this.statusFolder = source["statusFolder"];
	        this.statusVersion = source["statusVersion"];
	        this.aiEnabled = source["aiEnabled"];
	        this.aiName = source["aiName"];
	        this.aiURL = source["aiURL"];
	        this.aiModel = source["aiModel"];
	        this.aiScreen = source["aiScreen"];
	        this.tutorialSeen = source["tutorialSeen"];
	        this.wallpaper = source["wallpaper"];
	        this.wallpaperFile = source["wallpaperFile"];
	        this.wallpaperOpacity = source["wallpaperOpacity"];
	        this.typingEffect = source["typingEffect"];
	        this.typingSound = source["typingSound"];
	        this.typingVolume = source["typingVolume"];
	        this.outputEffect = source["outputEffect"];
	        this.launchMode = source["launchMode"];
	        this.windowSize = source["windowSize"];
	        this.alwaysOnTop = source["alwaysOnTop"];
	        this.minimiseToTray = source["minimiseToTray"];
	        this.startFolder = source["startFolder"];
	        this.rightClickPaste = source["rightClickPaste"];
	        this.warnMultiLinePaste = source["warnMultiLinePaste"];
	        this.warnLargePaste = source["warnLargePaste"];
	        this.wordSeparators = source["wordSeparators"];
	        this.focusFollowsMouse = source["focusFollowsMouse"];
	        this.openLinks = source["openLinks"];
	        this.scheme = source["scheme"];
	        this.fontWeight = source["fontWeight"];
	        this.lineHeight = source["lineHeight"];
	        this.letterSpacing = source["letterSpacing"];
	        this.padding = source["padding"];
	        this.brightBold = source["brightBold"];
	        this.highContrast = source["highContrast"];
	        this.cursorStyle = source["cursorStyle"];
	        this.cursorBlink = source["cursorBlink"];
	        this.scrollback = source["scrollback"];
	        this.scrollOnInput = source["scrollOnInput"];
	        this.scrollbar = source["scrollbar"];
	        this.bell = source["bell"];
	        this.closeOnExit = source["closeOnExit"];
	    }
	}

}

export namespace stats {
	
	export class Totals {
	    firstUsed: number;
	    launches: number;
	    open: number;
	    active: number;
	    longest: number;
	    typed: number;
	    commands: number;
	    terminals: number;
	
	    static createFrom(source: any = {}) {
	        return new Totals(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.firstUsed = source["firstUsed"];
	        this.launches = source["launches"];
	        this.open = source["open"];
	        this.active = source["active"];
	        this.longest = source["longest"];
	        this.typed = source["typed"];
	        this.commands = source["commands"];
	        this.terminals = source["terminals"];
	    }
	}

}

export namespace sysinfo {
	
	export class Stats {
	    cpu: number;
	    gpu: number;
	    memoryFree: number;
	    memoryTotal: number;
	    uptime: number;
	
	    static createFrom(source: any = {}) {
	        return new Stats(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cpu = source["cpu"];
	        this.gpu = source["gpu"];
	        this.memoryFree = source["memoryFree"];
	        this.memoryTotal = source["memoryTotal"];
	        this.uptime = source["uptime"];
	    }
	}

}

export namespace update {
	
	export class Update {
	    version: string;
	    notes: string;
	
	    static createFrom(source: any = {}) {
	        return new Update(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.notes = source["notes"];
	    }
	}

}

