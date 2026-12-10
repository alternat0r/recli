export namespace main {
	
	export class Preferences {
	    settings: settings.Settings;
	    problem: string;
	    admin: boolean;
	    startShell: string;
	
	    static createFrom(source: any = {}) {
	        return new Preferences(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.settings = this.convertValues(source["settings"], settings.Settings);
	        this.problem = source["problem"];
	        this.admin = source["admin"];
	        this.startShell = source["startShell"];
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
	    }
	}

}

