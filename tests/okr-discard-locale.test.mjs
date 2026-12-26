import test from "node:test";
import assert from "node:assert/strict";
import { runtime } from "./helpers/runtime.mjs";

const keyResult = { id: "O1-KR1", period: "2026-Q3", title: "KR", unit: "number", current: 2, target: 10, progress: 20 };
const manager = (extra = {}) => ({
	getI18n: () => ({ t: (key) => key }),
	getSettings: () => ({ autoComputeProgress: true }),
	getWritablePeriods: async () => ["2026-Q3"],
	getAllKeyResultSummaries: async () => [keyResult],
	...extra,
});
const type = (element, value) => { element.value = value; element.events.input.forEach((listener) => listener()); };
const isOpen = (modal) => modal.contentEl.children.length > 0;
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const latest = () => runtime.Modal.instances.at(-1);

const editors = {
	review: async (extra) => {
		const modal = new runtime.ReviewEditorModal({}, manager(extra), "2026-Q3", "weekly");
		modal.open();
		return modal;
	},
	"check-in": async (extra) => {
		const modal = new runtime.CheckInModal({}, manager(extra));
		await modal.onOpen();
		return modal;
	},
};

for (const [name, open] of Object.entries(editors)) {
	test(`an untouched ${name} closes immediately`, async () => {
		const modal = await open();
		modal.close();
		assert.equal(isOpen(modal), false);
		assert.equal(latest(), modal);
	});

	test(`a ${name} with typed text asks before closing`, async () => {
		const modal = await open();
		type(modal.contentEl.querySelector("textarea"), "Important notes");
		modal.close();
		const confirmation = latest();
		assert.notEqual(confirmation, modal);
		assert.equal(isOpen(modal), true);

		confirmation.contentEl.querySelector(".okr-btn-cancel").events.click[0]();
		assert.equal(isOpen(modal), true);
		assert.equal(modal.contentEl.querySelector("textarea").value, "Important notes");

		modal.close();
		latest().contentEl.querySelector(".okr-btn-danger").events.click[0]();
		await settle();
		assert.equal(isOpen(modal), false);
	});
}

test("a changed check-in value asks before closing", async () => {
	const modal = await editors["check-in"]();
	type(modal.contentEl.querySelector('input[type="number"]'), "5");
	modal.close();
	assert.notEqual(latest(), modal);
	assert.equal(isOpen(modal), true);
});

test("saving closes the check-in without asking", async () => {
	const modal = await editors["check-in"]({ recordCheckIn: async () => {} });
	type(modal.contentEl.querySelector("textarea"), "Done");
	await modal.submit();
	assert.equal(isOpen(modal), false);
	assert.equal(latest(), modal);
});

function withEnvironment(environment, check) {
	const original = { ...runtime.appEnvironment };
	Object.assign(runtime.appEnvironment, environment);
	try {
		check();
	} finally {
		Object.assign(runtime.appEnvironment, original);
	}
}

test("the interface follows Obsidian's language", () => {
	withEnvironment({ language: "zh" }, () => assert.equal(runtime.detectLocale(), "zh-CN"));
	withEnvironment({ language: "de" }, () => assert.equal(runtime.detectLocale(), "en"));
});

test("Obsidian versions without getLanguage use the moment locale", () => {
	withEnvironment({ hasGetLanguage: false, momentLocale: "zh-cn" }, () =>
		assert.equal(runtime.detectLocale(), "zh-CN"));
});

test("detectLocale does not read localStorage, which triggers plugin review warnings", () => {
	const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		get() { throw new Error("detectLocale should not read localStorage"); },
	});
	try {
		assert.doesNotThrow(() => runtime.detectLocale());
	} finally {
		if (original) Object.defineProperty(globalThis, "localStorage", original);
		else delete globalThis.localStorage;
	}
});
