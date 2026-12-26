import { load, dump, JSON_SCHEMA } from "js-yaml";

export const parseYaml = (text) => load(text, { schema: JSON_SCHEMA });
export const stringifyYaml = (value) => dump(value, { schema: JSON_SCHEMA, noRefs: true });

export class TAbstractFile {
	constructor(path) { this.path = path; this.name = path.split("/").at(-1); }
}
export class TFile extends TAbstractFile { extension = "md"; }
export class TFolder extends TAbstractFile { children = []; }
export class App {}

// Only the DOM operations exercised by the form regressions are simulated.
export class Element {
	constructor(tag = "div", options = {}) {
		this.tag = tag;
		Object.assign(this, options);
		this.children = [];
		this.events = {};
		this.value = "";
		this.checked = false;
		this.disabled = false;
		this.ownerDocument = { activeElement: null };
		this.doc = this.ownerDocument;
		this.classes = new Set();
		this.styles = {};
		this.style = { setProperty: (name, value) => { this.styles[name] = value; } };
		this.scrollTop = 0;
		const cls = typeof options === "string" ? options : options.cls ?? "";
		cls.split(" ").filter(Boolean).forEach((name) => this.classes.add(name));
		Object.assign(this, options.attr ?? {});
	}
	createEl(tag, options) { const child = new Element(tag, options); child.parentElement = this; child.ownerDocument = this.ownerDocument; child.doc = this.doc; this.children.push(child); return child; }
	createDiv(options) { return this.createEl("div", options); }
	createSvg(tag, options) { return this.createEl(tag, Array.isArray(options.cls) ? { ...options, cls: options.cls.join(" ") } : options); }
	closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
	createSpan(options) { return this.createEl("span", options); }
	empty() { this.children = []; }
	addClass(...names) { names.forEach((name) => this.classes.add(name)); }
	removeClass(...names) { names.forEach((name) => this.classes.delete(name)); }
	hasClass(name) { return this.classes.has(name); }
	toggleClass(name, enabled) { if (enabled) this.classes.add(name); else this.classes.delete(name); }
	setAttribute(name, value) { this[name] = value; }
	removeAttribute(name) { delete this[name]; }
	getAttribute(name) { return this[name] ?? null; }
	get tagName() { return this.tag.toUpperCase(); }
	get classList() { return { contains: (name) => this.hasClass(name), add: (...names) => this.addClass(...names), remove: (name) => this.removeClass(name) }; }
	querySelectorAll(selector) { return this.all().filter((child) => selector.split(",").some((part) => child.matches(part.trim()))); }
	querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
	matches(selector) {
		const match = selector.match(/^([\w-]+)?(?:\.([\w-]+))?(?:\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\])?$/);
		return !!match && (!match[1] || this.tag === match[1]) && (!match[2] || this.hasClass(match[2])) && (!match[3] || (match[4] === undefined ? this[match[3]] !== undefined : this[match[3]] === match[4]));
	}
	remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((child) => child !== this); }
	contains(element) { return this === element || this.all().includes(element); }
	removeEventListener(name, listener) { this.events[name] = (this.events[name] ?? []).filter((item) => item !== listener); }
	scrollIntoView() {}
	setText(text) { this.text = text; }
	addEventListener(name, listener) { (this.events[name] ??= []).push(listener); }
	append() {}
	appendText() {}
	focus() { this.ownerDocument.activeElement = this; }
	all() { return this.children.flatMap((child) => [child, ...child.all()]); }
}
export class Modal {
	static instances = [];
	constructor(app) { Modal.instances.push(this); this.app = app; this.modalEl = new Element(); this.contentEl = this.modalEl.createDiv(); this.scope = { register() {}, unregister() {} }; }
	onOpen() {}
	onClose() {}
	open() { this.onOpen(); }
	close() { this.onClose(); }
}
export class Notice { static messages = []; constructor(message) { this.message = message; Notice.messages.push(message); } }
export class ItemView {
	constructor(leaf) { this.leaf = leaf; this.app = leaf.app; this.containerEl = new Element(); this.containerEl.createDiv(); this.contentEl = this.containerEl.createDiv(); }
}
export class Menu {}
export function setIcon() {}
// Tests change this to emulate the app language and versions before getLanguage.
export const appEnvironment = { language: "en", momentLocale: "en", hasGetLanguage: true };
export const moment = { locale: () => appEnvironment.momentLocale };
export const requireApiVersion = () => appEnvironment.hasGetLanguage;
export function getLanguage() {
	if (!appEnvironment.hasGetLanguage) throw new TypeError("getLanguage is not a function");
	return appEnvironment.language;
}
