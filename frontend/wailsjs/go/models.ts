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

export namespace main {
	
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
	    home: string;
	
	    static createFrom(source: any = {}) {
	        return new Preferences(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.settings = this.convertValues(source["settings"], settings.Settings);
	        this.problem = source["problem"];
	        this.admin = source["admin"];
	        this.startShell = source["startShell"];
	        this.home = source["home"];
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
	    }
	}

}

